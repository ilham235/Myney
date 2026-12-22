import { describe, expect, it } from 'vitest';
import {
  advanceRecurringDate,
  buildPlanReminderCandidates,
  computePlanSummary,
  stablePlanNotificationId,
  validateDepositAction,
} from '../plans.ts';
import { parseAndValidateBackup } from '../backup.ts';
import { blankState } from '../defaults.ts';
import type { Account, Category, Plan, PlanDeposit, PlanItem } from '../../types/models.ts';

describe('Logika perhitungan Rencana (Target & Perawatan)', () => {
  const acctMap = new Map<string, Account>([
    ['a-bank', { id: 'a-bank', name: 'Bank', group: 'aset', icon_type: 'emoji', icon_value: '🏦', init: 10000000 }],
  ]);
  const catMap = new Map<string, Category>([
    ['belanja', { id: 'belanja', name: 'Belanja', kind: 'out', icon_type: 'iconify', icon_value: 'mdi:cart-outline', icon_bg: '#3f7a68' }],
  ]);

  it('menghitung progres, persentase, sisa, dan kebutuhan bulanan target', () => {
    const plan: Plan = {
      id: 'p1',
      type: 'target',
      name: 'Rakit PC',
      icon_type: 'iconify',
      icon_value: 'mdi:desktop-tower',
      icon_bg: '#3f6fa3',
      target_amount: 10000000,
      auto_target: true,
      deadline: '2026-06-15',
      account_id: 'a-bank',
      category_id: 'belanja',
      recur_every: null,
      recur_unit: null,
      next_due: null,
      remind_days_before: 3,
      note: '',
      status: 'aktif',
      created_at: 100,
      updated_at: 100,
    };
    const deposits: PlanDeposit[] = [
      { id: 'd1', plan_id: 'p1', date: '2026-03-01', kind: 'setor', amount: 3000000, note: '', created_at: 1 },
      { id: 'd2', plan_id: 'p1', date: '2026-03-05', kind: 'tarik', amount: 500000, note: '', created_at: 2 },
    ];
    const summary = computePlanSummary({
      plan,
      items: [],
      deposits,
      txById: new Map(),
      accountMap: acctMap,
      categoryMap: catMap,
      today: new Date(2026, 2, 10), // 10 Mar 2026 -> 4 bulan ke 15 Jun 2026
    });

    expect(summary.terkumpul).toBe(2500000);
    expect(summary.targetEfektif).toBe(10000000);
    expect(summary.sisa).toBe(7500000);
    expect(summary.percent).toBe(25);
    expect(summary.monthsLeft).toBe(4);
    expect(summary.monthlyNeeded).toBe(Math.ceil(7500000 / 4));
    expect(summary.isOverdueDeadline).toBe(false);
  });

  it('menghitung target efektif dari daftar komponen dan menandai tenggat yang terlewat', () => {
    const plan: Plan = {
      id: 'p2',
      type: 'target',
      name: 'Upgrade Setup',
      icon_type: 'iconify',
      icon_value: 'mdi:laptop',
      icon_bg: '#3f7a68',
      target_amount: 1000000,
      auto_target: true,
      deadline: '2026-03-01',
      account_id: 'a-bank',
      category_id: null,
      recur_every: null,
      recur_unit: null,
      next_due: null,
      remind_days_before: 3,
      note: '',
      status: 'aktif',
      created_at: 100,
      updated_at: 100,
    };
    const items: PlanItem[] = [
      { id: 'i1', plan_id: 'p2', name: 'RAM', est_price: 500000, qty: 2, sort_order: 0, transaction_id: 'tx-1' },
      { id: 'i2', plan_id: 'p2', name: 'SSD', est_price: 1200000, qty: 1, sort_order: 1, transaction_id: null },
    ];
    const txById = new Map([['tx-1', { id: 'tx-1', amount: 900000, date: '2026-03-02' }]]);

    const summary = computePlanSummary({
      plan,
      items,
      deposits: [],
      txById,
      accountMap: acctMap,
      categoryMap: catMap,
      today: new Date(2026, 2, 10),
    });

    // Item i1 memakai harga aktual 900.000, item i2 memakai estimasi 1.200.000
    expect(summary.targetEfektif).toBe(2100000);
    expect(summary.purchasedItemCount).toBe(1);
    expect(summary.itemCount).toBe(2);
    expect(summary.isOverdueDeadline).toBe(true);
    expect(summary.monthlyNeeded).toBeNull();
  });

  it('memajukan tanggal jadwal berulang dengan aman di akhir bulan dan tahun kabisat', () => {
    expect(advanceRecurringDate('2026-03-10', 5, 'hari')).toBe('2026-03-15');
    expect(advanceRecurringDate('2026-03-10', 2, 'minggu')).toBe('2026-03-24');
    expect(advanceRecurringDate('2026-01-31', 1, 'bulan')).toBe('2026-02-28');
    expect(advanceRecurringDate('2024-01-31', 1, 'bulan')).toBe('2024-02-29');
    expect(advanceRecurringDate('2024-02-29', 1, 'tahun')).toBe('2025-02-28');
    expect(advanceRecurringDate('2024-02-29', 4, 'tahun')).toBe('2028-02-29');
  });

  it('memvalidasi aturan setor dan tarik dana rencana', () => {
    expect(
      validateDepositAction({
        kind: 'tarik',
        amount: 600000,
        terkumpul: 500000,
        targetEfektif: 1000000,
        accountAvailable: 2000000,
      }).ok
    ).toBe(false);

    const overAvail = validateDepositAction({
      kind: 'setor',
      amount: 1500000,
      terkumpul: 0,
      targetEfektif: 2000000,
      accountAvailable: 1000000,
    });
    expect(overAvail.ok).toBe(true);
    expect(overAvail.needsConfirm).toBe(true);

    const overTarget = validateDepositAction({
      kind: 'setor',
      amount: 600000,
      terkumpul: 1600000,
      targetEfektif: 2000000,
      accountAvailable: 5000000,
    });
    expect(overTarget.ok).toBe(true);
    expect(overTarget.needsConfirm).toBe(true);
  });

  it('menghasilkan ID notifikasi stabil dan kandidat jadwal pengingat H-n dan H-0 tanpa duplikat', () => {
    const id1 = stablePlanNotificationId('plan-motor', 'before');
    const id2 = stablePlanNotificationId('plan-motor', 'before');
    const id3 = stablePlanNotificationId('plan-motor', 'due');
    expect(id1).toBe(id2);
    expect(id1).not.toBe(id3);
    expect(id1).toBeGreaterThanOrEqual(1000);

    const plans: Plan[] = [
      {
        id: 'plan-motor',
        type: 'perawatan',
        name: 'Servis Motor',
        icon_type: 'iconify',
        icon_value: 'mdi:motorbike',
        icon_bg: '#3f7a68',
        target_amount: 150000,
        auto_target: false,
        deadline: null,
        account_id: 'a-bank',
        category_id: null,
        recur_every: 3,
        recur_unit: 'bulan',
        next_due: '2026-03-20',
        remind_days_before: 3,
        note: '',
        status: 'aktif',
        created_at: 1,
        updated_at: 1,
      },
      {
        id: 'plan-selesai',
        type: 'perawatan',
        name: 'Pajak Lama',
        icon_type: 'iconify',
        icon_value: 'mdi:file-document',
        icon_bg: '#3f7a68',
        target_amount: 500000,
        auto_target: false,
        deadline: null,
        account_id: 'a-bank',
        category_id: null,
        recur_every: 1,
        recur_unit: 'tahun',
        next_due: '2026-03-25',
        remind_days_before: 3,
        note: '',
        status: 'selesai',
        created_at: 1,
        updated_at: 1,
      },
    ];

    const candidates = buildPlanReminderCandidates({
      plans,
      reminderEnabled: true,
      reminderTime: '09:00',
      now: new Date(2026, 2, 10, 8, 0, 0),
    });

    expect(candidates).toHaveLength(2);
    expect(candidates[0].body).toBe(
      'Servis Motor jatuh tempo 3 hari lagi (perkiraan Rp 150.000)'
    );
    expect(candidates[1].body).toBe(
      'Servis Motor jatuh tempo hari ini (perkiraan Rp 150.000)'
    );

    expect(
      buildPlanReminderCandidates({
        plans,
        reminderEnabled: false,
        reminderTime: '09:00',
        now: new Date(2026, 2, 10, 8, 0, 0),
      })
    ).toHaveLength(0);
  });

  it('tetap bisa mengimpor cadangan JSON versi 3 lama tanpa field plans', () => {
    const base = blankState();
    const v3Json = JSON.stringify({
      app: 'Myney',
      formatVersion: 3,
      v: 3,
      profile: { name: 'Rani' },
      theme: 'dark',
      sample: false,
      cats: base.cats,
      accts: base.accts,
      tx: [],
      transfers: [],
      budget: { total: 0, by: {} },
    });

    const res = parseAndValidateBackup(v3Json);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.state.plans).toEqual([]);
      expect(res.data.state.plan_items).toEqual([]);
      expect(res.data.state.plan_deposits).toEqual([]);
      expect(res.data.state.planReminderEnabled).toBe(true);
      expect(res.data.state.planReminderTime).toBe('09:00');
    }
  });
});
