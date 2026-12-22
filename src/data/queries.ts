import {
  getToday,
  pad,
  rangeOf,
} from '../logic/date.ts';
import {
  FALLBACK_CATEGORY,
  chartBuckets,
  computeBalanceSummary,
  computeBudgetStatus,
  type BudgetStatus,
  type CategoryBreakdownRow,
  type ChartBucket,
  type NetWorthSummary,
} from '../logic/finance.ts';
import {
  buildPlanItemViews,
  computePlanSummary,
} from '../logic/plans.ts';
import type {
  Account,
  AccountWithBalance,
  Category,
  ChartRange,
  DateRange,
  HistoryEntry,
  PlanDetailView,
  PlanSummaryView,
  PlanType,
  Transaction,
  TransactionViewRow,
  TransferViewRow,
  TxType,
} from '../types/models.ts';
import { AccountRepo, BudgetRepo, CategoryRepo, PlanRepo, TransactionRepo } from './repositories.ts';
import { dbQuery } from './sqlite.ts';

interface TxJoinedRow extends Record<string, unknown> {
  id: string;
  date: string;
  kind: 'in' | 'out';
  amount: number;
  category_id: string | null;
  account_id: string;
  note: string;
  image_path: string;
  plan_id: string | null;
  plan_item_id: string | null;
  created_at: number;
  updated_at: number;
  category_name: string | null;
  category_icon_type: 'iconify' | 'image' | 'emoji' | null;
  category_icon_value: string | null;
  category_icon_bg: string | null;
  account_name: string | null;
  plan_name: string | null;
  plan_type: PlanType | null;
}

interface TransferJoinedRow extends Record<string, unknown> {
  id: string;
  date: string;
  amount: number;
  from_account_id: string;
  to_account_id: string;
  note: string;
  image_path: string;
  created_at: number;
  updated_at: number;
  from_account_name: string | null;
  to_account_name: string | null;
}

interface AccountBalanceRow extends Record<string, unknown> {
  id: string;
  name: string;
  grp: 'aset' | 'liabilitas';
  icon_type: 'iconify' | 'image' | 'emoji';
  icon_value: string;
  init_amount: number;
  sort_order: number;
  created_at: number;
  tx_count: number;
  balance: number;
}

function mapTxJoinedRow(r: TxJoinedRow): TransactionViewRow {
  return {
    id: r.id,
    date: r.date,
    kind: r.kind,
    amount: Number(r.amount) || 0,
    category_id: r.category_id ?? null,
    account_id: r.account_id,
    note: r.note || '',
    image_path: r.image_path || '',
    plan_id: r.plan_id ?? null,
    plan_item_id: r.plan_item_id ?? null,
    created_at: Number(r.created_at) || 0,
    updated_at: Number(r.updated_at) || 0,
    category_name: r.category_name ?? null,
    category_icon_type: r.category_icon_type ?? null,
    category_icon_value: r.category_icon_value ?? null,
    category_icon_bg: r.category_icon_bg ?? null,
    account_name: r.account_name ?? null,
    plan_name: r.plan_name ?? null,
    plan_type: r.plan_type ?? null,
  };
}

function mapTransferJoinedRow(r: TransferJoinedRow): TransferViewRow {
  return {
    id: r.id,
    date: r.date,
    amount: Number(r.amount) || 0,
    from_account_id: r.from_account_id,
    to_account_id: r.to_account_id,
    note: r.note || '',
    image_path: r.image_path || '',
    created_at: Number(r.created_at) || 0,
    updated_at: Number(r.updated_at) || 0,
    from_account_name: r.from_account_name ?? null,
    to_account_name: r.to_account_name ?? null,
  };
}

export const AppQueries = {
  async getTransactionViewById(id: string): Promise<TransactionViewRow | null> {
    const rows = await dbQuery<TxJoinedRow>(
      `SELECT t.*, c.name AS category_name, c.icon_type AS category_icon_type,
              c.icon_value AS category_icon_value, c.icon_bg AS category_icon_bg,
              a.name AS account_name,
              p.name AS plan_name, p.type AS plan_type
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       LEFT JOIN accounts a ON a.id = t.account_id
       LEFT JOIN plans p ON p.id = t.plan_id
       WHERE t.id = ?;`,
      [id]
    );
    return rows[0] ? mapTxJoinedRow(rows[0]) : null;
  },

  async getTransactionsForPlan(planId: string): Promise<TransactionViewRow[]> {
    const rows = await dbQuery<TxJoinedRow>(
      `SELECT t.*, c.name AS category_name, c.icon_type AS category_icon_type,
              c.icon_value AS category_icon_value, c.icon_bg AS category_icon_bg,
              a.name AS account_name,
              p.name AS plan_name, p.type AS plan_type
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       LEFT JOIN accounts a ON a.id = t.account_id
       LEFT JOIN plans p ON p.id = t.plan_id
       WHERE t.plan_id = ?
       ORDER BY t.date DESC, t.created_at DESC;`,
      [planId]
    );
    return rows.map(mapTxJoinedRow);
  },

  async getTransferViewById(id: string): Promise<TransferViewRow | null> {
    const rows = await dbQuery<TransferJoinedRow>(
      `SELECT tr.*, af.name AS from_account_name, at.name AS to_account_name
       FROM transfers tr
       LEFT JOIN accounts af ON af.id = tr.from_account_id
       LEFT JOIN accounts at ON at.id = tr.to_account_id
       WHERE tr.id = ?;`,
      [id]
    );
    return rows[0] ? mapTransferJoinedRow(rows[0]) : null;
  },

  async getTransactionsInRange(
    range: Pick<DateRange, 's' | 'e'>,
    search = ''
  ): Promise<TransactionViewRow[]> {
    const q = search.trim();
    if (q) {
      const like = `%${q.toLowerCase()}%`;
      const rows = await dbQuery<TxJoinedRow>(
        `SELECT t.*, c.name AS category_name, c.icon_type AS category_icon_type,
                c.icon_value AS category_icon_value, c.icon_bg AS category_icon_bg,
                a.name AS account_name,
                p.name AS plan_name, p.type AS plan_type
         FROM transactions t
         LEFT JOIN categories c ON c.id = t.category_id
         LEFT JOIN accounts a ON a.id = t.account_id
         LEFT JOIN plans p ON p.id = t.plan_id
         WHERE t.date >= ? AND t.date <= ?
           AND (
             LOWER(t.note) LIKE ?
             OR LOWER(COALESCE(c.name, 'Tanpa kategori')) LIKE ?
             OR LOWER(COALESCE(a.name, '')) LIKE ?
             OR CAST(t.amount AS TEXT) LIKE ?
           )
         ORDER BY t.date DESC, t.created_at DESC;`,
        [range.s, range.e, like, like, like, like]
      );
      return rows.map(mapTxJoinedRow);
    }

    const rows = await dbQuery<TxJoinedRow>(
      `SELECT t.*, c.name AS category_name, c.icon_type AS category_icon_type,
              c.icon_value AS category_icon_value, c.icon_bg AS category_icon_bg,
              a.name AS account_name,
              p.name AS plan_name, p.type AS plan_type
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       LEFT JOIN accounts a ON a.id = t.account_id
       LEFT JOIN plans p ON p.id = t.plan_id
       WHERE t.date >= ? AND t.date <= ?
       ORDER BY t.date DESC, t.created_at DESC;`,
      [range.s, range.e]
    );
    return rows.map(mapTxJoinedRow);
  },

  async getTransfersInRange(
    range: Pick<DateRange, 's' | 'e'>,
    search = ''
  ): Promise<TransferViewRow[]> {
    const q = search.trim();
    if (q) {
      const like = `%${q.toLowerCase()}%`;
      const rows = await dbQuery<TransferJoinedRow>(
        `SELECT tr.*, af.name AS from_account_name, at.name AS to_account_name
         FROM transfers tr
         LEFT JOIN accounts af ON af.id = tr.from_account_id
         LEFT JOIN accounts at ON at.id = tr.to_account_id
         WHERE tr.date >= ? AND tr.date <= ?
           AND (
             'transfer' LIKE ?
             OR LOWER(tr.note) LIKE ?
             OR LOWER(COALESCE(af.name, '')) LIKE ?
             OR LOWER(COALESCE(at.name, '')) LIKE ?
             OR CAST(tr.amount AS TEXT) LIKE ?
           )
         ORDER BY tr.date DESC, tr.created_at DESC;`,
        [range.s, range.e, like, like, like, like, like]
      );
      return rows.map(mapTransferJoinedRow);
    }

    const rows = await dbQuery<TransferJoinedRow>(
      `SELECT tr.*, af.name AS from_account_name, at.name AS to_account_name
       FROM transfers tr
       LEFT JOIN accounts af ON af.id = tr.from_account_id
       LEFT JOIN accounts at ON at.id = tr.to_account_id
       WHERE tr.date >= ? AND tr.date <= ?
       ORDER BY tr.date DESC, tr.created_at DESC;`,
      [range.s, range.e]
    );
    return rows.map(mapTransferJoinedRow);
  },

  async getHistoryEntriesInRange(
    range: Pick<DateRange, 's' | 'e'>,
    search = ''
  ): Promise<HistoryEntry[]> {
    const [txRows, transferRows] = await Promise.all([
      this.getTransactionsInRange(range, search),
      this.getTransfersInRange(range, search),
    ]);

    const combined: HistoryEntry[] = [
      ...txRows.map((t): HistoryEntry => ({ entryKind: 'tx', ...t })),
      ...transferRows.map((tr): HistoryEntry => ({ entryKind: 'transfer', ...tr })),
    ];

    combined.sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return b.created_at - a.created_at;
    });
    return combined;
  },

  async getPeriodTotals(
    range: Pick<DateRange, 's' | 'e'>,
    search = ''
  ): Promise<{ outTotal: number; inTotal: number; saldo: number }> {
    // Transfer tidak dihitung ke dalam total pemasukan atau pengeluaran
    const q = search.trim();
    if (q) {
      const list = await this.getTransactionsInRange(range, q);
      return computeBalanceSummary(list);
    }
    const rows = await dbQuery<{ kind: TxType; total: number }>(
      `SELECT kind, COALESCE(SUM(amount), 0) AS total
       FROM transactions
       WHERE date >= ? AND date <= ?
       GROUP BY kind;`,
      [range.s, range.e]
    );
    let outTotal = 0;
    let inTotal = 0;
    for (const r of rows) {
      if (r.kind === 'out') outTotal = Number(r.total) || 0;
      else if (r.kind === 'in') inTotal = Number(r.total) || 0;
    }
    return { outTotal, inTotal, saldo: inTotal - outTotal };
  },

  async getTotalsByCategory(
    range: Pick<DateRange, 's' | 'e'>,
    kind: TxType
  ): Promise<{ total: number; rows: CategoryBreakdownRow[]; count: number; maxTx: number }> {
    const list = await dbQuery<TxJoinedRow>(
      `SELECT t.*, c.name AS category_name, c.icon_type AS category_icon_type,
              c.icon_value AS category_icon_value, c.icon_bg AS category_icon_bg,
              a.name AS account_name
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       LEFT JOIN accounts a ON a.id = t.account_id
       WHERE t.date >= ? AND t.date <= ? AND t.kind = ?
       ORDER BY t.date DESC, t.created_at DESC;`,
      [range.s, range.e, kind]
    );

    const byKey = new Map<string, { cat: Category; sum: number }>();
    let total = 0;
    let maxTx = 0;

    for (const row of list) {
      const amt = Number(row.amount) || 0;
      total += amt;
      if (amt > maxTx) maxTx = amt;
      const key = row.category_id || '';
      const existing = byKey.get(key);
      if (existing) {
        existing.sum += amt;
      } else {
        const cat: Category =
          row.category_id && row.category_name
            ? {
                id: row.category_id,
                name: row.category_name,
                kind: row.kind,
                icon_type: row.category_icon_type || 'iconify',
                icon_value: row.category_icon_value || 'mdi:tag-outline',
                icon_bg: row.category_icon_bg || '#3f7a68',
              }
            : FALLBACK_CATEGORY;
        byKey.set(key, { cat, sum: amt });
      }
    }

    const rows: CategoryBreakdownRow[] = Array.from(byKey.values())
      .map((item) => ({
        c: item.cat,
        v: item.sum,
        percent: total > 0 ? (item.sum / total) * 100 : 0,
      }))
      .sort((a, b) => b.v - a.v);

    return { total, rows, count: list.length, maxTx };
  },

  async getDailyTotalsForMonth(
    ymPrefix: string
  ): Promise<{
    byDay: Record<string, { in: number; out: number }>;
    totalIn: number;
    totalOut: number;
  }> {
    const start = `${ymPrefix}-01`;
    const end = `${ymPrefix}-31`;
    const list = await this.getTransactionsInRange({ s: start, e: end });
    const byDay: Record<string, { in: number; out: number }> = {};
    let totalIn = 0;
    let totalOut = 0;
    for (const t of list) {
      const entry = byDay[t.date] || (byDay[t.date] = { in: 0, out: 0 });
      entry[t.kind] += t.amount;
      if (t.kind === 'in') totalIn += t.amount;
      else totalOut += t.amount;
    }
    return { byDay, totalIn, totalOut };
  },

  async getBucketTotals(
    range: DateRange,
    chartRange: ChartRange,
    kind: TxType
  ): Promise<{ buckets: ChartBucket[]; count: number; total: number }> {
    const rows = await dbQuery<TxJoinedRow>(
      `SELECT t.*, c.name AS category_name, c.icon_type AS category_icon_type,
              c.icon_value AS category_icon_value, c.icon_bg AS category_icon_bg,
              a.name AS account_name
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       LEFT JOIN accounts a ON a.id = t.account_id
       WHERE t.date >= ? AND t.date <= ? AND t.kind = ?;`,
      [range.s, range.e, kind]
    );

    const B = chartBuckets(range, chartRange);
    let total = 0;
    for (const row of rows) {
      const tx: Transaction = {
        id: row.id,
        date: row.date,
        kind: row.kind,
        amount: Number(row.amount) || 0,
        category_id: row.category_id ?? null,
        account_id: row.account_id,
        note: row.note || '',
        image_path: row.image_path || '',
        created_at: Number(row.created_at) || 0,
        updated_at: Number(row.updated_at) || 0,
      };
      total += tx.amount;
      const key = B.keyOf(tx);
      const bucket = B.out.find((b) => b.key === key);
      if (bucket) bucket.vals[0] += tx.amount;
    }
    return { buckets: B.out, count: rows.length, total };
  },

  async getSixMonthStats(monthDate: Date): Promise<ChartBucket[]> {
    const startD = new Date(
      monthDate.getFullYear(),
      monthDate.getMonth() - 5,
      1
    );
    const endD = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0);
    const r: DateRange = {
      s: `${startD.getFullYear()}-${pad(startD.getMonth() + 1)}-01`,
      e: `${endD.getFullYear()}-${pad(endD.getMonth() + 1)}-${pad(endD.getDate())}`,
      label: '',
    };
    const list = await this.getTransactionsInRange(r);
    const monthNames = [
      'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
      'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
    ];
    const buckets: ChartBucket[] = [];
    const byKey = new Map<string, ChartBucket>();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(monthDate.getFullYear(), monthDate.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
      const b: ChartBucket = {
        key,
        label: monthNames[d.getMonth()],
        vals: [0, 0],
      };
      buckets.push(b);
      byKey.set(key, b);
    }
    for (const t of list) {
      const b = byKey.get(t.date.slice(0, 7));
      if (!b) continue;
      if (t.kind === 'in') b.vals[0] += t.amount;
      else b.vals[1] += t.amount;
    }
    return buckets;
  },

  async getPlanAllocatedByAccount(): Promise<Map<string, number>> {
    const rows = await dbQuery<{ account_id: string; allocated: number }>(
      `SELECT p.account_id,
              COALESCE(SUM(CASE WHEN d.kind = 'setor' THEN d.amount WHEN d.kind = 'tarik' THEN -d.amount ELSE 0 END), 0) AS allocated
       FROM plans p
       LEFT JOIN plan_deposits d ON d.plan_id = p.id
       WHERE p.status = 'aktif'
       GROUP BY p.account_id;`
    );
    const map = new Map<string, number>();
    for (const r of rows) {
      map.set(r.account_id, Math.max(0, Number(r.allocated) || 0));
    }
    return map;
  },

  async getAccountBalances(): Promise<AccountWithBalance[]> {
    const [rows, allocMap] = await Promise.all([
      dbQuery<AccountBalanceRow>(
        `SELECT a.id, a.name, a.grp, a.icon_type, a.icon_value, a.init_amount,
                a.sort_order, a.created_at,
                (COALESCE(tx_agg.tx_count, 0) + COALESCE(tr_out.tr_count, 0) + COALESCE(tr_in.tr_count, 0)) AS tx_count,
                a.init_amount + COALESCE(tx_agg.delta, 0) + COALESCE(tr_out.delta, 0) + COALESCE(tr_in.delta, 0) AS balance
         FROM accounts a
         LEFT JOIN (
           SELECT t.account_id,
                  COUNT(*) AS tx_count,
                  SUM(
                    CASE
                      WHEN acc.grp = 'aset' THEN (CASE WHEN t.kind = 'in' THEN t.amount ELSE -t.amount END)
                      ELSE (CASE WHEN t.kind = 'out' THEN t.amount ELSE -t.amount END)
                    END
                  ) AS delta
           FROM transactions t
           JOIN accounts acc ON acc.id = t.account_id
           GROUP BY t.account_id
         ) tx_agg ON tx_agg.account_id = a.id
         LEFT JOIN (
           SELECT tr.from_account_id AS account_id,
                  COUNT(*) AS tr_count,
                  SUM(
                    CASE WHEN acc.grp = 'aset' THEN -tr.amount ELSE tr.amount END
                  ) AS delta
           FROM transfers tr
           JOIN accounts acc ON acc.id = tr.from_account_id
           GROUP BY tr.from_account_id
         ) tr_out ON tr_out.account_id = a.id
         LEFT JOIN (
           SELECT tr.to_account_id AS account_id,
                  COUNT(*) AS tr_count,
                  SUM(
                    CASE WHEN acc.grp = 'aset' THEN tr.amount ELSE -tr.amount END
                  ) AS delta
           FROM transfers tr
           JOIN accounts acc ON acc.id = tr.to_account_id
           GROUP BY tr.to_account_id
         ) tr_in ON tr_in.account_id = a.id
         ORDER BY a.sort_order ASC, a.rowid ASC;`
      ),
      this.getPlanAllocatedByAccount(),
    ]);

    return rows.map((r) => {
      const balance = Number(r.balance) || 0;
      const allocated = r.grp === 'aset' ? allocMap.get(r.id) || 0 : 0;
      const available = r.grp === 'aset' ? balance - allocated : balance;
      return {
        account: {
          id: r.id,
          name: r.name,
          group: r.grp,
          icon_type: r.icon_type,
          icon_value: r.icon_value,
          init: Number(r.init_amount) || 0,
          sort_order: Number(r.sort_order) || 0,
          created_at: Number(r.created_at) || 0,
        },
        balance,
        txCount: Number(r.tx_count) || 0,
        allocated,
        available,
      };
    });
  },

  async getNetWorthFromDb(): Promise<NetWorthSummary> {
    const list = await this.getAccountBalances();
    const assetRows: Array<{ account: Account; balance: number }> = [];
    const liabilityRows: Array<{ account: Account; balance: number }> = [];
    let assets = 0;
    let liabilities = 0;

    for (const item of list) {
      if (item.account.group === 'aset') {
        assets += item.balance;
        assetRows.push({ account: item.account, balance: item.balance });
      } else {
        liabilities += item.balance;
        liabilityRows.push({ account: item.account, balance: item.balance });
      }
    }

    return {
      assets,
      liabilities,
      netWorth: assets - liabilities,
      assetRows,
      liabilityRows,
    };
  },

  async getBudgetUsage(
    monthDate: Date,
    todayDate: Date = getToday()
  ): Promise<BudgetStatus> {
    const r = rangeOf('bulanan', monthDate);
    const [budget, monthTx, cats] = await Promise.all([
      BudgetRepo.get(),
      this.getTransactionsInRange(r),
      CategoryRepo.getAll(),
    ]);
    return computeBudgetStatus(budget, monthTx, cats, monthDate, todayDate);
  },

  async getPlanSummaries(today: Date = getToday()): Promise<PlanSummaryView[]> {
    const [plans, items, deposits, txs, accts, cats] = await Promise.all([
      PlanRepo.getAll(),
      PlanRepo.getAllItems(),
      PlanRepo.getAllDeposits(),
      TransactionRepo.getAll(),
      AccountRepo.getAll(),
      CategoryRepo.getAll(),
    ]);

    const itemsByPlan = new Map<string, typeof items>();
    for (const it of items) {
      const list = itemsByPlan.get(it.plan_id) || [];
      list.push(it);
      itemsByPlan.set(it.plan_id, list);
    }

    const depositsByPlan = new Map<string, typeof deposits>();
    for (const d of deposits) {
      const list = depositsByPlan.get(d.plan_id) || [];
      list.push(d);
      depositsByPlan.set(d.plan_id, list);
    }

    const txById = new Map(txs.map((t) => [t.id, t]));
    const accountMap = new Map(accts.map((a) => [a.id, a]));
    const categoryMap = new Map(cats.map((c) => [c.id, c]));

    const summaries = plans.map((plan) =>
      computePlanSummary({
        plan,
        items: itemsByPlan.get(plan.id) || [],
        deposits: depositsByPlan.get(plan.id) || [],
        txById,
        accountMap,
        categoryMap,
        today,
      })
    );

    const statusRank = (s: string) => (s === 'aktif' ? 0 : s === 'selesai' ? 1 : 2);
    summaries.sort((a, b) => {
      const sr = statusRank(a.plan.status) - statusRank(b.plan.status);
      if (sr !== 0) return sr;
      return b.plan.updated_at - a.plan.updated_at;
    });
    return summaries;
  },

  async getPlanDetail(
    planId: string,
    today: Date = getToday()
  ): Promise<PlanDetailView | null> {
    const plan = await PlanRepo.getById(planId);
    if (!plan) return null;

    const [items, deposits, linkedTransactions, allTxs, acctBalances, cats] =
      await Promise.all([
        PlanRepo.getItems(planId),
        PlanRepo.getDeposits(planId),
        this.getTransactionsForPlan(planId),
        TransactionRepo.getAll(),
        this.getAccountBalances(),
        CategoryRepo.getAll(),
      ]);

    const txById = new Map(allTxs.map((t) => [t.id, t]));
    const accountMap = new Map(acctBalances.map((ab) => [ab.account.id, ab.account]));
    const categoryMap = new Map(cats.map((c) => [c.id, c]));

    const summary = computePlanSummary({
      plan,
      items,
      deposits,
      txById,
      accountMap,
      categoryMap,
      today,
    });
    const itemViews = buildPlanItemViews(items, txById);
    const acctRow = acctBalances.find((ab) => ab.account.id === plan.account_id);

    return {
      summary,
      items: itemViews,
      deposits,
      linkedTransactions,
      accountBalance: acctRow?.balance ?? 0,
      accountAllocated: acctRow?.allocated ?? 0,
      accountAvailable: acctRow?.available ?? 0,
    };
  },
};
