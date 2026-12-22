import type {
  Account,
  Budget,
  Category,
  ChartRange,
  DateRange,
  Transaction,
  Transfer,
  TxType,
} from '../types/models.ts';
import {
  MS,
  DS,
  addDays,
  countDaysInclusive,
  getToday,
  pad,
  parseDate,
  rangeOf,
  ymd,
} from './date.ts';

export const FALLBACK_CATEGORY: Category = {
  id: '',
  name: 'Tanpa kategori',
  kind: 'out',
  icon_type: 'iconify',
  icon_value: 'mdi:tag-outline',
  icon_bg: '#54686e',
};

export function catOf(cats: Category[], id: string | null | undefined): Category {
  if (!id) return FALLBACK_CATEGORY;
  return cats.find((c) => c.id === id) || FALLBACK_CATEGORY;
}

export function acctOf(accts: Account[], id: string | null | undefined): Account | undefined {
  if (!id) return undefined;
  return accts.find((a) => a.id === id);
}

export function sumByType(list: Transaction[], type: TxType): number {
  let total = 0;
  for (const t of list) {
    if (t.kind === type) total += t.amount;
  }
  return total;
}

export function computeBalanceSummary(
  transactions: Pick<Transaction, 'kind' | 'amount'>[]
): { outTotal: number; inTotal: number; saldo: number } {
  let outTotal = 0;
  let inTotal = 0;
  for (const t of transactions) {
    if (t.kind === 'out') outTotal += t.amount;
    else inTotal += t.amount;
  }
  return { outTotal, inTotal, saldo: inTotal - outTotal };
}

export function inRange(tx: Transaction[], r: DateRange): Transaction[] {
  return tx.filter((t) => t.date >= r.s && t.date <= r.e);
}

/**
 * Selalu hitung ulang saldo rekening dari transaksi, transfer, dan saldo awal.
 * Aset: pemasukan / transfer masuk (+), pengeluaran / transfer keluar (-).
 * Liabilitas: pengeluaran / transfer keluar menambah utang (+), pemasukan / transfer masuk mengurangi utang (-).
 */
export function accountBalance(
  account: Account,
  transactions: Transaction[],
  transfers: Transfer[] = []
): number {
  let balance = account.init || 0;
  for (const t of transactions) {
    if (t.account_id !== account.id) continue;
    const sign = t.kind === 'in' ? 1 : -1;
    balance += account.group === 'aset' ? sign * t.amount : -sign * t.amount;
  }
  for (const tr of transfers) {
    if (tr.from_account_id === account.id) {
      balance += account.group === 'aset' ? -tr.amount : tr.amount;
    }
    if (tr.to_account_id === account.id) {
      balance += account.group === 'aset' ? tr.amount : -tr.amount;
    }
  }
  return balance;
}

export interface NetWorthSummary {
  assets: number;
  liabilities: number;
  netWorth: number;
  assetRows: Array<{ account: Account; balance: number }>;
  liabilityRows: Array<{ account: Account; balance: number }>;
}

export function netWorthSummary(
  accounts: Account[],
  transactions: Transaction[],
  transfers: Transfer[] = []
): NetWorthSummary {
  const assetRows: Array<{ account: Account; balance: number }> = [];
  const liabilityRows: Array<{ account: Account; balance: number }> = [];
  let assets = 0;
  let liabilities = 0;

  for (const account of accounts) {
    const balance = accountBalance(account, transactions, transfers);
    if (account.group === 'aset') {
      assets += balance;
      assetRows.push({ account, balance });
    } else {
      liabilities += balance;
      liabilityRows.push({ account, balance });
    }
  }

  return {
    assets,
    liabilities,
    netWorth: assets - liabilities,
    assetRows,
    liabilityRows,
  };
}

export interface CategoryBreakdownRow {
  c: Category;
  v: number;
  percent: number;
}

export function categoryBreakdown(
  list: Transaction[],
  cats: Category[]
): { total: number; rows: CategoryBreakdownRow[] } {
  const by: Record<string, number> = {};
  let total = 0;
  for (const t of list) {
    total += t.amount;
    const key = t.category_id || '';
    by[key] = (by[key] || 0) + t.amount;
  }
  const rows = Object.keys(by)
    .map((id) => ({
      c: catOf(cats, id),
      v: by[id],
      percent: total > 0 ? (by[id] / total) * 100 : 0,
    }))
    .sort((a, b) => b.v - a.v);
  return { total, rows };
}

export interface ChartBucket {
  key: string;
  label: string;
  vals: number[];
}

export function chartBuckets(
  r: DateRange,
  range: ChartRange
): { out: ChartBucket[]; keyOf: (t: Transaction) => string } {
  const s = parseDate(r.s);
  const e = parseDate(r.e);
  const days = countDaysInclusive(r.s, r.e);
  const out: ChartBucket[] = [];

  if (range === 'tahunan' || (range === 'periode' && days > 62)) {
    let d = new Date(s.getFullYear(), s.getMonth(), 1);
    while (d <= e) {
      out.push({
        key: `${d.getFullYear()}-${pad(d.getMonth() + 1)}`,
        label: MS[d.getMonth()],
        vals: [0],
      });
      d = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    }
    return { out, keyOf: (t) => t.date.slice(0, 7) };
  }

  for (let i = 0; i < days; i++) {
    const d = addDays(s, i);
    out.push({
      key: ymd(d),
      label: range === 'mingguan' ? DS[d.getDay()] : String(d.getDate()),
      vals: [0],
    });
  }
  return { out, keyOf: (t) => t.date };
}

export interface MonthStats {
  r: DateRange;
  l: Transaction[];
  inc: number;
  out: number;
  days: number;
}

export function monthStats(tx: Transaction[], d: Date): MonthStats {
  const r = rangeOf('bulanan', d);
  const l = inRange(tx, r);
  return {
    r,
    l,
    inc: sumByType(l, 'in'),
    out: sumByType(l, 'out'),
    days: new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(),
  };
}

export interface BudgetStatus {
  hasAnyBudget: boolean;
  totalLimit: number;
  totalSpent: number;
  totalRemaining: number;
  totalPercent: number;
  totalSeverity: '' | 'warn' | 'over';
  dailyAllowance: number | null;
  categories: Array<{
    cat: Category;
    spent: number;
    limit: number;
    percent: number;
    severity: '' | 'warn' | 'over';
  }>;
}

export function computeBudgetStatus(
  budget: Budget,
  monthTransactions: Transaction[],
  cats: Category[],
  monthDate: Date,
  todayDate: Date = getToday()
): BudgetStatus {
  const outTx = monthTransactions.filter((t) => t.kind === 'out');
  const totalSpent = outTx.reduce((acc, t) => acc + t.amount, 0);
  const spentByCat: Record<string, number> = {};
  for (const t of outTx) {
    if (t.category_id) {
      spentByCat[t.category_id] = (spentByCat[t.category_id] || 0) + t.amount;
    }
  }

  const totalLimit = budget.total || 0;
  const totalRemaining = totalLimit - totalSpent;
  const totalPercent = totalLimit > 0 ? Math.min((totalSpent / totalLimit) * 100, 100) : 0;
  const totalSeverity: '' | 'warn' | 'over' =
    totalLimit > 0
      ? totalSpent > totalLimit
        ? 'over'
        : totalSpent / totalLimit > 0.8
          ? 'warn'
          : ''
      : '';

  const daysInMonth = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0).getDate();
  const isCurrentMonth =
    monthDate.getFullYear() === todayDate.getFullYear() &&
    monthDate.getMonth() === todayDate.getMonth();
  const remDays = isCurrentMonth ? Math.max(daysInMonth - todayDate.getDate() + 1, 1) : 0;
  const dailyAllowance =
    isCurrentMonth && totalLimit > 0 && totalRemaining > 0 && remDays > 0
      ? totalRemaining / remDays
      : null;

  const catIds = Object.keys(budget.by || {}).filter((id) => (budget.by[id] || 0) > 0);
  const categories = catIds.map((id) => {
    const limit = budget.by[id];
    const spent = spentByCat[id] || 0;
    const percent = Math.min((spent / limit) * 100, 100);
    const severity: '' | 'warn' | 'over' =
      spent > limit ? 'over' : spent / limit > 0.8 ? 'warn' : '';
    return {
      cat: catOf(cats, id),
      spent,
      limit,
      percent,
      severity,
    };
  });

  return {
    hasAnyBudget: totalLimit > 0 || categories.length > 0,
    totalLimit,
    totalSpent,
    totalRemaining,
    totalPercent,
    totalSeverity,
    dailyAllowance,
    categories,
  };
}
