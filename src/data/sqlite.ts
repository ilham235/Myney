import { Capacitor } from '@capacitor/core';
import { CapacitorSQLite, type capSQLiteSet } from '@capacitor-community/sqlite';
import { migrateEmojiToCategoryIcon } from '../logic/emojiMigration.ts';
import type { IconType } from '../types/models.ts';

export const DB_NAME = 'myney_db';
export const CURRENT_SCHEMA_VERSION = 4;

export interface SqlStatement {
  statement: string;
  values?: unknown[];
}

export interface DbDriver {
  exec(sql: string): Promise<void>;
  query<T extends Record<string, unknown>>(
    statement: string,
    values?: unknown[]
  ): Promise<T[]>;
  run(statement: string, values?: unknown[]): Promise<void>;
  transaction(statements: SqlStatement[]): Promise<void>;
}

const V4_SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at INTEGER NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    grp TEXT NOT NULL CHECK(grp IN ('aset', 'liabilitas')),
    icon_type TEXT NOT NULL DEFAULT 'emoji' CHECK(icon_type IN ('iconify', 'image', 'emoji')),
    icon_value TEXT NOT NULL DEFAULT '🏦',
    init_amount INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT 0
  );`,
  `CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('in', 'out')),
    icon_type TEXT NOT NULL DEFAULT 'iconify' CHECK(icon_type IN ('iconify', 'image', 'emoji')),
    icon_value TEXT NOT NULL DEFAULT 'mdi:tag-outline',
    icon_bg TEXT NOT NULL DEFAULT '#3f7a68',
    is_hidden INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT 0
  );`,
  `CREATE TABLE IF NOT EXISTS plans (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL CHECK(type IN ('target', 'perawatan')),
    name TEXT NOT NULL,
    icon_type TEXT NOT NULL DEFAULT 'iconify' CHECK(icon_type IN ('iconify', 'image', 'emoji')),
    icon_value TEXT NOT NULL DEFAULT 'mdi:flag-outline',
    icon_bg TEXT NOT NULL DEFAULT '#3f7a68',
    target_amount INTEGER NOT NULL DEFAULT 0 CHECK(target_amount >= 0),
    auto_target INTEGER NOT NULL DEFAULT 1,
    deadline TEXT NULL,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    category_id TEXT NULL REFERENCES categories(id) ON DELETE SET NULL,
    recur_every INTEGER NULL,
    recur_unit TEXT NULL CHECK(recur_unit IS NULL OR recur_unit IN ('hari', 'minggu', 'bulan', 'tahun')),
    next_due TEXT NULL,
    remind_days_before INTEGER NOT NULL DEFAULT 3,
    note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'aktif' CHECK(status IN ('aktif', 'selesai', 'arsip')),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('in', 'out')),
    amount INTEGER NOT NULL CHECK(amount > 0),
    category_id TEXT NULL REFERENCES categories(id) ON DELETE SET NULL,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    note TEXT NOT NULL DEFAULT '',
    image_path TEXT NOT NULL DEFAULT '',
    plan_id TEXT NULL REFERENCES plans(id) ON DELETE SET NULL,
    plan_item_id TEXT NULL REFERENCES plan_items(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS plan_items (
    id TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    est_price INTEGER NOT NULL DEFAULT 0 CHECK(est_price >= 0),
    qty INTEGER NOT NULL DEFAULT 1 CHECK(qty >= 1),
    sort_order INTEGER NOT NULL DEFAULT 0,
    transaction_id TEXT NULL REFERENCES transactions(id) ON DELETE SET NULL
  );`,
  `CREATE TABLE IF NOT EXISTS plan_deposits (
    id TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('setor', 'tarik')),
    amount INTEGER NOT NULL CHECK(amount > 0),
    note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(date);`,
  `CREATE INDEX IF NOT EXISTS idx_tx_cat ON transactions(category_id);`,
  `CREATE INDEX IF NOT EXISTS idx_tx_acct ON transactions(account_id);`,
  `CREATE INDEX IF NOT EXISTS idx_tx_kind_date ON transactions(kind, date);`,
  `CREATE INDEX IF NOT EXISTS idx_tx_plan ON transactions(plan_id);`,
  `CREATE INDEX IF NOT EXISTS idx_plan_deposits_plan ON plan_deposits(plan_id);`,
  `CREATE INDEX IF NOT EXISTS idx_plan_items_plan ON plan_items(plan_id);`,
  `CREATE INDEX IF NOT EXISTS idx_plans_status_due ON plans(status, next_due);`,
  `CREATE TABLE IF NOT EXISTS transfers (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK(amount > 0),
    from_account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    to_account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    note TEXT NOT NULL DEFAULT '',
    image_path TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    CHECK(from_account_id <> to_account_id)
  );`,
  `CREATE INDEX IF NOT EXISTS idx_tr_date ON transfers(date);`,
  `CREATE INDEX IF NOT EXISTS idx_tr_from ON transfers(from_account_id);`,
  `CREATE INDEX IF NOT EXISTS idx_tr_to ON transfers(to_account_id);`,
  `CREATE TABLE IF NOT EXISTS budgets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_id TEXT NULL UNIQUE REFERENCES categories(id) ON DELETE CASCADE,
    limit_amount INTEGER NOT NULL DEFAULT 0
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_budgets_total_null ON budgets((1)) WHERE category_id IS NULL;`,
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );`,
];

let initialized = false;
let initPromise: Promise<void> | null = null;
let testDriver: DbDriver | null = null;

export function setDbDriverForTesting(driver: DbDriver | null): void {
  testDriver = driver;
  initialized = false;
  initPromise = null;
}

export function isNativeSqlite(): boolean {
  return Capacitor.isNativePlatform();
}

export async function initDatabase(): Promise<void> {
  if (initialized) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    if (testDriver) {
      await testDriver.exec('PRAGMA foreign_keys = ON;');
      await runMigrationsWithDriver(testDriver);
      initialized = true;
      return;
    }

    if (!isNativeSqlite()) {
      initWebTablesV4();
      initialized = true;
      return;
    }

    const openRes = await CapacitorSQLite.isDBOpen({
      database: DB_NAME,
      readonly: false,
    }).catch(() => ({ result: false }));

    if (!openRes.result) {
      try {
        await CapacitorSQLite.createConnection({
          database: DB_NAME,
          version: CURRENT_SCHEMA_VERSION,
          encrypted: false,
          mode: 'no-encryption',
          readonly: false,
        });
      } catch {
        // Koneksi mungkin sudah terdaftar setelah WebView reload
      }

      const openAfter = await CapacitorSQLite.isDBOpen({
        database: DB_NAME,
        readonly: false,
      }).catch(() => ({ result: false }));

      if (!openAfter.result) {
        await CapacitorSQLite.open({
          database: DB_NAME,
          readonly: false,
        });
      }
    }

    await CapacitorSQLite.execute({
      database: DB_NAME,
      statements: 'PRAGMA foreign_keys = ON;',
      transaction: false,
    });

    await runMigrationsWithDriver(nativeDriver);
    initialized = true;
  })();

  try {
    await initPromise;
  } finally {
    if (!initialized) {
      initPromise = null;
    }
  }
}

const nativeDriver: DbDriver = {
  async exec(sql: string) {
    await CapacitorSQLite.execute({
      database: DB_NAME,
      statements: sql,
      transaction: false,
    });
  },
  async query<T extends Record<string, unknown>>(
    statement: string,
    values: unknown[] = []
  ): Promise<T[]> {
    const res = await CapacitorSQLite.query({
      database: DB_NAME,
      statement,
      values,
    });
    return (res.values as T[]) || [];
  },
  async run(statement: string, values: unknown[] = []) {
    await CapacitorSQLite.run({
      database: DB_NAME,
      statement,
      values,
      transaction: true,
    });
  },
  async transaction(statements: SqlStatement[]) {
    if (statements.length === 0) return;
    const set: capSQLiteSet[] = statements.map((s) => ({
      statement: s.statement,
      values: s.values || [],
    }));
    await CapacitorSQLite.executeSet({
      database: DB_NAME,
      set,
      transaction: true,
    });
  },
};

async function runMigrationsWithDriver(driver: DbDriver): Promise<void> {
  await driver.exec(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );`
  );

  const verRows = await driver.query<{ ver: number }>(
    'SELECT COALESCE(MAX(version), 0) AS ver FROM schema_migrations;'
  );
  const currentVersion = Number(verRows[0]?.ver || 0);
  if (currentVersion >= CURRENT_SCHEMA_VERSION) return;

  const now = Date.now();

  if (currentVersion < 2) {
    // Periksa apakah ada tabel skema v1 (upgrade dari versi sebelumnya)
    const legacyTables = await driver.query<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('kategori', 'rekening', 'transaksi', 'anggaran', 'pengaturan');`
    );
    const hasLegacyV1 = legacyTables.length > 0;

    let v1Cats: Array<{ id: string; name: string; icon: string; type: string; sort_order: number }> = [];
    let v1Accts: Array<{
      id: string;
      name: string;
      grp: string;
      icon: string;
      init_amount: number;
      sort_order: number;
    }> = [];
    let v1Tx: Array<{
      id: string;
      date: string;
      type: string;
      cat_id: string;
      amount: number;
      note: string;
      acct_id: string;
      img_path: string;
      ts: number;
    }> = [];
    let v1Budget: Array<{ cat_id: string; limit_amount: number }> = [];
    let v1Settings: Array<{ key: string; value: string }> = [];

    if (hasLegacyV1) {
      const names = new Set(legacyTables.map((t) => t.name));
      if (names.has('kategori')) {
        v1Cats = await driver.query(
          'SELECT id, name, icon, type, sort_order FROM kategori ORDER BY sort_order ASC, rowid ASC;'
        );
      }
      if (names.has('rekening')) {
        v1Accts = await driver.query(
          'SELECT id, name, grp, icon, init_amount, sort_order FROM rekening ORDER BY sort_order ASC, rowid ASC;'
        );
      }
      if (names.has('transaksi')) {
        v1Tx = await driver.query(
          'SELECT id, date, type, cat_id, amount, note, acct_id, img_path, ts FROM transaksi;'
        );
      }
      if (names.has('anggaran')) {
        v1Budget = await driver.query(
          'SELECT cat_id, limit_amount FROM anggaran;'
        );
      }
      if (names.has('pengaturan')) {
        v1Settings = await driver.query(
          'SELECT key, value FROM pengaturan;'
        );
      }
    }

    const stmts: SqlStatement[] = V4_SCHEMA_STATEMENTS.map((statement) => ({
      statement,
      values: [],
    }));

    if (hasLegacyV1) {
      const acctIds = new Set<string>();
      const catIds = new Set<string>();

      for (const a of v1Accts) {
        acctIds.add(a.id);
        stmts.push({
          statement:
            'INSERT OR REPLACE INTO accounts (id, name, grp, icon_type, icon_value, init_amount, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
          values: [
            a.id,
            a.name,
            a.grp === 'liabilitas' ? 'liabilitas' : 'aset',
            'emoji',
            a.icon || '🏦',
            Math.round(Number(a.init_amount) || 0),
            Number(a.sort_order) || 0,
            now,
          ],
        });
      }

      if (v1Tx.length > 0 && acctIds.size === 0) {
        acctIds.add('a-tunai');
        stmts.push({
          statement:
            'INSERT OR REPLACE INTO accounts (id, name, grp, icon_type, icon_value, init_amount, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
          values: ['a-tunai', 'Tunai', 'aset', 'emoji', '💵', 0, 0, now],
        });
      }
      const fallbackAcctId = Array.from(acctIds)[0] || '';

      for (const c of v1Cats) {
        catIds.add(c.id);
        const migrated = migrateEmojiToCategoryIcon(c.icon, c.id);
        stmts.push({
          statement:
            'INSERT OR REPLACE INTO categories (id, name, kind, icon_type, icon_value, icon_bg, is_hidden, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);',
          values: [
            c.id,
            c.name,
            c.type === 'in' ? 'in' : 'out',
            migrated.icon_type,
            migrated.icon_value,
            migrated.icon_bg,
            0,
            Number(c.sort_order) || 0,
            now,
          ],
        });
      }

      for (const t of v1Tx) {
        const amt = Math.round(Number(t.amount) || 0);
        if (amt <= 0 || !fallbackAcctId) continue;
        const acctId = t.acct_id && acctIds.has(t.acct_id) ? t.acct_id : fallbackAcctId;
        const catId = t.cat_id && catIds.has(t.cat_id) ? t.cat_id : null;
        const createdAt = Number(t.ts) || now;
        stmts.push({
          statement:
            'INSERT OR REPLACE INTO transactions (id, date, kind, amount, category_id, account_id, note, image_path, plan_id, plan_item_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?);',
          values: [
            t.id,
            t.date,
            t.type === 'in' ? 'in' : 'out',
            amt,
            catId,
            acctId,
            t.note || '',
            t.img_path || '',
            createdAt,
            createdAt,
          ],
        });
      }

      for (const b of v1Budget) {
        const limit = Math.round(Number(b.limit_amount) || 0);
        if (limit <= 0) continue;
        if (b.cat_id === '__TOTAL__') {
          stmts.push({
            statement:
              'INSERT INTO budgets (category_id, limit_amount) VALUES (NULL, ?);',
            values: [limit],
          });
        } else if (catIds.has(b.cat_id)) {
          stmts.push({
            statement:
              'INSERT OR REPLACE INTO budgets (category_id, limit_amount) VALUES (?, ?);',
            values: [b.cat_id, limit],
          });
        }
      }

      for (const s of v1Settings) {
        stmts.push({
          statement:
            'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);',
          values: [s.key, s.value],
        });
      }

      stmts.push(
        { statement: 'DROP TABLE IF EXISTS transaksi;' },
        { statement: 'DROP TABLE IF EXISTS anggaran;' },
        { statement: 'DROP TABLE IF EXISTS kategori;' },
        { statement: 'DROP TABLE IF EXISTS rekening;' },
        { statement: 'DROP TABLE IF EXISTS pengaturan;' }
      );
    }

    stmts.push(
      {
        statement: 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?);',
        values: ['plan_reminder_enabled', '1'],
      },
      {
        statement: 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?);',
        values: ['plan_reminder_time', '09:00'],
      },
      {
        statement:
          'INSERT OR REPLACE INTO schema_migrations (version, applied_at) VALUES (?, ?);',
        values: [CURRENT_SCHEMA_VERSION, now],
      }
    );

    await driver.transaction(stmts);
    return;
  }

  // Migrasi v2 -> v3
  if (currentVersion < 3) {
    const catCols = await driver.query<{ name: string }>('PRAGMA table_info(categories);');
    const hasHidden = catCols.some((c) => c.name === 'is_hidden');
    const stmts: SqlStatement[] = [];
    if (!hasHidden) {
      stmts.push({
        statement:
          'ALTER TABLE categories ADD COLUMN is_hidden INTEGER NOT NULL DEFAULT 0;',
      });
    }
    stmts.push(
      {
        statement: `CREATE TABLE IF NOT EXISTS transfers (
          id TEXT PRIMARY KEY,
          date TEXT NOT NULL,
          amount INTEGER NOT NULL CHECK(amount > 0),
          from_account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
          to_account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
          note TEXT NOT NULL DEFAULT '',
          image_path TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          CHECK(from_account_id <> to_account_id)
        );`,
      },
      { statement: 'CREATE INDEX IF NOT EXISTS idx_tr_date ON transfers(date);' },
      { statement: 'CREATE INDEX IF NOT EXISTS idx_tr_from ON transfers(from_account_id);' },
      { statement: 'CREATE INDEX IF NOT EXISTS idx_tr_to ON transfers(to_account_id);' },
      {
        statement:
          'INSERT OR REPLACE INTO schema_migrations (version, applied_at) VALUES (?, ?);',
        values: [3, now],
      }
    );
    await driver.transaction(stmts);
  }

  // Migrasi v3 -> v4 (Fitur Rencana)
  if (currentVersion < 4) {
    const txCols = await driver.query<{ name: string }>('PRAGMA table_info(transactions);');
    const hasPlanId = txCols.some((c) => c.name === 'plan_id');
    const hasPlanItemId = txCols.some((c) => c.name === 'plan_item_id');

    const stmts: SqlStatement[] = [
      {
        statement: `CREATE TABLE IF NOT EXISTS plans (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL CHECK(type IN ('target', 'perawatan')),
          name TEXT NOT NULL,
          icon_type TEXT NOT NULL DEFAULT 'iconify' CHECK(icon_type IN ('iconify', 'image', 'emoji')),
          icon_value TEXT NOT NULL DEFAULT 'mdi:flag-outline',
          icon_bg TEXT NOT NULL DEFAULT '#3f7a68',
          target_amount INTEGER NOT NULL DEFAULT 0 CHECK(target_amount >= 0),
          auto_target INTEGER NOT NULL DEFAULT 1,
          deadline TEXT NULL,
          account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
          category_id TEXT NULL REFERENCES categories(id) ON DELETE SET NULL,
          recur_every INTEGER NULL,
          recur_unit TEXT NULL CHECK(recur_unit IS NULL OR recur_unit IN ('hari', 'minggu', 'bulan', 'tahun')),
          next_due TEXT NULL,
          remind_days_before INTEGER NOT NULL DEFAULT 3,
          note TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'aktif' CHECK(status IN ('aktif', 'selesai', 'arsip')),
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );`,
      },
      {
        statement: `CREATE TABLE IF NOT EXISTS plan_items (
          id TEXT PRIMARY KEY,
          plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          est_price INTEGER NOT NULL DEFAULT 0 CHECK(est_price >= 0),
          qty INTEGER NOT NULL DEFAULT 1 CHECK(qty >= 1),
          sort_order INTEGER NOT NULL DEFAULT 0,
          transaction_id TEXT NULL REFERENCES transactions(id) ON DELETE SET NULL
        );`,
      },
      {
        statement: `CREATE TABLE IF NOT EXISTS plan_deposits (
          id TEXT PRIMARY KEY,
          plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
          date TEXT NOT NULL,
          kind TEXT NOT NULL CHECK(kind IN ('setor', 'tarik')),
          amount INTEGER NOT NULL CHECK(amount > 0),
          note TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL
        );`,
      },
    ];

    if (!hasPlanId) {
      stmts.push({
        statement:
          'ALTER TABLE transactions ADD COLUMN plan_id TEXT NULL REFERENCES plans(id) ON DELETE SET NULL;',
      });
    }
    if (!hasPlanItemId) {
      stmts.push({
        statement:
          'ALTER TABLE transactions ADD COLUMN plan_item_id TEXT NULL REFERENCES plan_items(id) ON DELETE SET NULL;',
      });
    }

    stmts.push(
      { statement: 'CREATE INDEX IF NOT EXISTS idx_tx_plan ON transactions(plan_id);' },
      { statement: 'CREATE INDEX IF NOT EXISTS idx_plan_deposits_plan ON plan_deposits(plan_id);' },
      { statement: 'CREATE INDEX IF NOT EXISTS idx_plan_items_plan ON plan_items(plan_id);' },
      { statement: 'CREATE INDEX IF NOT EXISTS idx_plans_status_due ON plans(status, next_due);' },
      {
        statement: 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?);',
        values: ['plan_reminder_enabled', '1'],
      },
      {
        statement: 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?);',
        values: ['plan_reminder_time', '09:00'],
      },
      {
        statement:
          'INSERT OR REPLACE INTO schema_migrations (version, applied_at) VALUES (?, ?);',
        values: [CURRENT_SCHEMA_VERSION, now],
      }
    );

    await driver.transaction(stmts);
  }
}

export async function dbQuery<T extends Record<string, unknown>>(
  statement: string,
  values: unknown[] = []
): Promise<T[]> {
  await initDatabase();
  if (testDriver) {
    return testDriver.query<T>(statement, values);
  }
  if (!isNativeSqlite()) {
    return webQuery<T>(statement, values);
  }
  return nativeDriver.query<T>(statement, values);
}

export async function dbRun(
  statement: string,
  values: unknown[] = []
): Promise<void> {
  await initDatabase();
  if (testDriver) {
    await testDriver.run(statement, values);
    return;
  }
  if (!isNativeSqlite()) {
    webExecSet([{ statement, values }]);
    return;
  }
  await nativeDriver.run(statement, values);
}

export async function dbTransaction(statements: SqlStatement[]): Promise<void> {
  await initDatabase();
  if (statements.length === 0) return;
  if (testDriver) {
    await testDriver.transaction(statements);
    return;
  }
  if (!isNativeSqlite()) {
    webExecSet(statements);
    return;
  }
  await nativeDriver.transaction(statements);
}

// --- Web preview fallback interpreter (hanya untuk pratinjau desktop browser, bukan Android / bukan Vitest) ---
const WEB_STORE_KEY_V4 = 'myney.web.sqlite.v4';
const WEB_STORE_KEY_V3 = 'myney.web.sqlite.v3';
const WEB_STORE_KEY_V2 = 'myney.web.sqlite.v2';
const WEB_STORE_KEY_V1 = 'myney.web.sqlite.fallback.v1';

interface WebAccountRow {
  id: string;
  name: string;
  grp: 'aset' | 'liabilitas';
  icon_type: IconType;
  icon_value: string;
  init_amount: number;
  sort_order: number;
  created_at: number;
}

interface WebCategoryRow {
  id: string;
  name: string;
  kind: 'in' | 'out';
  icon_type: IconType;
  icon_value: string;
  icon_bg: string;
  is_hidden: number;
  sort_order: number;
  created_at: number;
}

interface WebTxRow {
  id: string;
  date: string;
  kind: 'in' | 'out';
  amount: number;
  category_id: string | null;
  account_id: string;
  note: string;
  image_path: string;
  plan_id?: string | null;
  plan_item_id?: string | null;
  created_at: number;
  updated_at: number;
}

interface WebTransferRow {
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

interface WebBudgetRow {
  id: number;
  category_id: string | null;
  limit_amount: number;
}

interface WebPlanRow {
  id: string;
  type: 'target' | 'perawatan';
  name: string;
  icon_type: IconType;
  icon_value: string;
  icon_bg: string;
  target_amount: number;
  auto_target: number;
  deadline: string | null;
  account_id: string;
  category_id: string | null;
  recur_every: number | null;
  recur_unit: 'hari' | 'minggu' | 'bulan' | 'tahun' | null;
  next_due: string | null;
  remind_days_before: number;
  note: string;
  status: 'aktif' | 'selesai' | 'arsip';
  created_at: number;
  updated_at: number;
}

interface WebPlanItemRow {
  id: string;
  plan_id: string;
  name: string;
  est_price: number;
  qty: number;
  sort_order: number;
  transaction_id: string | null;
}

interface WebPlanDepositRow {
  id: string;
  plan_id: string;
  date: string;
  kind: 'setor' | 'tarik';
  amount: number;
  note: string;
  created_at: number;
}

interface WebTablesV4 {
  schema_migrations: Array<{ version: number; applied_at: number }>;
  accounts: WebAccountRow[];
  categories: WebCategoryRow[];
  transactions: WebTxRow[];
  transfers: WebTransferRow[];
  budgets: WebBudgetRow[];
  plans: WebPlanRow[];
  plan_items: WebPlanItemRow[];
  plan_deposits: WebPlanDepositRow[];
  settings: Array<{ key: string; value: string }>;
  nextBudgetId: number;
}

function emptyWebTablesV4(): WebTablesV4 {
  return {
    schema_migrations: [{ version: CURRENT_SCHEMA_VERSION, applied_at: Date.now() }],
    accounts: [],
    categories: [],
    transactions: [],
    transfers: [],
    budgets: [],
    plans: [],
    plan_items: [],
    plan_deposits: [],
    settings: [],
    nextBudgetId: 1,
  };
}

function initWebTablesV4(): void {
  try {
    if (localStorage.getItem(WEB_STORE_KEY_V4)) return;

    const rawV3 = localStorage.getItem(WEB_STORE_KEY_V3);
    if (rawV3) {
      const v3 = JSON.parse(rawV3) as Partial<WebTablesV4>;
      const tbl = emptyWebTablesV4();
      tbl.accounts = Array.isArray(v3.accounts) ? v3.accounts : [];
      tbl.categories = Array.isArray(v3.categories) ? v3.categories : [];
      tbl.transactions = Array.isArray(v3.transactions)
        ? v3.transactions.map((t) => ({ ...t, plan_id: t.plan_id ?? null, plan_item_id: t.plan_item_id ?? null }))
        : [];
      tbl.transfers = Array.isArray(v3.transfers) ? v3.transfers : [];
      tbl.budgets = Array.isArray(v3.budgets) ? v3.budgets : [];
      tbl.settings = Array.isArray(v3.settings) ? v3.settings : [];
      tbl.nextBudgetId = Number(v3.nextBudgetId || 1);
      saveWebTables(tbl);
      localStorage.removeItem(WEB_STORE_KEY_V3);
      return;
    }

    const rawV2 = localStorage.getItem(WEB_STORE_KEY_V2);
    if (rawV2) {
      const v2 = JSON.parse(rawV2) as Partial<WebTablesV4>;
      const tbl = emptyWebTablesV4();
      tbl.accounts = Array.isArray(v2.accounts) ? v2.accounts : [];
      tbl.categories = Array.isArray(v2.categories)
        ? v2.categories.map((c) => ({ ...c, is_hidden: Number(c.is_hidden || 0) }))
        : [];
      tbl.transactions = Array.isArray(v2.transactions) ? v2.transactions : [];
      tbl.transfers = Array.isArray(v2.transfers) ? v2.transfers : [];
      tbl.budgets = Array.isArray(v2.budgets) ? v2.budgets : [];
      tbl.settings = Array.isArray(v2.settings) ? v2.settings : [];
      tbl.nextBudgetId = Number(v2.nextBudgetId || 1);
      saveWebTables(tbl);
      localStorage.removeItem(WEB_STORE_KEY_V2);
      return;
    }

    const rawV1 = localStorage.getItem(WEB_STORE_KEY_V1);
    const tbl = emptyWebTablesV4();
    if (rawV1) {
      const v1 = JSON.parse(rawV1) as Record<string, unknown>;
      const now = Date.now();
      const accts = Array.isArray(v1.rekening) ? v1.rekening : [];
      const cats = Array.isArray(v1.kategori) ? v1.kategori : [];
      const txs = Array.isArray(v1.transaksi) ? v1.transaksi : [];
      const bgs = Array.isArray(v1.anggaran) ? v1.anggaran : [];
      const sets = Array.isArray(v1.pengaturan) ? v1.pengaturan : [];

      for (const a of accts as Array<Record<string, unknown>>) {
        tbl.accounts.push({
          id: String(a.id),
          name: String(a.name),
          grp: a.grp === 'liabilitas' ? 'liabilitas' : 'aset',
          icon_type: 'emoji',
          icon_value: String(a.icon || '🏦'),
          init_amount: Number(a.init_amount) || 0,
          sort_order: Number(a.sort_order) || 0,
          created_at: now,
        });
      }
      for (const c of cats as Array<Record<string, unknown>>) {
        const mig = migrateEmojiToCategoryIcon(String(c.icon || ''), String(c.id));
        tbl.categories.push({
          id: String(c.id),
          name: String(c.name),
          kind: c.type === 'in' ? 'in' : 'out',
          icon_type: mig.icon_type,
          icon_value: mig.icon_value,
          icon_bg: mig.icon_bg,
          is_hidden: 0,
          sort_order: Number(c.sort_order) || 0,
          created_at: now,
        });
      }
      const acctIds = new Set(tbl.accounts.map((a) => a.id));
      const catIds = new Set(tbl.categories.map((c) => c.id));
      const fbAcct = tbl.accounts[0]?.id || '';
      for (const tx of txs as Array<Record<string, unknown>>) {
        const acctId = acctIds.has(String(tx.acct_id)) ? String(tx.acct_id) : fbAcct;
        if (!acctId) continue;
        tbl.transactions.push({
          id: String(tx.id),
          date: String(tx.date),
          kind: tx.type === 'in' ? 'in' : 'out',
          amount: Math.max(1, Number(tx.amount) || 0),
          category_id: catIds.has(String(tx.cat_id)) ? String(tx.cat_id) : null,
          account_id: acctId,
          note: String(tx.note || ''),
          image_path: String(tx.img_path || ''),
          plan_id: null,
          plan_item_id: null,
          created_at: Number(tx.ts) || now,
          updated_at: Number(tx.ts) || now,
        });
      }
      for (const b of bgs as Array<Record<string, unknown>>) {
        const lim = Number(b.limit_amount) || 0;
        if (lim <= 0) continue;
        const cid = b.cat_id === '__TOTAL__' ? null : String(b.cat_id);
        if (cid === null || catIds.has(cid)) {
          tbl.budgets.push({ id: tbl.nextBudgetId++, category_id: cid, limit_amount: lim });
        }
      }
      for (const s of sets as Array<Record<string, unknown>>) {
        tbl.settings.push({ key: String(s.key), value: String(s.value) });
      }
      localStorage.removeItem(WEB_STORE_KEY_V1);
    }
    saveWebTables(tbl);
  } catch {
    // ignore
  }
}

function loadWebTables(): WebTablesV4 {
  try {
    const raw = localStorage.getItem(WEB_STORE_KEY_V4);
    if (raw) {
      return Object.assign(emptyWebTablesV4(), JSON.parse(raw));
    }
  } catch {
    // ignore
  }
  return emptyWebTablesV4();
}

function saveWebTables(t: WebTablesV4): void {
  try {
    localStorage.setItem(WEB_STORE_KEY_V4, JSON.stringify(t));
  } catch {
    // ignore
  }
}

function webQuery<T>(statement: string, values: unknown[]): T[] {
  const t = loadWebTables();
  const sql = statement.replace(/\s+/g, ' ').trim().toLowerCase();

  if (sql.includes('from plans p left join plan_deposits')) {
    const map = new Map<string, number>();
    for (const p of t.plans) {
      if (p.status !== 'aktif') continue;
      let sum = map.get(p.account_id) || 0;
      for (const d of t.plan_deposits) {
        if (d.plan_id !== p.id) continue;
        sum += d.kind === 'setor' ? d.amount : -d.amount;
      }
      map.set(p.account_id, sum);
    }
    return Array.from(map.entries()).map(([account_id, allocated]) => ({
      account_id,
      allocated,
    })) as unknown as T[];
  }

  if (sql.includes('from plans') && !sql.includes('join')) {
    if (sql.includes('where id = ?')) {
      return t.plans.filter((p) => p.id === values[0]) as unknown as T[];
    }
    return [...t.plans].sort((a, b) => b.updated_at - a.updated_at) as unknown as T[];
  }

  if (sql.includes('from plan_items')) {
    let rows = [...t.plan_items];
    if (sql.includes('where plan_id = ?')) {
      rows = rows.filter((x) => x.plan_id === values[0]);
    } else if (sql.includes('where id = ?')) {
      rows = rows.filter((x) => x.id === values[0]);
    }
    return rows.sort((a, b) => a.sort_order - b.sort_order) as unknown as T[];
  }

  if (sql.includes('from plan_deposits')) {
    let rows = [...t.plan_deposits];
    if (sql.includes('where plan_id = ?')) {
      rows = rows.filter((x) => x.plan_id === values[0]);
    } else if (sql.includes('where id = ?')) {
      rows = rows.filter((x) => x.id === values[0]);
    }
    return rows.sort((a, b) =>
      b.date !== a.date ? b.date.localeCompare(a.date) : b.created_at - a.created_at
    ) as unknown as T[];
  }

  if (sql.includes('from categories') && !sql.includes('join')) {
    if (sql.includes('where id = ?')) {
      return t.categories.filter((c) => c.id === values[0]) as unknown as T[];
    }
    return [...t.categories].sort((a, b) => a.sort_order - b.sort_order) as unknown as T[];
  }

  if (sql.includes('from accounts a left join')) {
    return [...t.accounts]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((a) => {
        let txCount = 0;
        let delta = 0;
        for (const tx of t.transactions) {
          if (tx.account_id !== a.id) continue;
          txCount++;
          const sign = tx.kind === 'in' ? 1 : -1;
          delta += a.grp === 'aset' ? sign * tx.amount : -sign * tx.amount;
        }
        for (const tr of t.transfers) {
          if (tr.from_account_id === a.id) {
            txCount++;
            delta += a.grp === 'aset' ? -tr.amount : tr.amount;
          }
          if (tr.to_account_id === a.id) {
            txCount++;
            delta += a.grp === 'aset' ? tr.amount : -tr.amount;
          }
        }
        return {
          ...a,
          tx_count: txCount,
          balance: a.init_amount + delta,
        };
      }) as unknown as T[];
  }

  if (sql.includes('from accounts')) {
    if (sql.includes('where id = ?')) {
      return t.accounts.filter((a) => a.id === values[0]) as unknown as T[];
    }
    return [...t.accounts].sort((a, b) => a.sort_order - b.sort_order) as unknown as T[];
  }

  if (
    sql.includes('from transactions where account_id = ?') &&
    sql.includes('transfers where from_account_id = ?')
  ) {
    const aid = String(values[0]);
    const txCnt = t.transactions.filter((tx) => tx.account_id === aid).length;
    const trCnt = t.transfers.filter(
      (tr) => tr.from_account_id === aid || tr.to_account_id === aid
    ).length;
    const plCnt = sql.includes('plans where account_id = ?')
      ? t.plans.filter((p) => p.account_id === aid).length
      : 0;
    return [{ cnt: txCnt + trCnt + plCnt }] as unknown as T[];
  }

  if (sql.includes('select count(*) as cnt from plans where account_id = ?')) {
    const cnt = t.plans.filter((p) => p.account_id === values[0]).length;
    return [{ cnt }] as unknown as T[];
  }

  if (sql.includes('select count(*) as cnt from transactions where account_id = ?')) {
    const cnt = t.transactions.filter((tx) => tx.account_id === values[0]).length;
    return [{ cnt }] as unknown as T[];
  }

  if (sql.includes('from transfers tr')) {
    const acctMap = new Map(t.accounts.map((a) => [a.id, a]));
    let rows = t.transfers.map((tr) => ({
      ...tr,
      from_account_name: acctMap.get(tr.from_account_id)?.name ?? null,
      to_account_name: acctMap.get(tr.to_account_id)?.name ?? null,
    }));

    if (sql.includes('where tr.id = ?')) {
      return rows.filter((r) => r.id === values[0]) as unknown as T[];
    }

    const start = String(values[0] || '');
    const end = String(values[1] || '');
    rows = rows.filter((r) => r.date >= start && r.date <= end);

    if (sql.includes('like ?')) {
      const qRaw = String(values[2] || '').replace(/^%|%$/g, '').toLowerCase();
      if (qRaw) {
        rows = rows.filter(
          (r) =>
            'transfer'.includes(qRaw) ||
            (r.note || '').toLowerCase().includes(qRaw) ||
            (r.from_account_name || '').toLowerCase().includes(qRaw) ||
            (r.to_account_name || '').toLowerCase().includes(qRaw) ||
            String(r.amount).includes(qRaw)
        );
      }
    }

    rows.sort((a, b) =>
      b.date !== a.date ? b.date.localeCompare(a.date) : b.created_at - a.created_at
    );
    return rows as unknown as T[];
  }

  if (sql.includes('from transfers')) {
    if (sql.includes('where id = ?')) {
      return t.transfers.filter((x) => x.id === values[0]) as unknown as T[];
    }
    return [...t.transfers].sort((a, b) =>
      b.date !== a.date ? b.date.localeCompare(a.date) : b.created_at - a.created_at
    ) as unknown as T[];
  }

  if (sql.includes('from transactions t left join categories c')) {
    const catMap = new Map(t.categories.map((c) => [c.id, c]));
    const acctMap = new Map(t.accounts.map((a) => [a.id, a]));
    const planMap = new Map(t.plans.map((p) => [p.id, p]));
    let rows = t.transactions.map((tx) => {
      const c = tx.category_id ? catMap.get(tx.category_id) : undefined;
      const a = acctMap.get(tx.account_id);
      const p = tx.plan_id ? planMap.get(tx.plan_id) : undefined;
      return {
        ...tx,
        plan_id: tx.plan_id ?? null,
        plan_item_id: tx.plan_item_id ?? null,
        category_name: c?.name ?? null,
        category_icon_type: c?.icon_type ?? null,
        category_icon_value: c?.icon_value ?? null,
        category_icon_bg: c?.icon_bg ?? null,
        account_name: a?.name ?? null,
        plan_name: p?.name ?? null,
        plan_type: p?.type ?? null,
      };
    });

    if (sql.includes('where t.id = ?')) {
      return rows.filter((r) => r.id === values[0]) as unknown as T[];
    }

    if (sql.includes('where t.plan_id = ?')) {
      rows = rows.filter((r) => r.plan_id === values[0]);
      rows.sort((a, b) =>
        b.date !== a.date ? b.date.localeCompare(a.date) : b.created_at - a.created_at
      );
      return rows as unknown as T[];
    }

    const start = String(values[0] || '');
    const end = String(values[1] || '');
    rows = rows.filter((r) => r.date >= start && r.date <= end);

    if (sql.includes('and t.kind = ?')) {
      const kind = String(values[2]);
      rows = rows.filter((r) => r.kind === kind);
    }

    if (sql.includes('like ?')) {
      const qRaw = String(values[2] || '').replace(/^%|%$/g, '').toLowerCase();
      if (qRaw) {
        rows = rows.filter(
          (r) =>
            (r.note || '').toLowerCase().includes(qRaw) ||
            (r.category_name || 'Tanpa kategori').toLowerCase().includes(qRaw) ||
            (r.account_name || '').toLowerCase().includes(qRaw) ||
            String(r.amount).includes(qRaw)
        );
      }
    }

    rows.sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return b.created_at - a.created_at;
    });
    return rows as unknown as T[];
  }

  if (sql.includes('select kind, coalesce(sum(amount), 0) as total from transactions')) {
    const start = String(values[0] || '');
    const end = String(values[1] || '');
    let outTot = 0;
    let inTot = 0;
    const catMap = new Map(t.categories.map((c) => [c.id, c]));
    const qRaw = sql.includes('like ?')
      ? String(values[2] || '').replace(/^%|%$/g, '').toLowerCase()
      : '';

    for (const tx of t.transactions) {
      if (tx.date < start || tx.date > end) continue;
      if (qRaw) {
        const cname = (tx.category_id ? catMap.get(tx.category_id)?.name : null) || 'Tanpa kategori';
        if (
          !(tx.note || '').toLowerCase().includes(qRaw) &&
          !cname.toLowerCase().includes(qRaw) &&
          !String(tx.amount).includes(qRaw)
        ) {
          continue;
        }
      }
      if (tx.kind === 'out') outTot += tx.amount;
      else inTot += tx.amount;
    }
    return [
      { kind: 'out', total: outTot },
      { kind: 'in', total: inTot },
    ] as unknown as T[];
  }

  if (sql.includes('from transactions')) {
    return [...t.transactions].sort((a, b) =>
      b.date !== a.date ? b.date.localeCompare(a.date) : b.created_at - a.created_at
    ) as unknown as T[];
  }

  if (sql.includes('from budgets')) {
    return [...t.budgets] as unknown as T[];
  }

  if (sql.includes('from settings')) {
    return [...t.settings] as unknown as T[];
  }

  return [];
}

function webExecSet(statements: SqlStatement[]): void {
  const t = loadWebTables();
  for (const { statement, values = [] } of statements) {
    const sql = statement.replace(/\s+/g, ' ').trim().toLowerCase();

    if (sql.startsWith('delete from transactions where id = ?')) {
      const tid = String(values[0]);
      t.transactions = t.transactions.filter((x) => x.id !== tid);
      t.plan_items = t.plan_items.map((pi) =>
        pi.transaction_id === tid ? { ...pi, transaction_id: null } : pi
      );
    } else if (sql.startsWith('delete from transactions')) {
      t.transactions = [];
      t.plan_items = t.plan_items.map((pi) => ({ ...pi, transaction_id: null }));
    } else if (sql.startsWith('update transactions set plan_item_id = null')) {
      t.transactions = t.transactions.map((x) => ({ ...x, plan_item_id: null }));
    } else if (sql.startsWith('update transactions set plan_item_id = ? where id = ?')) {
      const [itemId, txId] = values as [string | null, string];
      t.transactions = t.transactions.map((x) =>
        x.id === txId ? { ...x, plan_item_id: itemId } : x
      );
    } else if (sql.startsWith('update transactions set account_id = ?')) {
      const toId = String(values[0]);
      const fromId = String(values[values.length - 1]);
      t.transactions = t.transactions.map((x) =>
        x.account_id === fromId ? { ...x, account_id: toId } : x
      );
    } else if (sql.startsWith('insert or replace into transactions')) {
      const [
        id,
        date,
        kind,
        amount,
        category_id,
        account_id,
        note,
        image_path,
        plan_id,
        plan_item_id,
        created_at,
        updated_at,
      ] = values as [
        string,
        string,
        'in' | 'out',
        number,
        string | null,
        string,
        string,
        string,
        string | null,
        string | null,
        number,
        number,
      ];
      t.transactions = t.transactions.filter((x) => x.id !== id);
      t.transactions.push({
        id,
        date,
        kind,
        amount,
        category_id,
        account_id,
        note,
        image_path,
        plan_id: plan_id ?? null,
        plan_item_id: plan_item_id ?? null,
        created_at,
        updated_at,
      });
    } else if (sql.startsWith('delete from plan_deposits where id = ?')) {
      t.plan_deposits = t.plan_deposits.filter((d) => d.id !== values[0]);
    } else if (sql.startsWith('delete from plan_deposits where plan_id = ?')) {
      t.plan_deposits = t.plan_deposits.filter((d) => d.plan_id !== values[0]);
    } else if (sql.startsWith('delete from plan_deposits')) {
      t.plan_deposits = [];
    } else if (sql.startsWith('insert or replace into plan_deposits')) {
      const [id, plan_id, date, kind, amount, note, created_at] = values as [
        string,
        string,
        string,
        'setor' | 'tarik',
        number,
        string,
        number,
      ];
      t.plan_deposits = t.plan_deposits.filter((d) => d.id !== id);
      t.plan_deposits.push({ id, plan_id, date, kind, amount, note, created_at });
    } else if (sql.startsWith('delete from plan_items where id = ?')) {
      const iid = String(values[0]);
      t.plan_items = t.plan_items.filter((i) => i.id !== iid);
      t.transactions = t.transactions.map((x) =>
        x.plan_item_id === iid ? { ...x, plan_item_id: null } : x
      );
    } else if (sql.startsWith('delete from plan_items where plan_id = ?')) {
      const pid = String(values[0]);
      const removedIds = new Set(t.plan_items.filter((i) => i.plan_id === pid).map((i) => i.id));
      t.plan_items = t.plan_items.filter((i) => i.plan_id !== pid);
      t.transactions = t.transactions.map((x) =>
        x.plan_item_id && removedIds.has(x.plan_item_id) ? { ...x, plan_item_id: null } : x
      );
    } else if (sql.startsWith('delete from plan_items')) {
      t.plan_items = [];
      t.transactions = t.transactions.map((x) => ({ ...x, plan_item_id: null }));
    } else if (sql.startsWith('update plan_items set transaction_id = ? where id = ?')) {
      const [txId, itemId] = values as [string | null, string];
      t.plan_items = t.plan_items.map((i) =>
        i.id === itemId ? { ...i, transaction_id: txId } : i
      );
    } else if (sql.startsWith('insert or replace into plan_items')) {
      const [id, plan_id, name, est_price, qty, sort_order, transaction_id] = values as [
        string,
        string,
        string,
        number,
        number,
        number,
        string | null,
      ];
      t.plan_items = t.plan_items.filter((i) => i.id !== id);
      t.plan_items.push({ id, plan_id, name, est_price, qty, sort_order, transaction_id });
    } else if (sql.startsWith('delete from plans where id = ?')) {
      const pid = String(values[0]);
      t.plans = t.plans.filter((p) => p.id !== pid);
      t.plan_items = t.plan_items.filter((i) => i.plan_id !== pid);
      t.plan_deposits = t.plan_deposits.filter((d) => d.plan_id !== pid);
      t.transactions = t.transactions.map((tx) =>
        tx.plan_id === pid ? { ...tx, plan_id: null, plan_item_id: null } : tx
      );
    } else if (sql.startsWith('delete from plans')) {
      t.plans = [];
      t.plan_items = [];
      t.plan_deposits = [];
      t.transactions = t.transactions.map((tx) => ({ ...tx, plan_id: null, plan_item_id: null }));
    } else if (sql.startsWith('update plans set account_id = ?')) {
      const [toId, ts, fromId] = values as [string, number, string];
      t.plans = t.plans.map((p) =>
        p.account_id === fromId ? { ...p, account_id: toId, updated_at: ts } : p
      );
    } else if (sql.startsWith('update plans set status = ?')) {
      const [status, ts, id] = values as ['aktif' | 'selesai' | 'arsip', number, string];
      t.plans = t.plans.map((p) => (p.id === id ? { ...p, status, updated_at: ts } : p));
    } else if (sql.startsWith('update plans set next_due = ?')) {
      const [nextDue, ts, id] = values as [string, number, string];
      t.plans = t.plans.map((p) => (p.id === id ? { ...p, next_due: nextDue, updated_at: ts } : p));
    } else if (sql.startsWith('insert or replace into plans')) {
      const [
        id,
        type,
        name,
        icon_type,
        icon_value,
        icon_bg,
        target_amount,
        auto_target,
        deadline,
        account_id,
        category_id,
        recur_every,
        recur_unit,
        next_due,
        remind_days_before,
        note,
        status,
        created_at,
        updated_at,
      ] = values as [
        string,
        'target' | 'perawatan',
        string,
        IconType,
        string,
        string,
        number,
        number,
        string | null,
        string,
        string | null,
        number | null,
        'hari' | 'minggu' | 'bulan' | 'tahun' | null,
        string | null,
        number,
        string,
        'aktif' | 'selesai' | 'arsip',
        number,
        number,
      ];
      t.plans = t.plans.filter((p) => p.id !== id);
      t.plans.push({
        id,
        type,
        name,
        icon_type,
        icon_value,
        icon_bg,
        target_amount,
        auto_target,
        deadline,
        account_id,
        category_id,
        recur_every,
        recur_unit,
        next_due,
        remind_days_before,
        note,
        status,
        created_at,
        updated_at,
      });
    } else if (sql.startsWith('delete from transfers where id = ?')) {
      t.transfers = t.transfers.filter((x) => x.id !== values[0]);
    } else if (
      sql.startsWith(
        'delete from transfers where (from_account_id = ? and to_account_id = ?)'
      )
    ) {
      const [a, b] = values as [string, string];
      t.transfers = t.transfers.filter(
        (tr) =>
          !(
            (tr.from_account_id === a && tr.to_account_id === b) ||
            (tr.from_account_id === b && tr.to_account_id === a)
          )
      );
    } else if (sql.startsWith('delete from transfers')) {
      t.transfers = [];
    } else if (sql.startsWith('update transfers set from_account_id = ?')) {
      const [toId, ts, fromId] = values as [string, number, string];
      t.transfers = t.transfers.map((tr) =>
        tr.from_account_id === fromId ? { ...tr, from_account_id: toId, updated_at: ts } : tr
      );
    } else if (sql.startsWith('update transfers set to_account_id = ?')) {
      const [toId, ts, fromId] = values as [string, number, string];
      t.transfers = t.transfers.map((tr) =>
        tr.to_account_id === fromId ? { ...tr, to_account_id: toId, updated_at: ts } : tr
      );
    } else if (sql.startsWith('insert or replace into transfers')) {
      const [id, date, amount, from_account_id, to_account_id, note, image_path, created_at, updated_at] =
        values as [string, string, number, string, string, string, string, number, number];
      if (from_account_id === to_account_id || amount <= 0) {
        throw new Error('CHECK constraint failed on transfers');
      }
      t.transfers = t.transfers.filter((x) => x.id !== id);
      t.transfers.push({
        id,
        date,
        amount,
        from_account_id,
        to_account_id,
        note,
        image_path,
        created_at,
        updated_at,
      });
    } else if (sql.startsWith('delete from categories where id = ?')) {
      const cid = String(values[0]);
      t.categories = t.categories.filter((x) => x.id !== cid);
      t.transactions = t.transactions.map((tx) =>
        tx.category_id === cid ? { ...tx, category_id: null } : tx
      );
      t.plans = t.plans.map((p) => (p.category_id === cid ? { ...p, category_id: null } : p));
      t.budgets = t.budgets.filter((b) => b.category_id !== cid);
    } else if (sql.startsWith('delete from categories')) {
      t.categories = [];
    } else if (sql.startsWith('update categories set is_hidden = ? where id = ?')) {
      const [hid, id] = values as [number, string];
      t.categories = t.categories.map((c) =>
        c.id === id ? { ...c, is_hidden: Number(hid) ? 1 : 0 } : c
      );
    } else if (sql.startsWith('update categories set sort_order = ? where id = ?')) {
      const [ord, id] = values as [number, string];
      t.categories = t.categories.map((c) =>
        c.id === id ? { ...c, sort_order: Number(ord) } : c
      );
    } else if (sql.startsWith('insert or replace into categories')) {
      const [id, name, kind, icon_type, icon_value, icon_bg, is_hidden, sort_order, created_at] =
        values as [
          string,
          string,
          'in' | 'out',
          IconType,
          string,
          string,
          number,
          number,
          number,
        ];
      t.categories = t.categories.filter((x) => x.id !== id);
      t.categories.push({
        id,
        name,
        kind,
        icon_type,
        icon_value,
        icon_bg,
        is_hidden: Number(is_hidden) ? 1 : 0,
        sort_order,
        created_at,
      });
    } else if (sql.startsWith('delete from accounts where id = ?')) {
      const aid = String(values[0]);
      if (
        t.transactions.some((tx) => tx.account_id === aid) ||
        t.transfers.some((tr) => tr.from_account_id === aid || tr.to_account_id === aid) ||
        t.plans.some((p) => p.account_id === aid)
      ) {
        throw new Error('FOREIGN KEY constraint failed');
      }
      t.accounts = t.accounts.filter((x) => x.id !== aid);
    } else if (sql.startsWith('delete from accounts')) {
      t.accounts = [];
    } else if (sql.startsWith('insert or replace into accounts')) {
      const [id, name, grp, icon_type, icon_value, init_amount, sort_order, created_at] =
        values as [
          string,
          string,
          'aset' | 'liabilitas',
          IconType,
          string,
          number,
          number,
          number,
        ];
      t.accounts = t.accounts.filter((x) => x.id !== id);
      t.accounts.push({
        id,
        name,
        grp,
        icon_type,
        icon_value,
        init_amount,
        sort_order,
        created_at,
      });
    } else if (sql.startsWith('delete from budgets')) {
      t.budgets = [];
    } else if (sql.startsWith('insert into budgets (category_id, limit_amount) values (null, ?)')) {
      t.budgets = t.budgets.filter((b) => b.category_id !== null);
      t.budgets.push({ id: t.nextBudgetId++, category_id: null, limit_amount: Number(values[0]) });
    } else if (sql.startsWith('insert or replace into budgets')) {
      const [cid, lim] = values as [string | null, number];
      t.budgets = t.budgets.filter((b) => b.category_id !== cid);
      t.budgets.push({ id: t.nextBudgetId++, category_id: cid, limit_amount: lim });
    } else if (sql.startsWith('insert or replace into settings')) {
      const [key, value] = values as [string, string];
      t.settings = t.settings.filter((x) => x.key !== key);
      t.settings.push({ key, value });
    }
  }
  saveWebTables(t);
}
