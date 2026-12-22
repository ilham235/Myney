import type {
  Account,
  AppState,
  BackupCategoryV2,
  BackupImportResult,
  BackupPayload,
  BackupPlanV4,
  BackupTransactionV2,
  BackupTransferV3,
  Category,
  IconType,
  IntroMode,
  Plan,
  PlanDeposit,
  PlanItem,
  PlanRecurUnit,
  PlanStatus,
  ThemeMode,
  Transaction,
  Transfer,
} from '../types/models.ts';
import { isValidYmd } from './date.ts';
import { blankState } from './defaults.ts';
import { ICON_BG_PALETTE, migrateEmojiToCategoryIcon } from './emojiMigration.ts';

export function createBackupPayload(
  state: AppState,
  txImagesById: Record<string, string>,
  catImagesById: Record<string, string>,
  transferImagesById: Record<string, string> = {},
  planImagesById: Record<string, string> = {}
): BackupPayload {
  const cats: BackupCategoryV2[] = state.cats.map((c) => {
    const iconData = catImagesById[c.id];
    return iconData ? { ...c, iconData } : { ...c };
  });

  const tx: BackupTransactionV2[] = state.tx.map((t) => {
    const imgData = txImagesById[t.id];
    return imgData ? { ...t, imgData } : { ...t };
  });

  const transfers: BackupTransferV3[] = (state.transfers || []).map((tr) => {
    const imgData = transferImagesById[tr.id];
    return imgData ? { ...tr, imgData } : { ...tr };
  });

  const plans: BackupPlanV4[] = (state.plans || []).map((p) => {
    const iconData = planImagesById[p.id];
    return iconData ? { ...p, iconData } : { ...p };
  });

  return {
    app: 'Myney',
    formatVersion: 4,
    exportedAt: new Date().toISOString(),
    v: state.v,
    profile: { name: state.profile.name || 'Pengguna' },
    theme: state.theme,
    ...(state.introMode ? { introMode: state.introMode } : {}),
    hapticEnabled: state.hapticEnabled !== false,
    planReminderEnabled: state.planReminderEnabled !== false,
    planReminderTime: state.planReminderTime || '09:00',
    sample: state.sample,
    cats,
    accts: state.accts.map((a) => ({ ...a })),
    tx,
    transfers,
    budget: {
      total: state.budget.total || 0,
      by: { ...(state.budget.by || {}) },
    },
    plans,
    plan_items: (state.plan_items || []).map((it) => ({ ...it })),
    plan_deposits: (state.plan_deposits || []).map((d) => ({ ...d })),
  };
}

export type ValidationResult =
  | { ok: true; data: BackupImportResult }
  | { ok: false; error: string };

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNonNegativeFinite(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

/**
 * Memvalidasi dan mem-parsing file cadangan JSON versi 4, 3, 2, maupun versi 1 (lama).
 */
export function parseAndValidateBackup(rawJson: string): ValidationResult {
  if (!rawJson || !rawJson.trim()) {
    return { ok: false, error: 'File cadangan kosong.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Format JSON tidak valid.' };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'Struktur cadangan tidak valid.' };
  }

  if (!Array.isArray(parsed.tx) || !Array.isArray(parsed.cats) || !Array.isArray(parsed.accts)) {
    return {
      ok: false,
      error: 'Cadangan tidak memiliki daftar transaksi, kategori, atau rekening yang valid.',
    };
  }

  const base = blankState();
  const catImagesById: Record<string, string> = {};
  const cats: Category[] = [];
  const catIds = new Set<string>();

  for (let i = 0; i < parsed.cats.length; i++) {
    const item: unknown = parsed.cats[i];
    if (!isPlainObject(item)) {
      return { ok: false, error: 'Data kategori tidak valid.' };
    }
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const kindRaw = item.kind ?? item.type;
    const kind = kindRaw === 'in' || kindRaw === 'out' ? kindRaw : null;
    if (!id || !name || !kind) {
      return { ok: false, error: 'Ada kategori dengan ID, nama, atau tipe yang tidak valid.' };
    }

    let icon_type: IconType;
    let icon_value: string;
    let icon_bg: string;

    if (
      (item.icon_type === 'iconify' ||
        item.icon_type === 'image' ||
        item.icon_type === 'emoji') &&
      typeof item.icon_value === 'string'
    ) {
      icon_type = item.icon_type;
      icon_value = item.icon_value;
      icon_bg =
        typeof item.icon_bg === 'string' && item.icon_bg
          ? item.icon_bg
          : ICON_BG_PALETTE[0];
      if (
        icon_type === 'image' &&
        typeof item.iconData === 'string' &&
        item.iconData.startsWith('data:image/')
      ) {
        catImagesById[id] = item.iconData;
      } else if (icon_type === 'image' && !item.iconData) {
        icon_type = 'iconify';
        icon_value = 'mdi:tag-outline';
      }
    } else {
      const migrated = migrateEmojiToCategoryIcon(
        typeof item.icon === 'string' ? item.icon : '🏷️',
        id
      );
      icon_type = migrated.icon_type;
      icon_value = migrated.icon_value;
      icon_bg = migrated.icon_bg;
    }

    catIds.add(id);
    cats.push({
      id,
      name,
      kind,
      icon_type,
      icon_value,
      icon_bg,
      hidden: Boolean(item.hidden),
      sort_order: typeof item.sort_order === 'number' ? item.sort_order : i,
      created_at: Date.now(),
    });
  }

  const accts: Account[] = [];
  const acctIds = new Set<string>();
  const acctGroupById = new Map<string, Account['group']>();
  for (let i = 0; i < parsed.accts.length; i++) {
    const item = parsed.accts[i];
    if (!isPlainObject(item)) {
      return { ok: false, error: 'Data rekening tidak valid.' };
    }
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const group =
      item.group === 'aset' || item.group === 'liabilitas' ? item.group : null;
    const init = item.init == null ? 0 : Number(item.init);
    if (!id || !name || !group || !Number.isFinite(init)) {
      return { ok: false, error: 'Ada rekening dengan data yang tidak valid.' };
    }

    const icon_type: IconType =
      item.icon_type === 'iconify' || item.icon_type === 'image' || item.icon_type === 'emoji'
        ? item.icon_type
        : 'emoji';
    const icon_value =
      typeof item.icon_value === 'string' && item.icon_value
        ? item.icon_value
        : typeof item.icon === 'string' && item.icon
          ? item.icon
          : '🏦';

    acctIds.add(id);
    acctGroupById.set(id, group);
    accts.push({
      id,
      name,
      group,
      icon_type,
      icon_value,
      init: Math.round(init),
      sort_order: typeof item.sort_order === 'number' ? item.sort_order : i,
      created_at: Date.now(),
    });
  }

  const planImagesById: Record<string, string> = {};
  const plans: Plan[] = [];
  const planIds = new Set<string>();
  const fallbackAsetId = accts.find((a) => a.group === 'aset')?.id || '';

  if (parsed.plans !== undefined) {
    if (!Array.isArray(parsed.plans)) {
      return { ok: false, error: 'Daftar rencana tidak valid.' };
    }
    for (const item of parsed.plans) {
      if (!isPlainObject(item)) {
        return { ok: false, error: 'Data rencana tidak valid.' };
      }
      const id = typeof item.id === 'string' ? item.id.trim() : '';
      const name = typeof item.name === 'string' ? item.name.trim() : '';
      const type = item.type === 'target' || item.type === 'perawatan' ? item.type : null;
      const targetAmount = Number(item.target_amount ?? 0);
      const rawAcctId = typeof item.account_id === 'string' ? item.account_id.trim() : '';
      const resolvedAcctId =
        rawAcctId && acctGroupById.get(rawAcctId) === 'aset'
          ? rawAcctId
          : fallbackAsetId;
      if (!id || !name || !type || !isNonNegativeFinite(targetAmount) || !resolvedAcctId) {
        return { ok: false, error: 'Ada rencana dengan data pokok yang tidak valid.' };
      }

      let icon_type: IconType =
        item.icon_type === 'iconify' || item.icon_type === 'image' || item.icon_type === 'emoji'
          ? item.icon_type
          : 'iconify';
      let icon_value =
        typeof item.icon_value === 'string' && item.icon_value
          ? item.icon_value
          : type === 'perawatan'
            ? 'mdi:wrench-outline'
            : 'mdi:flag-outline';
      const icon_bg =
        typeof item.icon_bg === 'string' && item.icon_bg ? item.icon_bg : '#3f7a68';

      if (
        icon_type === 'image' &&
        typeof item.iconData === 'string' &&
        item.iconData.startsWith('data:image/')
      ) {
        planImagesById[id] = item.iconData;
      } else if (icon_type === 'image') {
        icon_type = 'iconify';
        icon_value = type === 'perawatan' ? 'mdi:wrench-outline' : 'mdi:flag-outline';
      }

      const deadline =
        typeof item.deadline === 'string' && isValidYmd(item.deadline)
          ? item.deadline
          : null;
      const recurUnit: PlanRecurUnit | null =
        item.recur_unit === 'hari' ||
        item.recur_unit === 'minggu' ||
        item.recur_unit === 'bulan' ||
        item.recur_unit === 'tahun'
          ? item.recur_unit
          : type === 'perawatan'
            ? 'bulan'
            : null;
      const recurEvery =
        type === 'perawatan'
          ? Math.max(1, Math.round(Number(item.recur_every || 1)))
          : null;
      const nextDue =
        type === 'perawatan' && typeof item.next_due === 'string' && isValidYmd(item.next_due)
          ? item.next_due
          : null;
      const remindDaysBefore =
        typeof item.remind_days_before === 'number' && Number.isFinite(item.remind_days_before)
          ? Math.min(30, Math.max(-1, Math.round(item.remind_days_before)))
          : 3;
      const status: PlanStatus =
        item.status === 'aktif' || item.status === 'selesai' || item.status === 'arsip'
          ? item.status
          : 'aktif';
      const categoryId =
        typeof item.category_id === 'string' && catIds.has(item.category_id)
          ? item.category_id
          : null;
      const createdAt =
        typeof item.created_at === 'number' && Number.isFinite(item.created_at)
          ? item.created_at
          : Date.now();
      const updatedAt =
        typeof item.updated_at === 'number' && Number.isFinite(item.updated_at)
          ? item.updated_at
          : createdAt;

      planIds.add(id);
      plans.push({
        id,
        type,
        name,
        icon_type,
        icon_value,
        icon_bg,
        target_amount: Math.round(targetAmount),
        auto_target: item.auto_target === false ? false : true,
        deadline,
        account_id: resolvedAcctId,
        category_id: categoryId,
        recur_every: recurEvery,
        recur_unit: recurUnit,
        next_due: nextDue,
        remind_days_before: remindDaysBefore,
        note: typeof item.note === 'string' ? item.note : '',
        status,
        created_at: createdAt,
        updated_at: updatedAt,
      });
    }
  }

  const txImagesById: Record<string, string> = {};
  const tx: Transaction[] = [];
  const txIds = new Set<string>();
  for (const item of parsed.tx) {
    if (!isPlainObject(item)) {
      return { ok: false, error: 'Data transaksi tidak valid.' };
    }
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const date = typeof item.date === 'string' ? item.date.trim() : '';
    const kindRaw = item.kind ?? item.type;
    const kind = kindRaw === 'in' || kindRaw === 'out' ? kindRaw : null;
    const rawCatId =
      typeof item.category_id === 'string'
        ? item.category_id
        : typeof item.cat === 'string'
          ? item.cat
          : '';
    const category_id = rawCatId && catIds.has(rawCatId) ? rawCatId : null;
    const rawAcctId =
      typeof item.account_id === 'string'
        ? item.account_id
        : typeof item.acct === 'string'
          ? item.acct
          : '';
    const account_id =
      rawAcctId && acctIds.has(rawAcctId)
        ? rawAcctId
        : accts[0]?.id || '';
    const amount = Number(item.amount);
    const note = typeof item.note === 'string' ? item.note : '';
    const createdAt =
      typeof item.created_at === 'number' && Number.isFinite(item.created_at)
        ? item.created_at
        : typeof item.ts === 'number' && Number.isFinite(item.ts)
          ? item.ts
          : Date.now();
    const updatedAt =
      typeof item.updated_at === 'number' && Number.isFinite(item.updated_at)
        ? item.updated_at
        : createdAt;

    if (!id || !isValidYmd(date) || !kind || !Number.isFinite(amount) || amount <= 0 || !account_id) {
      return { ok: false, error: 'Ada transaksi dengan tanggal, tipe, rekening, atau jumlah tidak valid.' };
    }

    const rawImgData =
      typeof item.imgData === 'string' && item.imgData.startsWith('data:image/')
        ? item.imgData
        : typeof item.img === 'string' && item.img.startsWith('data:image/')
          ? item.img
          : '';
    if (rawImgData) {
      txImagesById[id] = rawImgData;
    }

    const plan_id =
      typeof item.plan_id === 'string' && planIds.has(item.plan_id) ? item.plan_id : null;
    const plan_item_id =
      plan_id && typeof item.plan_item_id === 'string' && item.plan_item_id
        ? item.plan_item_id
        : null;

    txIds.add(id);
    tx.push({
      id,
      date,
      kind,
      amount: Math.round(amount),
      category_id,
      account_id,
      note,
      image_path: '',
      plan_id,
      plan_item_id,
      created_at: createdAt,
      updated_at: updatedAt,
    });
  }

  const planItems: PlanItem[] = [];
  const planItemIds = new Set<string>();
  if (parsed.plan_items !== undefined) {
    if (!Array.isArray(parsed.plan_items)) {
      return { ok: false, error: 'Daftar komponen rencana tidak valid.' };
    }
    for (let i = 0; i < parsed.plan_items.length; i++) {
      const item = parsed.plan_items[i];
      if (!isPlainObject(item)) {
        return { ok: false, error: 'Data komponen rencana tidak valid.' };
      }
      const id = typeof item.id === 'string' ? item.id.trim() : '';
      const plan_id = typeof item.plan_id === 'string' ? item.plan_id.trim() : '';
      const name = typeof item.name === 'string' ? item.name.trim() : '';
      const est_price = Number(item.est_price ?? 0);
      const qty = Number(item.qty ?? 1);
      if (
        !id ||
        !planIds.has(plan_id) ||
        !name ||
        !isNonNegativeFinite(est_price) ||
        !Number.isFinite(qty) ||
        qty < 1
      ) {
        return { ok: false, error: 'Ada komponen rencana yang tidak valid.' };
      }
      const transaction_id =
        typeof item.transaction_id === 'string' && txIds.has(item.transaction_id)
          ? item.transaction_id
          : null;
      planItemIds.add(id);
      planItems.push({
        id,
        plan_id,
        name,
        est_price: Math.round(est_price),
        qty: Math.round(qty),
        sort_order: typeof item.sort_order === 'number' ? item.sort_order : i,
        transaction_id,
      });
    }
  }

  for (const t of tx) {
    if (t.plan_item_id && !planItemIds.has(t.plan_item_id)) {
      t.plan_item_id = null;
    }
  }

  const planDeposits: PlanDeposit[] = [];
  if (parsed.plan_deposits !== undefined) {
    if (!Array.isArray(parsed.plan_deposits)) {
      return { ok: false, error: 'Daftar setoran rencana tidak valid.' };
    }
    for (const item of parsed.plan_deposits) {
      if (!isPlainObject(item)) {
        return { ok: false, error: 'Data setoran rencana tidak valid.' };
      }
      const id = typeof item.id === 'string' ? item.id.trim() : '';
      const plan_id = typeof item.plan_id === 'string' ? item.plan_id.trim() : '';
      const date = typeof item.date === 'string' ? item.date.trim() : '';
      const kind = item.kind === 'setor' || item.kind === 'tarik' ? item.kind : null;
      const amount = Number(item.amount);
      if (!id || !planIds.has(plan_id) || !isValidYmd(date) || !kind || !Number.isFinite(amount) || amount <= 0) {
        return { ok: false, error: 'Ada setoran rencana yang tidak valid.' };
      }
      planDeposits.push({
        id,
        plan_id,
        date,
        kind,
        amount: Math.round(amount),
        note: typeof item.note === 'string' ? item.note : '',
        created_at:
          typeof item.created_at === 'number' && Number.isFinite(item.created_at)
            ? item.created_at
            : Date.now(),
      });
    }
  }

  const transferImagesById: Record<string, string> = {};
  const transfers: Transfer[] = [];
  if (parsed.transfers !== undefined) {
    if (!Array.isArray(parsed.transfers)) {
      return { ok: false, error: 'Daftar transfer tidak valid.' };
    }
    for (const item of parsed.transfers) {
      if (!isPlainObject(item)) {
        return { ok: false, error: 'Data transfer tidak valid.' };
      }
      const id = typeof item.id === 'string' ? item.id.trim() : '';
      const date = typeof item.date === 'string' ? item.date.trim() : '';
      const amount = Number(item.amount);
      const fromId = typeof item.from_account_id === 'string' ? item.from_account_id.trim() : '';
      const toId = typeof item.to_account_id === 'string' ? item.to_account_id.trim() : '';
      const note = typeof item.note === 'string' ? item.note : '';
      const createdAt =
        typeof item.created_at === 'number' && Number.isFinite(item.created_at)
          ? item.created_at
          : Date.now();
      const updatedAt =
        typeof item.updated_at === 'number' && Number.isFinite(item.updated_at)
          ? item.updated_at
          : createdAt;

      if (
        !id ||
        !isValidYmd(date) ||
        !Number.isFinite(amount) ||
        amount <= 0 ||
        !acctIds.has(fromId) ||
        !acctIds.has(toId) ||
        fromId === toId
      ) {
        return {
          ok: false,
          error: 'Ada transfer dengan rekening asal/tujuan, tanggal, atau jumlah tidak valid.',
        };
      }

      if (typeof item.imgData === 'string' && item.imgData.startsWith('data:image/')) {
        transferImagesById[id] = item.imgData;
      }

      transfers.push({
        id,
        date,
        amount: Math.round(amount),
        from_account_id: fromId,
        to_account_id: toId,
        note,
        image_path: '',
        created_at: createdAt,
        updated_at: updatedAt,
      });
    }
  }

  const profileName =
    isPlainObject(parsed.profile) && typeof parsed.profile.name === 'string'
      ? parsed.profile.name.trim().slice(0, 30) || 'Pengguna'
      : base.profile.name;

  const theme: ThemeMode =
    parsed.theme === 'auto' || parsed.theme === 'light' || parsed.theme === 'dark'
      ? parsed.theme
      : 'auto';

  const hapticEnabled =
    parsed.hapticEnabled === undefined ? true : Boolean(parsed.hapticEnabled);

  const planReminderEnabled =
    parsed.planReminderEnabled === undefined ? true : Boolean(parsed.planReminderEnabled);

  const planReminderTime =
    typeof parsed.planReminderTime === 'string' && /^\d{2}:\d{2}$/.test(parsed.planReminderTime)
      ? parsed.planReminderTime
      : '09:00';

  const introMode: IntroMode | undefined =
    parsed.introMode === 'full' || parsed.introMode === 'short' || parsed.introMode === 'off'
      ? parsed.introMode
      : undefined;

  let budgetTotal = 0;
  const budgetBy: Record<string, number> = {};
  if (isPlainObject(parsed.budget)) {
    const t = parsed.budget.total == null ? 0 : Number(parsed.budget.total);
    if (!isNonNegativeFinite(t)) {
      return { ok: false, error: 'Total anggaran di cadangan tidak valid.' };
    }
    budgetTotal = Math.round(t);
    if (isPlainObject(parsed.budget.by)) {
      for (const [k, val] of Object.entries(parsed.budget.by)) {
        const num = Number(val);
        if (catIds.has(k) && isNonNegativeFinite(num) && num > 0) {
          budgetBy[k] = Math.round(num);
        }
      }
    }
  }

  return {
    ok: true,
    data: {
      state: {
        v: 4,
        profile: { name: profileName },
        theme,
        ...(introMode ? { introMode } : {}),
        hapticEnabled,
        planReminderEnabled,
        planReminderTime,
        sample: Boolean(parsed.sample),
        cats,
        accts,
        tx,
        transfers,
        budget: { total: budgetTotal, by: budgetBy },
        plans,
        plan_items: planItems,
        plan_deposits: planDeposits,
      },
      txImagesById,
      transferImagesById,
      catImagesById,
      planImagesById,
    },
  };
}
