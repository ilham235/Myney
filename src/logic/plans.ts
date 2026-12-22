import { getToday, isValidYmd, pad, ymd } from './date.ts';
import { formatNumberId } from './calculator.ts';
import type {
  Account,
  Category,
  Plan,
  PlanDeposit,
  PlanDepositKind,
  PlanItem,
  PlanItemView,
  PlanRecurUnit,
  PlanSummaryView,
  Transaction,
} from '../types/models.ts';

function parseYmdParts(s: string): { y: number; m: number; d: number } | null {
  if (!isValidYmd(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  return { y, m, d };
}

function daysInMonth(y: number, m1to12: number): number {
  return new Date(Date.UTC(y, m1to12, 0)).getUTCDate();
}

export function diffDaysYmd(fromYmd: string, toYmd: string): number {
  const a = parseYmdParts(fromYmd);
  const b = parseYmdParts(toYmd);
  if (!a || !b) return 0;
  const ua = Date.UTC(a.y, a.m - 1, a.d);
  const ub = Date.UTC(b.y, b.m - 1, b.d);
  return Math.round((ub - ua) / 86_400_000);
}

export function addDaysYmd(baseYmd: string, deltaDays: number): string {
  const p = parseYmdParts(baseYmd);
  if (!p) return baseYmd;
  const dt = new Date(Date.UTC(p.y, p.m - 1, p.d + Math.round(deltaDays)));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function advanceRecurringDate(
  dueYmd: string,
  every: number,
  unit: PlanRecurUnit
): string {
  const p = parseYmdParts(dueYmd);
  const step = Math.max(1, Math.round(every || 1));
  if (!p) return dueYmd;

  if (unit === 'hari') {
    return addDaysYmd(dueYmd, step);
  }
  if (unit === 'minggu') {
    return addDaysYmd(dueYmd, step * 7);
  }
  if (unit === 'bulan') {
    const totalMonths = p.y * 12 + (p.m - 1) + step;
    const ny = Math.floor(totalMonths / 12);
    const nm = (totalMonths % 12) + 1;
    const maxD = daysInMonth(ny, nm);
    const nd = Math.min(p.d, maxD);
    return `${ny}-${pad(nm)}-${pad(nd)}`;
  }

  // tahun
  const ny = p.y + step;
  const maxD = daysInMonth(ny, p.m);
  const nd = Math.min(p.d, maxD);
  return `${ny}-${pad(p.m)}-${pad(nd)}`;
}

export function buildPlanItemViews(
  items: PlanItem[],
  txById: Map<string, Pick<Transaction, 'id' | 'amount' | 'date'>>
): PlanItemView[] {
  return [...items]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((item) => {
      const tx = item.transaction_id ? txById.get(item.transaction_id) : undefined;
      const purchased = Boolean(item.transaction_id && tx);
      const actualAmount = tx ? Math.round(tx.amount) : null;
      const qty = Math.max(1, Math.round(item.qty || 1));
      const estTotal = Math.max(0, Math.round(item.est_price || 0)) * qty;
      return {
        ...item,
        qty,
        est_price: Math.max(0, Math.round(item.est_price || 0)),
        actual_amount: actualAmount,
        transaction_date: tx?.date ?? null,
        effective_total: actualAmount !== null ? actualAmount : estTotal,
        purchased,
      };
    });
}

export function computeEffectiveTarget(
  plan: Pick<Plan, 'target_amount' | 'auto_target'>,
  itemViews: PlanItemView[]
): number {
  if (itemViews.length > 0 && plan.auto_target !== false) {
    return itemViews.reduce((acc, it) => acc + it.effective_total, 0);
  }
  return Math.max(0, Math.round(plan.target_amount || 0));
}

export function computePlanCollected(deposits: Pick<PlanDeposit, 'kind' | 'amount'>[]): number {
  let sum = 0;
  for (const d of deposits) {
    const amt = Math.max(0, Math.round(d.amount || 0));
    if (d.kind === 'setor') sum += amt;
    else sum -= amt;
  }
  return sum;
}

export function computeMonthsRemaining(
  deadlineYmd: string | null,
  today: Date = getToday()
): { monthsLeft: number | null; isOverdueDeadline: boolean } {
  if (!deadlineYmd || !isValidYmd(deadlineYmd)) {
    return { monthsLeft: null, isOverdueDeadline: false };
  }
  const todayStr = ymd(today);
  if (deadlineYmd < todayStr) {
    return { monthsLeft: 0, isOverdueDeadline: true };
  }
  const tp = parseYmdParts(todayStr)!;
  const dp = parseYmdParts(deadlineYmd)!;
  const raw = (dp.y - tp.y) * 12 + (dp.m - tp.m) + (dp.d > tp.d ? 1 : 0);
  return {
    monthsLeft: Math.max(1, raw),
    isOverdueDeadline: false,
  };
}

export function computePlanSummary(params: {
  plan: Plan;
  items: PlanItem[];
  deposits: PlanDeposit[];
  txById: Map<string, Pick<Transaction, 'id' | 'amount' | 'date'>>;
  accountMap: Map<string, Account>;
  categoryMap: Map<string, Category>;
  today?: Date;
}): PlanSummaryView {
  const { plan, items, deposits, txById, accountMap, categoryMap } = params;
  const today = params.today ?? getToday();
  const todayStr = ymd(today);

  const itemViews = buildPlanItemViews(items, txById);
  const terkumpul = computePlanCollected(deposits);
  const targetEfektif = computeEffectiveTarget(plan, itemViews);
  const sisa = Math.max(targetEfektif - terkumpul, 0);
  const percent =
    targetEfektif > 0
      ? Math.min(Math.max((terkumpul / targetEfektif) * 100, 0), 100)
      : terkumpul > 0
        ? 100
        : 0;

  let monthsLeft: number | null = null;
  let monthlyNeeded: number | null = null;
  let isOverdueDeadline = false;

  if (plan.type === 'target' && plan.deadline) {
    const mRes = computeMonthsRemaining(plan.deadline, today);
    monthsLeft = mRes.monthsLeft;
    isOverdueDeadline = mRes.isOverdueDeadline;
    if (!isOverdueDeadline && monthsLeft && monthsLeft > 0) {
      monthlyNeeded = sisa > 0 ? Math.ceil(sisa / monthsLeft) : 0;
    }
  }

  let daysLeft: number | null = null;
  let dueStatus: 'terlambat' | 'mendekati' | 'normal' | null = null;
  if (plan.type === 'perawatan' && plan.next_due && isValidYmd(plan.next_due)) {
    daysLeft = diffDaysYmd(todayStr, plan.next_due);
    const remindThreshold = Math.max(0, plan.remind_days_before ?? 3);
    if (daysLeft < 0) {
      dueStatus = 'terlambat';
    } else if (daysLeft <= remindThreshold) {
      dueStatus = 'mendekati';
    } else {
      dueStatus = 'normal';
    }
  }

  const acct = accountMap.get(plan.account_id);
  const cat = plan.category_id ? categoryMap.get(plan.category_id) : undefined;

  return {
    plan,
    accountName: acct?.name || 'Rekening',
    categoryName: cat?.name || null,
    terkumpul,
    targetEfektif,
    sisa,
    percent,
    monthsLeft,
    monthlyNeeded,
    isOverdueDeadline,
    itemCount: itemViews.length,
    purchasedItemCount: itemViews.filter((i) => i.purchased).length,
    daysLeft,
    dueStatus,
  };
}

export interface DepositValidationResult {
  ok: boolean;
  error?: string;
  needsConfirm?: boolean;
  warnMessage?: string;
}

export function validateDepositAction(params: {
  kind: PlanDepositKind;
  amount: number;
  terkumpul: number;
  targetEfektif: number;
  accountAvailable: number;
}): DepositValidationResult {
  const amt = Math.round(params.amount || 0);
  if (amt <= 0) {
    return { ok: false, error: 'Masukkan jumlah lebih dari Rp 0.' };
  }
  if (params.kind === 'tarik') {
    if (amt > params.terkumpul) {
      return {
        ok: false,
        error: `Dana terkumpul hanya Rp ${formatNumberId(params.terkumpul)}. Tidak bisa menarik lebih banyak.`,
      };
    }
    return { ok: true };
  }

  const exceedsAvail = amt > params.accountAvailable;
  const exceedsTarget =
    params.targetEfektif > 0 && params.terkumpul + amt > params.targetEfektif;

  if (exceedsAvail || exceedsTarget) {
    const reasons: string[] = [];
    if (exceedsAvail) {
      reasons.push(
        `melebihi saldo tersedia rekening (Rp ${formatNumberId(Math.max(0, params.accountAvailable))})`
      );
    }
    if (exceedsTarget) {
      reasons.push(
        `membuat dana terkumpul melebihi target (Rp ${formatNumberId(params.targetEfektif)})`
      );
    }
    return {
      ok: true,
      needsConfirm: true,
      warnMessage: `Setoran ini ${reasons.join(' dan ')}. Tetap lanjutkan?`,
    };
  }

  return { ok: true };
}

/**
 * Menghasilkan ID integer 31-bit deterministik dan stabil (>= 1000) dari string kunci
 * agar penjadwalan ulang notifikasi lokal tidak pernah menghasilkan duplikat.
 */
export function stablePlanNotificationId(planId: string, offsetKind: 'before' | 'due'): number {
  const input = `myney_plan:${planId}:${offsetKind}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const positive = hash & 0x7fffffff;
  return 1000 + (positive % 2_000_000_000);
}

export interface PlanReminderCandidate {
  id: number;
  planId: string;
  offsetKind: 'before' | 'due';
  title: string;
  body: string;
  triggerAt: Date;
}

export function buildPlanReminderCandidates(params: {
  plans: Plan[];
  reminderEnabled: boolean;
  reminderTime: string; // HH:MM
  now?: Date;
}): PlanReminderCandidate[] {
  if (!params.reminderEnabled) return [];
  const now = params.now ?? new Date();
  const [hhRaw, mmRaw] = (params.reminderTime || '09:00').split(':').map(Number);
  const hh = Number.isFinite(hhRaw) && hhRaw >= 0 && hhRaw <= 23 ? hhRaw : 9;
  const mm = Number.isFinite(mmRaw) && mmRaw >= 0 && mmRaw <= 59 ? mmRaw : 0;

  const out: PlanReminderCandidate[] = [];

  for (const plan of params.plans) {
    if (
      plan.type !== 'perawatan' ||
      plan.status !== 'aktif' ||
      !plan.next_due ||
      !isValidYmd(plan.next_due) ||
      plan.remind_days_before < 0
    ) {
      continue;
    }

    const dueParts = parseYmdParts(plan.next_due)!;
    const estCostText = `Rp ${formatNumberId(Math.max(0, Math.round(plan.target_amount || 0)))}`;

    const daysBefore = Math.min(30, Math.max(0, Math.round(plan.remind_days_before)));
    if (daysBefore > 0) {
      const beforeYmd = addDaysYmd(plan.next_due, -daysBefore);
      const bp = parseYmdParts(beforeYmd)!;
      const beforeAt = new Date(bp.y, bp.m - 1, bp.d, hh, mm, 0, 0);
      if (beforeAt.getTime() > now.getTime()) {
        out.push({
          id: stablePlanNotificationId(plan.id, 'before'),
          planId: plan.id,
          offsetKind: 'before',
          title: 'Pengingat Rencana Perawatan',
          body: `${plan.name} jatuh tempo ${daysBefore} hari lagi (perkiraan ${estCostText})`,
          triggerAt: beforeAt,
        });
      }
    }

    const dueAt = new Date(dueParts.y, dueParts.m - 1, dueParts.d, hh, mm, 0, 0);
    if (dueAt.getTime() > now.getTime()) {
      out.push({
        id: stablePlanNotificationId(plan.id, 'due'),
        planId: plan.id,
        offsetKind: 'due',
        title: 'Pengingat Rencana Perawatan',
        body: `${plan.name} jatuh tempo hari ini (perkiraan ${estCostText})`,
        triggerAt: dueAt,
      });
    }
  }

  return out;
}

export function recurUnitLabel(unit: PlanRecurUnit): string {
  if (unit === 'hari') return 'hari';
  if (unit === 'minggu') return 'minggu';
  if (unit === 'bulan') return 'bulan';
  return 'tahun';
}
