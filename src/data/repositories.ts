import { getToday, ymd } from '../logic/date.ts';
import { advanceRecurringDate, computePlanCollected } from '../logic/plans.ts';
import type {
  Account,
  AppState,
  Budget,
  Category,
  IconSpec,
  IntroMode,
  LastFilterSetting,
  Plan,
  PlanDeposit,
  PlanItem,
  PlanRecurUnit,
  PlanStatus,
  PlanType,
  ThemeMode,
  Transaction,
  Transfer,
  TxType,
} from '../types/models.ts';
import { emitDataChanged } from './events.ts';
import {
  clearAllAppImages,
  deleteImageFile,
  warmImageUrl,
} from './imageStore.ts';
import { dbQuery, dbTransaction, type SqlStatement } from './sqlite.ts';

interface CategoryRow extends Record<string, unknown> {
  id: string;
  name: string;
  kind: 'in' | 'out';
  icon_type: 'iconify' | 'image' | 'emoji';
  icon_value: string;
  icon_bg: string;
  is_hidden: number;
  sort_order: number;
  created_at: number;
}

interface AccountRow extends Record<string, unknown> {
  id: string;
  name: string;
  grp: 'aset' | 'liabilitas';
  icon_type: 'iconify' | 'image' | 'emoji';
  icon_value: string;
  init_amount: number;
  sort_order: number;
  created_at: number;
}

interface TransactionRow extends Record<string, unknown> {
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
}

interface TransferRow extends Record<string, unknown> {
  id: string;
  date: string;
  amount: number;
  from_account_id: string;
  to_account_id: string;
  note: string;
  image_path: string;
  created_at: number;
  updated_at: number;
}

interface BudgetRow extends Record<string, unknown> {
  category_id: string | null;
  limit_amount: number;
}

interface SettingRow extends Record<string, unknown> {
  key: string;
  value: string;
}

interface PlanRow extends Record<string, unknown> {
  id: string;
  type: PlanType;
  name: string;
  icon_type: 'iconify' | 'image' | 'emoji';
  icon_value: string;
  icon_bg: string;
  target_amount: number;
  auto_target: number;
  deadline: string | null;
  account_id: string;
  category_id: string | null;
  recur_every: number | null;
  recur_unit: PlanRecurUnit | null;
  next_due: string | null;
  remind_days_before: number;
  note: string;
  status: PlanStatus;
  created_at: number;
  updated_at: number;
}

interface PlanItemRow extends Record<string, unknown> {
  id: string;
  plan_id: string;
  name: string;
  est_price: number;
  qty: number;
  sort_order: number;
  transaction_id: string | null;
}

interface PlanDepositRow extends Record<string, unknown> {
  id: string;
  plan_id: string;
  date: string;
  kind: 'setor' | 'tarik';
  amount: number;
  note: string;
  created_at: number;
}

function mapCategoryRow(r: CategoryRow): Category {
  return {
    id: r.id,
    name: r.name,
    kind: r.kind,
    icon_type: r.icon_type,
    icon_value: r.icon_value,
    icon_bg: r.icon_bg || '#3f7a68',
    hidden: Boolean(Number(r.is_hidden)),
    sort_order: Number(r.sort_order) || 0,
    created_at: Number(r.created_at) || 0,
  };
}

function mapAccountRow(r: AccountRow): Account {
  return {
    id: r.id,
    name: r.name,
    group: r.grp,
    icon_type: r.icon_type,
    icon_value: r.icon_value,
    init: Number(r.init_amount) || 0,
    sort_order: Number(r.sort_order) || 0,
    created_at: Number(r.created_at) || 0,
  };
}

function mapTransferRow(r: TransferRow): Transfer {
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
  };
}

function mapPlanRow(r: PlanRow): Plan {
  return {
    id: r.id,
    type: r.type,
    name: r.name,
    icon_type: r.icon_type || 'iconify',
    icon_value: r.icon_value || 'mdi:flag-outline',
    icon_bg: r.icon_bg || '#3f7a68',
    target_amount: Number(r.target_amount) || 0,
    auto_target: Number(r.auto_target ?? 1) !== 0,
    deadline: r.deadline || null,
    account_id: r.account_id,
    category_id: r.category_id ?? null,
    recur_every: r.recur_every != null ? Number(r.recur_every) : null,
    recur_unit: r.recur_unit || null,
    next_due: r.next_due || null,
    remind_days_before:
      r.remind_days_before != null ? Number(r.remind_days_before) : 3,
    note: r.note || '',
    status: r.status || 'aktif',
    created_at: Number(r.created_at) || 0,
    updated_at: Number(r.updated_at) || 0,
  };
}

function mapPlanItemRow(r: PlanItemRow): PlanItem {
  return {
    id: r.id,
    plan_id: r.plan_id,
    name: r.name,
    est_price: Number(r.est_price) || 0,
    qty: Math.max(1, Number(r.qty) || 1),
    sort_order: Number(r.sort_order) || 0,
    transaction_id: r.transaction_id ?? null,
  };
}

function mapPlanDepositRow(r: PlanDepositRow): PlanDeposit {
  return {
    id: r.id,
    plan_id: r.plan_id,
    date: r.date,
    kind: r.kind,
    amount: Number(r.amount) || 0,
    note: r.note || '',
    created_at: Number(r.created_at) || 0,
  };
}

export const CategoryRepo = {
  async getAll(): Promise<Category[]> {
    const rows = await dbQuery<CategoryRow>(
      'SELECT id, name, kind, icon_type, icon_value, icon_bg, is_hidden, sort_order, created_at FROM categories ORDER BY sort_order ASC, rowid ASC;'
    );
    return rows.map(mapCategoryRow);
  },

  async getById(id: string): Promise<Category | null> {
    const rows = await dbQuery<CategoryRow>(
      'SELECT id, name, kind, icon_type, icon_value, icon_bg, is_hidden, sort_order, created_at FROM categories WHERE id = ?;',
      [id]
    );
    return rows[0] ? mapCategoryRow(rows[0]) : null;
  },

  async upsert(cat: Category, sortOrder?: number): Promise<void> {
    const existing = await this.getById(cat.id);
    const oldImagePath =
      existing && existing.icon_type === 'image' ? existing.icon_value : '';
    const order = sortOrder ?? cat.sort_order ?? existing?.sort_order ?? 999;
    const hiddenVal = (cat.hidden ?? existing?.hidden ?? false) ? 1 : 0;
    const createdAt = cat.created_at ?? existing?.created_at ?? Date.now();

    await dbTransaction([
      {
        statement:
          'INSERT OR REPLACE INTO categories (id, name, kind, icon_type, icon_value, icon_bg, is_hidden, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);',
        values: [
          cat.id,
          cat.name,
          cat.kind,
          cat.icon_type,
          cat.icon_value,
          cat.icon_bg || '#3f7a68',
          hiddenVal,
          order,
          createdAt,
        ],
      },
    ]);

    if (
      oldImagePath &&
      (cat.icon_type !== 'image' || oldImagePath !== cat.icon_value)
    ) {
      await deleteImageFile(oldImagePath);
    }
    emitDataChanged('categories');
  },

  async setHidden(id: string, hidden: boolean): Promise<void> {
    await dbTransaction([
      {
        statement: 'UPDATE categories SET is_hidden = ? WHERE id = ?;',
        values: [hidden ? 1 : 0, id],
      },
    ]);
    emitDataChanged('categories');
  },

  async reorder(orderedIds: string[]): Promise<void> {
    const stmts: SqlStatement[] = orderedIds.map((id, idx) => ({
      statement: 'UPDATE categories SET sort_order = ? WHERE id = ?;',
      values: [idx, id],
    }));
    await dbTransaction(stmts);
    emitDataChanged('categories');
  },

  async delete(id: string): Promise<void> {
    const existing = await this.getById(id);
    // ON DELETE SET NULL memperbarui transactions.category_id = NULL,
    // ON DELETE CASCADE menghapus baris budgets terkait secara otomatis di SQLite.
    await dbTransaction([
      { statement: 'DELETE FROM categories WHERE id = ?;', values: [id] },
    ]);
    if (existing && existing.icon_type === 'image' && existing.icon_value) {
      await deleteImageFile(existing.icon_value);
    }
    emitDataChanged('categories');
  },
};

export const AccountRepo = {
  async getAll(): Promise<Account[]> {
    const rows = await dbQuery<AccountRow>(
      'SELECT id, name, grp, icon_type, icon_value, init_amount, sort_order, created_at FROM accounts ORDER BY sort_order ASC, rowid ASC;'
    );
    return rows.map(mapAccountRow);
  },

  async getById(id: string): Promise<Account | null> {
    const rows = await dbQuery<AccountRow>(
      'SELECT id, name, grp, icon_type, icon_value, init_amount, sort_order, created_at FROM accounts WHERE id = ?;',
      [id]
    );
    return rows[0] ? mapAccountRow(rows[0]) : null;
  },

  async countPlans(accountId: string): Promise<number> {
    const rows = await dbQuery<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM plans WHERE account_id = ?;',
      [accountId]
    );
    return Number(rows[0]?.cnt || 0);
  },

  async countTransactions(accountId: string): Promise<number> {
    const rows = await dbQuery<{ cnt: number }>(
      `SELECT (
         (SELECT COUNT(*) FROM transactions WHERE account_id = ?) +
         (SELECT COUNT(*) FROM transfers WHERE from_account_id = ? OR to_account_id = ?) +
         (SELECT COUNT(*) FROM plans WHERE account_id = ?)
       ) AS cnt;`,
      [accountId, accountId, accountId, accountId]
    );
    return Number(rows[0]?.cnt || 0);
  },

  async upsert(acct: Account, sortOrder?: number): Promise<void> {
    const existing = await this.getById(acct.id);
    const order = sortOrder ?? acct.sort_order ?? existing?.sort_order ?? 999;
    const createdAt = acct.created_at ?? existing?.created_at ?? Date.now();
    await dbTransaction([
      {
        statement:
          'INSERT OR REPLACE INTO accounts (id, name, grp, icon_type, icon_value, init_amount, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
        values: [
          acct.id,
          acct.name,
          acct.group,
          acct.icon_type || 'emoji',
          acct.icon_value || '🏦',
          Math.round(acct.init || 0),
          order,
          createdAt,
        ],
      },
    ]);
    emitDataChanged('accounts');
  },

  async delete(id: string): Promise<void> {
    const cnt = await this.countTransactions(id);
    if (cnt > 0) {
      throw new Error(
        `Rekening masih dipakai oleh ${cnt} transaksi, transfer, atau rencana. Pindahkan terlebih dahulu.`
      );
    }
    await dbTransaction([
      { statement: 'DELETE FROM accounts WHERE id = ?;', values: [id] },
    ]);
    emitDataChanged('accounts');
  },

  async reassignAndDelete(fromAccountId: string, toAccountId: string): Promise<void> {
    if (!fromAccountId || !toAccountId || fromAccountId === toAccountId) {
      throw new Error('Pilih rekening tujuan yang berbeda.');
    }
    const target = await this.getById(toAccountId);
    if (!target) {
      throw new Error('Rekening tujuan tidak ditemukan.');
    }
    const planCount = await this.countPlans(fromAccountId);
    if (planCount > 0 && target.group !== 'aset') {
      throw new Error('Rencana pada rekening ini hanya bisa dipindahkan ke rekening aset.');
    }
    const now = Date.now();
    await dbTransaction([
      {
        statement:
          'UPDATE transactions SET account_id = ?, updated_at = ? WHERE account_id = ?;',
        values: [toAccountId, now, fromAccountId],
      },
      {
        // Hapus transfer antara dua rekening yang digabung agar tidak melanggar CHECK(from <> to)
        statement:
          'DELETE FROM transfers WHERE (from_account_id = ? AND to_account_id = ?) OR (from_account_id = ? AND to_account_id = ?);',
        values: [fromAccountId, toAccountId, toAccountId, fromAccountId],
      },
      {
        statement:
          'UPDATE transfers SET from_account_id = ?, updated_at = ? WHERE from_account_id = ?;',
        values: [toAccountId, now, fromAccountId],
      },
      {
        statement:
          'UPDATE transfers SET to_account_id = ?, updated_at = ? WHERE to_account_id = ?;',
        values: [toAccountId, now, fromAccountId],
      },
      {
        statement:
          'UPDATE plans SET account_id = ?, updated_at = ? WHERE account_id = ?;',
        values: [toAccountId, now, fromAccountId],
      },
      {
        statement: 'DELETE FROM accounts WHERE id = ?;',
        values: [fromAccountId],
      },
    ]);
    emitDataChanged('all');
  },
};

export const TransactionRepo = {
  async getAll(): Promise<Transaction[]> {
    const rows = await dbQuery<TransactionRow>(
      'SELECT id, date, kind, amount, category_id, account_id, note, image_path, plan_id, plan_item_id, created_at, updated_at FROM transactions ORDER BY date DESC, created_at DESC;'
    );
    return rows.map((r) => ({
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
    }));
  },

  async getById(id: string): Promise<Transaction | null> {
    const rows = await dbQuery<TransactionRow>(
      'SELECT id, date, kind, amount, category_id, account_id, note, image_path, plan_id, plan_item_id, created_at, updated_at FROM transactions WHERE id = ?;',
      [id]
    );
    const r = rows[0];
    if (!r) return null;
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
    };
  },

  async upsert(tx: Transaction, previousImgPath?: string): Promise<void> {
    // Jika kategori ada, pastikan tipe transaksi selalu selaras dengan tipe kategori di DB
    let resolvedKind: TxType = tx.kind;
    if (tx.category_id) {
      const cat = await CategoryRepo.getById(tx.category_id);
      if (cat) resolvedKind = cat.kind;
    }

    const now = Date.now();
    const stmts: SqlStatement[] = [
      {
        statement:
          'INSERT OR REPLACE INTO transactions (id, date, kind, amount, category_id, account_id, note, image_path, plan_id, plan_item_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);',
        values: [
          tx.id,
          tx.date,
          resolvedKind,
          Math.round(tx.amount),
          tx.category_id ?? null,
          tx.account_id,
          tx.note || '',
          tx.image_path || '',
          tx.plan_id ?? null,
          tx.plan_item_id ?? null,
          tx.created_at || now,
          now,
        ],
      },
    ];
    if (tx.plan_item_id) {
      stmts.push({
        statement: 'UPDATE plan_items SET transaction_id = ? WHERE id = ?;',
        values: [tx.id, tx.plan_item_id],
      });
    }

    await dbTransaction(stmts);

    if (previousImgPath && previousImgPath !== tx.image_path) {
      await deleteImageFile(previousImgPath);
    }
    emitDataChanged('transactions');
  },

  async delete(id: string, imgPath?: string): Promise<void> {
    const resolvedPath = imgPath ?? (await this.getById(id))?.image_path ?? '';
    await dbTransaction([
      { statement: 'DELETE FROM transactions WHERE id = ?;', values: [id] },
    ]);
    if (resolvedPath) {
      await deleteImageFile(resolvedPath);
    }
    emitDataChanged('transactions');
  },
};

export const TransferRepo = {
  async getAll(): Promise<Transfer[]> {
    const rows = await dbQuery<TransferRow>(
      'SELECT id, date, amount, from_account_id, to_account_id, note, image_path, created_at, updated_at FROM transfers ORDER BY date DESC, created_at DESC;'
    );
    return rows.map(mapTransferRow);
  },

  async getById(id: string): Promise<Transfer | null> {
    const rows = await dbQuery<TransferRow>(
      'SELECT id, date, amount, from_account_id, to_account_id, note, image_path, created_at, updated_at FROM transfers WHERE id = ?;',
      [id]
    );
    return rows[0] ? mapTransferRow(rows[0]) : null;
  },

  async upsert(tr: Transfer, previousImgPath?: string): Promise<void> {
    if (!tr.from_account_id || !tr.to_account_id || tr.from_account_id === tr.to_account_id) {
      throw new Error('Rekening asal dan tujuan transfer harus berbeda.');
    }
    const amt = Math.round(tr.amount);
    if (amt <= 0) {
      throw new Error('Jumlah transfer harus lebih dari 0.');
    }

    const now = Date.now();
    await dbTransaction([
      {
        statement:
          'INSERT OR REPLACE INTO transfers (id, date, amount, from_account_id, to_account_id, note, image_path, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);',
        values: [
          tr.id,
          tr.date,
          amt,
          tr.from_account_id,
          tr.to_account_id,
          tr.note || '',
          tr.image_path || '',
          tr.created_at || now,
          now,
        ],
      },
    ]);

    if (previousImgPath && previousImgPath !== tr.image_path) {
      await deleteImageFile(previousImgPath);
    }
    emitDataChanged('transactions');
  },

  async delete(id: string, imgPath?: string): Promise<void> {
    const resolvedPath = imgPath ?? (await this.getById(id))?.image_path ?? '';
    await dbTransaction([
      { statement: 'DELETE FROM transfers WHERE id = ?;', values: [id] },
    ]);
    if (resolvedPath) {
      await deleteImageFile(resolvedPath);
    }
    emitDataChanged('transactions');
  },
};

export const BudgetRepo = {
  async get(): Promise<Budget> {
    const rows = await dbQuery<BudgetRow>(
      'SELECT category_id, limit_amount FROM budgets;'
    );
    let total = 0;
    const by: Record<string, number> = {};
    for (const r of rows) {
      const amt = Number(r.limit_amount) || 0;
      if (r.category_id === null || r.category_id === '') {
        total = amt;
      } else if (amt > 0) {
        by[r.category_id] = amt;
      }
    }
    return { total, by };
  },

  async save(budget: Budget): Promise<void> {
    const stmts: SqlStatement[] = [{ statement: 'DELETE FROM budgets;' }];
    if (budget.total > 0) {
      stmts.push({
        statement:
          'INSERT INTO budgets (category_id, limit_amount) VALUES (NULL, ?);',
        values: [Math.round(budget.total)],
      });
    }
    for (const [catId, amount] of Object.entries(budget.by || {})) {
      if (amount > 0 && catId) {
        stmts.push({
          statement:
            'INSERT OR REPLACE INTO budgets (category_id, limit_amount) VALUES (?, ?);',
          values: [catId, Math.round(amount)],
        });
      }
    }
    await dbTransaction(stmts);
    emitDataChanged('budgets');
  },
};

export interface AddDefaultsSetting {
  lastCatOut?: string;
  lastCatIn?: string;
  lastAcctId?: string;
}

export const SettingsRepo = {
  async getAll(): Promise<Record<string, string>> {
    const rows = await dbQuery<SettingRow>('SELECT key, value FROM settings;');
    const map: Record<string, string> = {};
    for (const r of rows) {
      map[r.key] = r.value;
    }
    return map;
  },

  async get(key: string): Promise<string | null> {
    const all = await this.getAll();
    return all[key] ?? null;
  },

  async set(key: string, value: string): Promise<void> {
    await dbTransaction([
      {
        statement:
          'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);',
        values: [key, value],
      },
    ]);
    emitDataChanged('settings');
  },

  async saveProfileName(name: string): Promise<void> {
    await this.set('profile_name', name);
  },

  async saveTheme(theme: ThemeMode): Promise<void> {
    await this.set('theme', theme);
  },

  async getHapticEnabled(): Promise<boolean> {
    const v = await this.get('haptic_enabled');
    return v !== '0';
  },

  async setHapticEnabled(enabled: boolean): Promise<void> {
    await this.set('haptic_enabled', enabled ? '1' : '0');
  },

  async getIntroModeSetting(): Promise<IntroMode | null> {
    const v = await this.get('intro_mode');
    if (v === 'full' || v === 'short' || v === 'off') return v;
    return null;
  },

  async getEffectiveIntroMode(): Promise<IntroMode> {
    const all = await this.getAll();
    const raw = all.intro_mode;
    if (raw === 'full' || raw === 'short' || raw === 'off') {
      syncIntroHintCache(raw, all.intro_seen === '1');
      return raw;
    }
    const seen = all.intro_seen === '1';
    const effective: IntroMode = seen ? 'short' : 'full';
    syncIntroHintCache(null, seen);
    return effective;
  },

  async setIntroMode(mode: IntroMode): Promise<void> {
    await dbTransaction([
      {
        statement: 'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);',
        values: ['intro_mode', mode],
      },
      {
        statement: 'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);',
        values: ['intro_seen', '1'],
      },
    ]);
    syncIntroHintCache(mode, true);
    emitDataChanged('settings');
  },

  async hasSeenIntro(): Promise<boolean> {
    return (await this.get('intro_seen')) === '1';
  },

  async markIntroSeen(): Promise<void> {
    const mode = await this.getIntroModeSetting();
    await this.set('intro_seen', '1');
    syncIntroHintCache(mode, true);
  },

  async getAddDefaults(): Promise<AddDefaultsSetting> {
    const all = await this.getAll();
    return {
      lastCatOut: all.last_cat_out || undefined,
      lastCatIn: all.last_cat_in || undefined,
      lastAcctId: all.last_acct_id || undefined,
    };
  },

  async saveAddDefaults(patch: AddDefaultsSetting): Promise<void> {
    const stmts: SqlStatement[] = [];
    if (patch.lastCatOut !== undefined) {
      stmts.push({
        statement: 'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);',
        values: ['last_cat_out', patch.lastCatOut],
      });
    }
    if (patch.lastCatIn !== undefined) {
      stmts.push({
        statement: 'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);',
        values: ['last_cat_in', patch.lastCatIn],
      });
    }
    if (patch.lastAcctId !== undefined) {
      stmts.push({
        statement: 'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);',
        values: ['last_acct_id', patch.lastAcctId],
      });
    }
    if (stmts.length > 0) {
      await dbTransaction(stmts);
    }
  },

  async getLastFilter(): Promise<LastFilterSetting | null> {
    const raw = await this.get('last_filter');
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<LastFilterSetting>;
      if (
        parsed.filter === 'harian' ||
        parsed.filter === 'mingguan' ||
        parsed.filter === 'bulanan' ||
        parsed.filter === 'tahunan' ||
        parsed.filter === 'periode'
      ) {
        const todayStr = ymd(getToday());
        return {
          filter: parsed.filter,
          anchor: typeof parsed.anchor === 'string' ? parsed.anchor : todayStr,
          from: typeof parsed.from === 'string' ? parsed.from : todayStr,
          to: typeof parsed.to === 'string' ? parsed.to : todayStr,
        };
      }
    } catch {
      // ignore
    }
    return null;
  },

  async saveLastFilter(val: LastFilterSetting): Promise<void> {
    await this.set('last_filter', JSON.stringify(val));
  },

  async getRecentIcons(): Promise<IconSpec[]> {
    const raw = await this.get('recent_icons');
    if (!raw) return [];
    try {
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      return arr
        .filter(
          (x): x is IconSpec =>
            x &&
            (x.icon_type === 'iconify' ||
              x.icon_type === 'emoji' ||
              x.icon_type === 'image') &&
            typeof x.icon_value === 'string' &&
            x.icon_value.length > 0
        )
        .slice(0, 24);
    } catch {
      return [];
    }
  },

  async pushRecentIcon(spec: IconSpec): Promise<IconSpec[]> {
    if (!spec.icon_value || spec.icon_type === 'image') {
      return this.getRecentIcons();
    }
    const cur = await this.getRecentIcons();
    const filtered = cur.filter(
      (x) => !(x.icon_type === spec.icon_type && x.icon_value === spec.icon_value)
    );
    const next = [spec, ...filtered].slice(0, 24);
    await this.set('recent_icons', JSON.stringify(next));
    return next;
  },

  async getPlanReminderEnabled(): Promise<boolean> {
    const v = await this.get('plan_reminder_enabled');
    return v !== '0';
  },

  async setPlanReminderEnabled(enabled: boolean): Promise<void> {
    await this.set('plan_reminder_enabled', enabled ? '1' : '0');
  },

  async getPlanReminderTime(): Promise<string> {
    const v = await this.get('plan_reminder_time');
    return v && /^\d{2}:\d{2}$/.test(v) ? v : '09:00';
  },

  async setPlanReminderTime(time: string): Promise<void> {
    const safe = /^\d{2}:\d{2}$/.test(time) ? time : '09:00';
    await this.set('plan_reminder_time', safe);
  },

  async getNotifPermissionAsked(): Promise<boolean> {
    return (await this.get('plan_notif_asked')) === '1';
  },

  async setNotifPermissionAsked(asked: boolean): Promise<void> {
    await this.set('plan_notif_asked', asked ? '1' : '0');
  },

  async getNotifPermissionDeniedBanner(): Promise<boolean> {
    return (await this.get('plan_notif_denied')) === '1';
  },

  async setNotifPermissionDeniedBanner(denied: boolean): Promise<void> {
    await this.set('plan_notif_denied', denied ? '1' : '0');
  },
};

export const PlanRepo = {
  async getAll(): Promise<Plan[]> {
    const rows = await dbQuery<PlanRow>(
      'SELECT id, type, name, icon_type, icon_value, icon_bg, target_amount, auto_target, deadline, account_id, category_id, recur_every, recur_unit, next_due, remind_days_before, note, status, created_at, updated_at FROM plans ORDER BY updated_at DESC;'
    );
    return rows.map(mapPlanRow);
  },

  async getById(id: string): Promise<Plan | null> {
    const rows = await dbQuery<PlanRow>(
      'SELECT id, type, name, icon_type, icon_value, icon_bg, target_amount, auto_target, deadline, account_id, category_id, recur_every, recur_unit, next_due, remind_days_before, note, status, created_at, updated_at FROM plans WHERE id = ?;',
      [id]
    );
    return rows[0] ? mapPlanRow(rows[0]) : null;
  },

  async getItems(planId: string): Promise<PlanItem[]> {
    const rows = await dbQuery<PlanItemRow>(
      'SELECT id, plan_id, name, est_price, qty, sort_order, transaction_id FROM plan_items WHERE plan_id = ? ORDER BY sort_order ASC, rowid ASC;',
      [planId]
    );
    return rows.map(mapPlanItemRow);
  },

  async getAllItems(): Promise<PlanItem[]> {
    const rows = await dbQuery<PlanItemRow>(
      'SELECT id, plan_id, name, est_price, qty, sort_order, transaction_id FROM plan_items ORDER BY sort_order ASC, rowid ASC;'
    );
    return rows.map(mapPlanItemRow);
  },

  async getDeposits(planId: string): Promise<PlanDeposit[]> {
    const rows = await dbQuery<PlanDepositRow>(
      'SELECT id, plan_id, date, kind, amount, note, created_at FROM plan_deposits WHERE plan_id = ? ORDER BY date DESC, created_at DESC;',
      [planId]
    );
    return rows.map(mapPlanDepositRow);
  },

  async getAllDeposits(): Promise<PlanDeposit[]> {
    const rows = await dbQuery<PlanDepositRow>(
      'SELECT id, plan_id, date, kind, amount, note, created_at FROM plan_deposits ORDER BY date DESC, created_at DESC;'
    );
    return rows.map(mapPlanDepositRow);
  },

  async upsertPlan(plan: Plan, items?: PlanItem[]): Promise<void> {
    const acct = await AccountRepo.getById(plan.account_id);
    if (!acct) {
      throw new Error('Rekening sumber rencana tidak ditemukan.');
    }
    if (acct.group === 'liabilitas') {
      throw new Error('Rekening liabilitas tidak dapat dipakai sebagai sumber dana rencana.');
    }

    const existing = await this.getById(plan.id);
    const oldImagePath =
      existing && existing.icon_type === 'image' ? existing.icon_value : '';
    const now = Date.now();
    const createdAt = plan.created_at || existing?.created_at || now;
    const updatedAt = plan.updated_at || now;

    const stmts: SqlStatement[] = [
      {
        statement:
          'INSERT OR REPLACE INTO plans (id, type, name, icon_type, icon_value, icon_bg, target_amount, auto_target, deadline, account_id, category_id, recur_every, recur_unit, next_due, remind_days_before, note, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);',
        values: [
          plan.id,
          plan.type,
          plan.name.trim(),
          plan.icon_type || 'iconify',
          plan.icon_value || 'mdi:flag-outline',
          plan.icon_bg || '#3f7a68',
          Math.max(0, Math.round(plan.target_amount || 0)),
          plan.auto_target === false ? 0 : 1,
          plan.deadline || null,
          plan.account_id,
          plan.category_id || null,
          plan.type === 'perawatan' ? Math.max(1, Math.round(plan.recur_every || 1)) : null,
          plan.type === 'perawatan' ? plan.recur_unit || 'bulan' : null,
          plan.type === 'perawatan' ? plan.next_due || null : null,
          plan.remind_days_before != null ? Math.round(plan.remind_days_before) : 3,
          plan.note || '',
          plan.status || 'aktif',
          createdAt,
          updatedAt,
        ],
      },
    ];

    if (items !== undefined) {
      const existingItems = await this.getItems(plan.id);
      const nextIds = new Set(items.map((it) => it.id));
      for (const oldItem of existingItems) {
        if (!nextIds.has(oldItem.id)) {
          stmts.push({
            statement: 'DELETE FROM plan_items WHERE id = ?;',
            values: [oldItem.id],
          });
        }
      }
      const existingById = new Map(existingItems.map((it) => [it.id, it]));
      items.forEach((it, idx) => {
        const prevTxId = it.transaction_id ?? existingById.get(it.id)?.transaction_id ?? null;
        stmts.push({
          statement:
            'INSERT OR REPLACE INTO plan_items (id, plan_id, name, est_price, qty, sort_order, transaction_id) VALUES (?, ?, ?, ?, ?, ?, ?);',
          values: [
            it.id,
            plan.id,
            it.name.trim(),
            Math.max(0, Math.round(it.est_price || 0)),
            Math.max(1, Math.round(it.qty || 1)),
            idx,
            prevTxId,
          ],
        });
      });
    }

    await dbTransaction(stmts);
    if (
      oldImagePath &&
      (plan.icon_type !== 'image' || oldImagePath !== plan.icon_value)
    ) {
      await deleteImageFile(oldImagePath);
    }
    emitDataChanged('plans');
  },

  async setStatus(id: string, status: PlanStatus): Promise<void> {
    await dbTransaction([
      {
        statement: 'UPDATE plans SET status = ?, updated_at = ? WHERE id = ?;',
        values: [status, Date.now(), id],
      },
    ]);
    emitDataChanged('plans');
  },

  async deletePlan(id: string): Promise<void> {
    const existing = await this.getById(id);
    await dbTransaction([
      { statement: 'DELETE FROM plans WHERE id = ?;', values: [id] },
    ]);
    if (existing && existing.icon_type === 'image' && existing.icon_value) {
      await deleteImageFile(existing.icon_value);
    }
    emitDataChanged('all');
  },

  async addDeposit(deposit: PlanDeposit): Promise<void> {
    const amt = Math.round(deposit.amount || 0);
    if (amt <= 0) {
      throw new Error('Jumlah harus lebih dari Rp 0.');
    }
    if (deposit.kind === 'tarik') {
      const existingDeposits = await this.getDeposits(deposit.plan_id);
      const terkumpul = computePlanCollected(existingDeposits);
      if (amt > terkumpul) {
        throw new Error('Jumlah tarik melebihi dana terkumpul rencana.');
      }
    }
    await dbTransaction([
      {
        statement:
          'INSERT OR REPLACE INTO plan_deposits (id, plan_id, date, kind, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?);',
        values: [
          deposit.id,
          deposit.plan_id,
          deposit.date,
          deposit.kind,
          amt,
          deposit.note || '',
          deposit.created_at || Date.now(),
        ],
      },
    ]);
    emitDataChanged('plans');
  },

  async deleteDeposit(depositId: string): Promise<void> {
    await dbTransaction([
      { statement: 'DELETE FROM plan_deposits WHERE id = ?;', values: [depositId] },
    ]);
    emitDataChanged('plans');
  },

  async recordPlanTransaction(
    tx: Transaction,
    options: {
      previousImgPath?: string;
      action: 'beli' | 'item' | 'perawatan';
    }
  ): Promise<void> {
    let resolvedKind: TxType = tx.kind;
    if (tx.category_id) {
      const cat = await CategoryRepo.getById(tx.category_id);
      if (cat) resolvedKind = cat.kind;
    }

    const now = Date.now();
    const stmts: SqlStatement[] = [
      {
        statement:
          'INSERT OR REPLACE INTO transactions (id, date, kind, amount, category_id, account_id, note, image_path, plan_id, plan_item_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);',
        values: [
          tx.id,
          tx.date,
          resolvedKind,
          Math.round(tx.amount),
          tx.category_id ?? null,
          tx.account_id,
          tx.note || '',
          tx.image_path || '',
          tx.plan_id ?? null,
          tx.plan_item_id ?? null,
          tx.created_at || now,
          now,
        ],
      },
    ];

    if (tx.plan_item_id) {
      stmts.push({
        statement: 'UPDATE plan_items SET transaction_id = ? WHERE id = ?;',
        values: [tx.id, tx.plan_item_id],
      });
    }

    if (tx.plan_id) {
      if (options.action === 'beli') {
        stmts.push({
          statement: 'UPDATE plans SET status = ?, updated_at = ? WHERE id = ?;',
          values: ['selesai', now, tx.plan_id],
        });
      } else if (options.action === 'item' && tx.plan_item_id) {
        const items = await this.getItems(tx.plan_id);
        const allPurchased =
          items.length > 0 &&
          items.every((it) => it.id === tx.plan_item_id || Boolean(it.transaction_id));
        if (allPurchased) {
          stmts.push({
            statement: 'UPDATE plans SET status = ?, updated_at = ? WHERE id = ?;',
            values: ['selesai', now, tx.plan_id],
          });
        }
      } else if (options.action === 'perawatan') {
        const plan = await this.getById(tx.plan_id);
        if (plan && plan.type === 'perawatan' && plan.next_due && plan.recur_every && plan.recur_unit) {
          const nextDue = advanceRecurringDate(plan.next_due, plan.recur_every, plan.recur_unit);
          stmts.push({
            statement: 'UPDATE plans SET next_due = ?, updated_at = ? WHERE id = ?;',
            values: [nextDue, now, tx.plan_id],
          });
        }
      }
    }

    await dbTransaction(stmts);
    if (options.previousImgPath && options.previousImgPath !== tx.image_path) {
      await deleteImageFile(options.previousImgPath);
    }
    emitDataChanged('all');
  },
};

export const AppDataRepo = {
  async loadState(): Promise<AppState> {
    const [cats, accts, tx, transfers, budget, plans, planItems, planDeposits, settings] =
      await Promise.all([
        CategoryRepo.getAll(),
        AccountRepo.getAll(),
        TransactionRepo.getAll(),
        TransferRepo.getAll(),
        BudgetRepo.get(),
        PlanRepo.getAll(),
        PlanRepo.getAllItems(),
        PlanRepo.getAllDeposits(),
        SettingsRepo.getAll(),
      ]);

    const themeRaw = settings.theme;
    const theme: ThemeMode =
      themeRaw === 'light' || themeRaw === 'dark' || themeRaw === 'auto'
        ? themeRaw
        : 'auto';

    const introRaw = settings.intro_mode;
    const seenIntro = settings.intro_seen === '1';
    const introMode: IntroMode =
      introRaw === 'full' || introRaw === 'short' || introRaw === 'off'
        ? introRaw
        : seenIntro
          ? 'short'
          : 'full';

    await Promise.all([
      ...tx
        .filter((t) => Boolean(t.image_path))
        .map((t) => warmImageUrl(t.image_path)),
      ...transfers
        .filter((tr) => Boolean(tr.image_path))
        .map((tr) => warmImageUrl(tr.image_path)),
      ...cats
        .filter((c) => c.icon_type === 'image' && Boolean(c.icon_value))
        .map((c) => warmImageUrl(c.icon_value)),
      ...plans
        .filter((p) => p.icon_type === 'image' && Boolean(p.icon_value))
        .map((p) => warmImageUrl(p.icon_value)),
    ]);

    return {
      v: 4,
      profile: { name: settings.profile_name || 'Pengguna' },
      theme,
      introMode,
      hapticEnabled: settings.haptic_enabled !== '0',
      planReminderEnabled: settings.plan_reminder_enabled !== '0',
      planReminderTime:
        settings.plan_reminder_time && /^\d{2}:\d{2}$/.test(settings.plan_reminder_time)
          ? settings.plan_reminder_time
          : '09:00',
      sample: settings.is_sample === '1',
      cats,
      accts,
      tx,
      transfers,
      budget,
      plans,
      plan_items: planItems,
      plan_deposits: planDeposits,
    };
  },

  async replaceAll(
    state: AppState,
    options?: { clearImages?: boolean }
  ): Promise<void> {
    if (options?.clearImages) {
      await clearAllAppImages();
    }

    const now = Date.now();
    // Urutan DELETE dan INSERT menjaga integritas foreign keys termasuk relasi siklik opsional transaksi <-> item rencana
    const stmts: SqlStatement[] = [
      { statement: 'UPDATE transactions SET plan_item_id = NULL;' },
      { statement: 'DELETE FROM plan_deposits;' },
      { statement: 'DELETE FROM plan_items;' },
      { statement: 'DELETE FROM transactions;' },
      { statement: 'DELETE FROM plans;' },
      { statement: 'DELETE FROM transfers;' },
      { statement: 'DELETE FROM budgets;' },
      { statement: 'DELETE FROM categories;' },
      { statement: 'DELETE FROM accounts;' },
    ];

    const acctIds = new Set<string>();
    const asetAcctIds = new Set<string>();
    state.accts.forEach((a, idx) => {
      acctIds.add(a.id);
      if (a.group === 'aset') asetAcctIds.add(a.id);
      stmts.push({
        statement:
          'INSERT OR REPLACE INTO accounts (id, name, grp, icon_type, icon_value, init_amount, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
        values: [
          a.id,
          a.name,
          a.group,
          a.icon_type || 'emoji',
          a.icon_value || '🏦',
          Math.round(a.init || 0),
          a.sort_order ?? idx,
          a.created_at ?? now,
        ],
      });
    });

    const catIds = new Set<string>();
    state.cats.forEach((c, idx) => {
      catIds.add(c.id);
      stmts.push({
        statement:
          'INSERT OR REPLACE INTO categories (id, name, kind, icon_type, icon_value, icon_bg, is_hidden, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);',
        values: [
          c.id,
          c.name,
          c.kind,
          c.icon_type || 'iconify',
          c.icon_value || 'mdi:tag-outline',
          c.icon_bg || '#3f7a68',
          c.hidden ? 1 : 0,
          c.sort_order ?? idx,
          c.created_at ?? now,
        ],
      });
    });

    const fallbackAsetId = state.accts.find((a) => a.group === 'aset')?.id || '';
    const planIds = new Set<string>();
    (state.plans || []).forEach((p) => {
      const acctId =
        p.account_id && asetAcctIds.has(p.account_id) ? p.account_id : fallbackAsetId;
      if (!acctId) return;
      planIds.add(p.id);
      const catId = p.category_id && catIds.has(p.category_id) ? p.category_id : null;
      stmts.push({
        statement:
          'INSERT OR REPLACE INTO plans (id, type, name, icon_type, icon_value, icon_bg, target_amount, auto_target, deadline, account_id, category_id, recur_every, recur_unit, next_due, remind_days_before, note, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);',
        values: [
          p.id,
          p.type,
          p.name,
          p.icon_type || 'iconify',
          p.icon_value || 'mdi:flag-outline',
          p.icon_bg || '#3f7a68',
          Math.max(0, Math.round(p.target_amount || 0)),
          p.auto_target === false ? 0 : 1,
          p.deadline || null,
          acctId,
          catId,
          p.type === 'perawatan' ? Math.max(1, Math.round(p.recur_every || 1)) : null,
          p.type === 'perawatan' ? p.recur_unit || 'bulan' : null,
          p.type === 'perawatan' ? p.next_due || null : null,
          p.remind_days_before != null ? Math.round(p.remind_days_before) : 3,
          p.note || '',
          p.status || 'aktif',
          p.created_at || now,
          p.updated_at || now,
        ],
      });
    });

    const fallbackAcctId = state.accts[0]?.id || '';
    const txIds = new Set<string>();
    const pendingTxPlanItems: Array<{ txId: string; planItemId: string }> = [];
    state.tx.forEach((t) => {
      const acctId =
        t.account_id && acctIds.has(t.account_id)
          ? t.account_id
          : fallbackAcctId;
      if (!acctId) return;
      txIds.add(t.id);
      const catId =
        t.category_id && catIds.has(t.category_id) ? t.category_id : null;
      const planId = t.plan_id && planIds.has(t.plan_id) ? t.plan_id : null;
      if (planId && t.plan_item_id) {
        pendingTxPlanItems.push({ txId: t.id, planItemId: t.plan_item_id });
      }
      stmts.push({
        statement:
          'INSERT OR REPLACE INTO transactions (id, date, kind, amount, category_id, account_id, note, image_path, plan_id, plan_item_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?);',
        values: [
          t.id,
          t.date,
          t.kind,
          Math.round(t.amount),
          catId,
          acctId,
          t.note || '',
          t.image_path || '',
          planId,
          t.created_at || now,
          t.updated_at || now,
        ],
      });
    });

    const planItemIds = new Set<string>();
    (state.plan_items || []).forEach((it, idx) => {
      if (!planIds.has(it.plan_id)) return;
      planItemIds.add(it.id);
      const txId = it.transaction_id && txIds.has(it.transaction_id) ? it.transaction_id : null;
      stmts.push({
        statement:
          'INSERT OR REPLACE INTO plan_items (id, plan_id, name, est_price, qty, sort_order, transaction_id) VALUES (?, ?, ?, ?, ?, ?, ?);',
        values: [
          it.id,
          it.plan_id,
          it.name,
          Math.max(0, Math.round(it.est_price || 0)),
          Math.max(1, Math.round(it.qty || 1)),
          it.sort_order ?? idx,
          txId,
        ],
      });
    });

    for (const pair of pendingTxPlanItems) {
      if (planItemIds.has(pair.planItemId)) {
        stmts.push({
          statement: 'UPDATE transactions SET plan_item_id = ? WHERE id = ?;',
          values: [pair.planItemId, pair.txId],
        });
      }
    }

    (state.plan_deposits || []).forEach((d) => {
      if (!planIds.has(d.plan_id) || d.amount <= 0) return;
      stmts.push({
        statement:
          'INSERT OR REPLACE INTO plan_deposits (id, plan_id, date, kind, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?);',
        values: [
          d.id,
          d.plan_id,
          d.date,
          d.kind === 'tarik' ? 'tarik' : 'setor',
          Math.round(d.amount),
          d.note || '',
          d.created_at || now,
        ],
      });
    });

    (state.transfers || []).forEach((tr) => {
      if (
        !tr.from_account_id ||
        !tr.to_account_id ||
        tr.from_account_id === tr.to_account_id ||
        !acctIds.has(tr.from_account_id) ||
        !acctIds.has(tr.to_account_id) ||
        tr.amount <= 0
      ) {
        return;
      }
      stmts.push({
        statement:
          'INSERT OR REPLACE INTO transfers (id, date, amount, from_account_id, to_account_id, note, image_path, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);',
        values: [
          tr.id,
          tr.date,
          Math.round(tr.amount),
          tr.from_account_id,
          tr.to_account_id,
          tr.note || '',
          tr.image_path || '',
          tr.created_at || now,
          tr.updated_at || now,
        ],
      });
    });

    if (state.budget.total > 0) {
      stmts.push({
        statement:
          'INSERT INTO budgets (category_id, limit_amount) VALUES (NULL, ?);',
        values: [Math.round(state.budget.total)],
      });
    }
    for (const [catId, amount] of Object.entries(state.budget.by || {})) {
      if (amount > 0 && catIds.has(catId)) {
        stmts.push({
          statement:
            'INSERT OR REPLACE INTO budgets (category_id, limit_amount) VALUES (?, ?);',
          values: [catId, Math.round(amount)],
        });
      }
    }

    stmts.push(
      {
        statement:
          'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);',
        values: ['profile_name', state.profile.name || 'Pengguna'],
      },
      {
        statement:
          'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);',
        values: ['theme', state.theme || 'auto'],
      },
      {
        statement:
          'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);',
        values: ['haptic_enabled', state.hapticEnabled === false ? '0' : '1'],
      },
      {
        statement:
          'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);',
        values: [
          'plan_reminder_enabled',
          state.planReminderEnabled === false ? '0' : '1',
        ],
      },
      {
        statement:
          'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);',
        values: [
          'plan_reminder_time',
          state.planReminderTime && /^\d{2}:\d{2}$/.test(state.planReminderTime)
            ? state.planReminderTime
            : '09:00',
        ],
      },
      {
        statement:
          'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);',
        values: ['is_sample', state.sample ? '1' : '0'],
      },
      {
        statement:
          'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);',
        values: ['initialized', '1'],
      }
    );

    if (state.introMode === 'full' || state.introMode === 'short' || state.introMode === 'off') {
      stmts.push({
        statement: 'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);',
        values: ['intro_mode', state.introMode],
      });
      syncIntroHintCache(state.introMode, true);
    }

    await dbTransaction(stmts);
    emitDataChanged('all');
  },
};

const INTRO_HINT_KEY = 'myney.intro_hint.v1';

export interface IntroLaunchHint {
  mode: IntroMode | null;
  seen: boolean;
}

export function syncIntroHintCache(mode: IntroMode | null, seen: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(INTRO_HINT_KEY, JSON.stringify({ mode, seen }));
  } catch {
    // Abaikan di environment tanpa localStorage
  }
}

export function readIntroHintCache(): IntroLaunchHint {
  try {
    if (typeof localStorage === 'undefined') return { mode: null, seen: false };
    const raw = localStorage.getItem(INTRO_HINT_KEY);
    if (!raw) return { mode: null, seen: false };
    const parsed = JSON.parse(raw) as Partial<IntroLaunchHint>;
    const mode =
      parsed.mode === 'full' || parsed.mode === 'short' || parsed.mode === 'off'
        ? parsed.mode
        : null;
    return { mode, seen: Boolean(parsed.seen) };
  } catch {
    return { mode: null, seen: false };
  }
}
