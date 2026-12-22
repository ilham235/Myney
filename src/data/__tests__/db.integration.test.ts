import initSqlJs, { type Database } from 'sql.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseAndValidateBackup, createBackupPayload } from '../../logic/backup.ts';
import { blankState } from '../../logic/defaults.ts';
import { applyValidatedBackup } from '../backupService.ts';
import { AppQueries } from '../queries.ts';
import {
  AccountRepo,
  AppDataRepo,
  BudgetRepo,
  CategoryRepo,
  PlanRepo,
  SettingsRepo,
  TransactionRepo,
  TransferRepo,
} from '../repositories.ts';
import {
  CURRENT_SCHEMA_VERSION,
  initDatabase,
  setDbDriverForTesting,
  type DbDriver,
  type SqlStatement,
} from '../sqlite.ts';

function createSqlJsDriver(db: Database): DbDriver {
  function runQuery<T extends Record<string, unknown>>(
    statement: string,
    values: unknown[] = []
  ): T[] {
    const stmt = db.prepare(statement);
    try {
      stmt.bind(values as initSqlJs.BindParams);
      const rows: T[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as T);
      }
      return rows;
    } finally {
      stmt.free();
    }
  }

  return {
    async exec(sql: string) {
      db.run(sql);
    },
    async query<T extends Record<string, unknown>>(
      statement: string,
      values: unknown[] = []
    ): Promise<T[]> {
      return runQuery<T>(statement, values);
    },
    async run(statement: string, values: unknown[] = []) {
      const stmt = db.prepare(statement);
      try {
        stmt.run(values as initSqlJs.BindParams);
      } finally {
        stmt.free();
      }
    },
    async transaction(statements: SqlStatement[]) {
      db.run('BEGIN TRANSACTION;');
      try {
        for (const s of statements) {
          const stmt = db.prepare(s.statement);
          try {
            stmt.run((s.values || []) as initSqlJs.BindParams);
          } finally {
            stmt.free();
          }
        }
        db.run('COMMIT;');
      } catch (err) {
        db.run('ROLLBACK;');
        throw err;
      }
    },
  };
}

describe('Integrasi konsistensi satu database SQLite (PRAGMA foreign_keys = ON)', () => {
  let db: Database;

  beforeEach(async () => {
    const SQL = await initSqlJs();
    db = new SQL.Database();
    setDbDriverForTesting(createSqlJsDriver(db));

    const initial = blankState();
    initial.accts = [
      { id: 'a-tunai', name: 'Tunai', group: 'aset', icon_type: 'emoji', icon_value: '💵', init: 1000000, sort_order: 0 },
      { id: 'a-bank', name: 'Bank', group: 'aset', icon_type: 'emoji', icon_value: '🏦', init: 5000000, sort_order: 1 },
    ];
    initial.budget = { total: 2000000, by: { makan: 800000 } };
    await AppDataRepo.replaceAll(initial, { clearImages: false });
  });

  it('Skenario 1: Tambah transaksi -> Riwayat, Grafik, Kalender, Analisis, dan Rekening konsisten', async () => {
    await TransactionRepo.upsert({
      id: 'tx-1',
      date: '2026-11-12',
      kind: 'out',
      amount: 45464,
      category_id: 'makan',
      account_id: 'a-tunai',
      note: 'Bakso',
      image_path: '',
      created_at: 1000,
      updated_at: 1000,
    });
    await TransactionRepo.upsert({
      id: 'tx-2',
      date: '2026-11-12',
      kind: 'in',
      amount: 50000,
      category_id: 'gaji',
      account_id: 'a-bank',
      note: 'Bonus',
      image_path: '',
      created_at: 1001,
      updated_at: 1001,
    });

    const novRange = { s: '2026-11-01', e: '2026-11-30', label: 'November 2026' };

    const [riwayatRows, periodTotals, grafikOut, calMonth, budgetStatus, netWorth] =
      await Promise.all([
        AppQueries.getTransactionsInRange(novRange),
        AppQueries.getPeriodTotals(novRange),
        AppQueries.getTotalsByCategory(novRange, 'out'),
        AppQueries.getDailyTotalsForMonth('2026-11'),
        AppQueries.getBudgetUsage(new Date(2026, 10, 1), new Date(2026, 10, 12)),
        AppQueries.getNetWorthFromDb(),
      ]);

    // Riwayat
    expect(riwayatRows).toHaveLength(2);
    expect(periodTotals).toEqual({ outTotal: 45464, inTotal: 50000, saldo: 4536 });

    // Grafik
    expect(grafikOut.total).toBe(45464);
    expect(grafikOut.rows[0].c.id).toBe('makan');

    // Kalender
    expect(calMonth.byDay['2026-11-12']).toEqual({ out: 45464, in: 50000 });

    // Analisis & Anggaran
    expect(budgetStatus.totalSpent).toBe(45464);

    // Rekening: Tunai 1.000.000 - 45.464 = 954.536; Bank 5.000.000 + 50.000 = 5.050.000
    const tunai = netWorth.assetRows.find((r) => r.account.id === 'a-tunai')!;
    const bank = netWorth.assetRows.find((r) => r.account.id === 'a-bank')!;
    expect(tunai.balance).toBe(1000000 - 45464);
    expect(bank.balance).toBe(5000000 + 50000);
    expect(netWorth.netWorth).toBe(6004536);
  });

  it('Skenario 2: Ubah jumlah, tanggal, kategori (termasuk ubah tipe), dan rekening transaksi -> semua halaman ikut berubah', async () => {
    await TransactionRepo.upsert({
      id: 'tx-edit',
      date: '2026-11-10',
      kind: 'out',
      amount: 100000,
      category_id: 'makan',
      account_id: 'a-tunai',
      note: 'Awal',
      image_path: '',
      created_at: 1000,
      updated_at: 1000,
    });

    // Ubah ke tanggal lain, kategori Pemasukan ('gaji'), rekening Bank, jumlah 250.000
    await TransactionRepo.upsert({
      id: 'tx-edit',
      date: '2026-10-15',
      kind: 'out', // Sengaja dikirim 'out'; Repository harus menyelaraskan ke 'in' sesuai kategori 'gaji'
      amount: 250000,
      category_id: 'gaji',
      account_id: 'a-bank',
      note: 'Revisi jadi pemasukan',
      image_path: '',
      created_at: 1000,
      updated_at: 2000,
    });

    const novTotals = await AppQueries.getPeriodTotals({ s: '2026-11-01', e: '2026-11-30' });
    const oktTotals = await AppQueries.getPeriodTotals({ s: '2026-10-01', e: '2026-10-31' });
    expect(novTotals).toEqual({ outTotal: 0, inTotal: 0, saldo: 0 });
    expect(oktTotals).toEqual({ outTotal: 0, inTotal: 250000, saldo: 250000 });

    const netWorth = await AppQueries.getNetWorthFromDb();
    expect(netWorth.assetRows.find((r) => r.account.id === 'a-tunai')!.balance).toBe(1000000);
    expect(netWorth.assetRows.find((r) => r.account.id === 'a-bank')!.balance).toBe(5250000);
  });

  it('Skenario 3: Hapus kategori -> transaksi lama menjadi Tanpa kategori (NULL), total tetap, budget kategori ikut terhapus (CASCADE)', async () => {
    await TransactionRepo.upsert({
      id: 'tx-k',
      date: '2026-11-12',
      kind: 'out',
      amount: 75000,
      category_id: 'makan',
      account_id: 'a-tunai',
      note: 'Mie ayam',
      image_path: '',
      created_at: 1000,
      updated_at: 1000,
    });

    await CategoryRepo.delete('makan');

    const rows = await AppQueries.getTransactionsInRange({ s: '2026-11-01', e: '2026-11-30' });
    expect(rows).toHaveLength(1);
    expect(rows[0].category_id).toBeNull();
    expect(rows[0].category_name).toBeNull();

    const totals = await AppQueries.getPeriodTotals({ s: '2026-11-01', e: '2026-11-30' });
    expect(totals.outTotal).toBe(75000);

    const grafik = await AppQueries.getTotalsByCategory({ s: '2026-11-01', e: '2026-11-30' }, 'out');
    expect(grafik.rows[0].c.name).toBe('Tanpa kategori');

    // Anggaran per kategori 'makan' ikut terhapus via FK ON DELETE CASCADE, anggaran total tetap ada
    const budget = await BudgetRepo.get();
    expect(budget.total).toBe(2000000);
    expect(budget.by.makan).toBeUndefined();
  });

  it('Skenario 4: Hapus rekening yang masih punya transaksi ditolak (RESTRICT), berhasil setelah dipindah transaksi', async () => {
    await TransactionRepo.upsert({
      id: 'tx-r',
      date: '2026-11-12',
      kind: 'out',
      amount: 30000,
      category_id: 'makan',
      account_id: 'a-tunai',
      note: 'Parkir',
      image_path: '',
      created_at: 1000,
      updated_at: 1000,
    });

    await expect(AccountRepo.delete('a-tunai')).rejects.toThrow(/masih dipakai/i);

    // Pastikan constraint SQLite tingkat bawah juga menolak DELETE langsung
    expect(() => db.run("DELETE FROM accounts WHERE id = 'a-tunai';")).toThrow();

    // Pindahkan transaksi ke a-bank dan hapus a-tunai secara atomik
    await AccountRepo.reassignAndDelete('a-tunai', 'a-bank');

    const accts = await AccountRepo.getAll();
    expect(accts.map((a) => a.id)).toEqual(['a-bank']);

    const rows = await AppQueries.getTransactionsInRange({ s: '2026-11-01', e: '2026-11-30' });
    expect(rows[0].account_id).toBe('a-bank');
  });

  it('Skenario 5: Pulihkan cadangan -> seluruh tabel dan hasil query sama persis sebelum cadangan dibuat', async () => {
    await TransactionRepo.upsert({
      id: 'tx-b1',
      date: '2026-11-12',
      kind: 'out',
      amount: 120000,
      category_id: 'belanja',
      account_id: 'a-bank',
      note: 'Belanja mingguan',
      image_path: '',
      created_at: 1000,
      updated_at: 1000,
    });

    const preState = await AppDataRepo.loadState();
    const preNetWorth = await AppQueries.getNetWorthFromDb();
    const preTotals = await AppQueries.getPeriodTotals({ s: '2026-11-01', e: '2026-11-30' });

    const payloadJson = JSON.stringify(createBackupPayload(preState, {}, {}));

    // Hapus data ke kondisi kosong terlebih dahulu
    await AppDataRepo.replaceAll(blankState(), { clearImages: false });
    const wipedTotals = await AppQueries.getPeriodTotals({ s: '2026-11-01', e: '2026-11-30' });
    expect(wipedTotals.outTotal).toBe(0);

    // Validasi & pulihkan
    const validated = parseAndValidateBackup(payloadJson);
    expect(validated.ok).toBe(true);
    if (validated.ok) {
      await applyValidatedBackup(validated.data);
    }

    const postNetWorth = await AppQueries.getNetWorthFromDb();
    const postTotals = await AppQueries.getPeriodTotals({ s: '2026-11-01', e: '2026-11-30' });
    const postBudget = await BudgetRepo.get();

    expect(postNetWorth.netWorth).toBe(preNetWorth.netWorth);
    expect(postTotals).toEqual(preTotals);
    expect(postBudget).toEqual(preState.budget);
  });

  it('Skenario 6: Transfer hanya mengubah saldo rekening & tampil di Riwayat, TIDAK memengaruhi total pemasukan/pengeluaran, Grafik, Kalender, atau Anggaran', async () => {
    await AccountRepo.upsert({
      id: 'l-kk',
      name: 'Kartu Kredit',
      group: 'liabilitas',
      icon_type: 'emoji',
      icon_value: '💳',
      init: 300000,
      sort_order: 2,
    });

    await TransactionRepo.upsert({
      id: 'tx-makan',
      date: '2026-11-12',
      kind: 'out',
      amount: 100000,
      category_id: 'makan',
      account_id: 'a-tunai',
      note: 'Makan siang',
      image_path: '',
      created_at: 1000,
      updated_at: 1000,
    });

    // Transfer antar aset: Bank -> Tunai Rp 500.000
    await TransferRepo.upsert({
      id: 'tr-1',
      date: '2026-11-12',
      amount: 500000,
      from_account_id: 'a-bank',
      to_account_id: 'a-tunai',
      note: 'Tarik tunai ATM',
      image_path: '',
      created_at: 1005,
      updated_at: 1005,
    });

    // Transfer aset -> liabilitas: Bank -> Kartu Kredit Rp 200.000 (bayar tagihan)
    await TransferRepo.upsert({
      id: 'tr-2',
      date: '2026-11-12',
      amount: 200000,
      from_account_id: 'a-bank',
      to_account_id: 'l-kk',
      note: 'Bayar tagihan KK',
      image_path: '',
      created_at: 1006,
      updated_at: 1006,
    });

    const novRange = { s: '2026-11-01', e: '2026-11-30', label: 'November 2026' };
    const [entries, periodTotals, grafikOut, calMonth, budgetStatus, netWorth] = await Promise.all([
      AppQueries.getHistoryEntriesInRange(novRange),
      AppQueries.getPeriodTotals(novRange),
      AppQueries.getTotalsByCategory(novRange, 'out'),
      AppQueries.getDailyTotalsForMonth('2026-11'),
      AppQueries.getBudgetUsage(new Date(2026, 10, 1), new Date(2026, 10, 12)),
      AppQueries.getNetWorthFromDb(),
    ]);

    // Riwayat memuat transaksi + transfer terurut terbaru dulu
    expect(entries).toHaveLength(3);
    expect(entries.filter((e) => e.entryKind === 'transfer')).toHaveLength(2);
    expect(entries[0].entryKind).toBe('transfer');

    // Total pengeluaran/pemasukan, Grafik, Kalender, dan Anggaran HANYA menghitung tx-makan (100.000)
    expect(periodTotals).toEqual({ outTotal: 100000, inTotal: 0, saldo: -100000 });
    expect(grafikOut.total).toBe(100000);
    expect(calMonth.byDay['2026-11-12']).toEqual({ out: 100000, in: 0 });
    expect(budgetStatus.totalSpent).toBe(100000);

    // Saldo rekening berubah sesuai transfer:
    // a-tunai: 1.000.000 - 100.000 + 500.000 = 1.400.000
    // a-bank:  5.000.000 - 500.000 - 200.000 = 4.300.000
    // l-kk:    300.000 - 200.000 = 100.000 (utang berkurang)
    // NetWorth = (1.400.000 + 4.300.000) - 100.000 = 5.600.000
    expect(netWorth.assetRows.find((r) => r.account.id === 'a-tunai')!.balance).toBe(1400000);
    expect(netWorth.assetRows.find((r) => r.account.id === 'a-bank')!.balance).toBe(4300000);
    expect(netWorth.liabilityRows.find((r) => r.account.id === 'l-kk')!.balance).toBe(100000);
    expect(netWorth.netWorth).toBe(5600000);

    // CHECK(from_account_id <> to_account_id) menolak transfer ke rekening yang sama
    await expect(
      TransferRepo.upsert({
        id: 'tr-bad',
        date: '2026-11-12',
        amount: 10000,
        from_account_id: 'a-bank',
        to_account_id: 'a-bank',
        note: '',
        image_path: '',
        created_at: 1007,
        updated_at: 1007,
      })
    ).rejects.toThrow();

    // Hapus rekening yang masih punya transfer ditolak (RESTRICT), dan reassignAndDelete menangani penggabungan rekening
    await expect(AccountRepo.delete('a-tunai')).rejects.toThrow(/masih dipakai/i);
    await AccountRepo.reassignAndDelete('a-tunai', 'a-bank');
    const acctsAfter = await AccountRepo.getAll();
    expect(acctsAfter.map((a) => a.id)).toEqual(['a-bank', 'l-kk']);
    const remainingTransfers = await TransferRepo.getAll();
    // tr-1 (a-bank <-> a-tunai) terhapus saat digabung; tr-2 tetap utuh
    expect(remainingTransfers.map((t) => t.id)).toEqual(['tr-2']);
  });

  it('Skenario 7: Sembunyikan & urutkan kategori serta pulihkan cadangan v3 beserta transfer', async () => {
    const outCats = (await CategoryRepo.getAll()).filter((c) => c.kind === 'out');
    const reversedIds = outCats.map((c) => c.id).reverse();
    await CategoryRepo.reorder(reversedIds);
    await CategoryRepo.setHidden('makan', true);

    await TransferRepo.upsert({
      id: 'tr-bkp',
      date: '2026-11-12',
      amount: 350000,
      from_account_id: 'a-bank',
      to_account_id: 'a-tunai',
      note: 'Cadangan transfer',
      image_path: '',
      created_at: 2000,
      updated_at: 2000,
    });

    const preState = await AppDataRepo.loadState();
    const payloadJson = JSON.stringify(createBackupPayload(preState, {}, {}, {}));

    await AppDataRepo.replaceAll(blankState(), { clearImages: false });
    expect(await TransferRepo.getAll()).toHaveLength(0);

    const validated = parseAndValidateBackup(payloadJson);
    expect(validated.ok).toBe(true);
    if (validated.ok) {
      await applyValidatedBackup(validated.data);
    }

    const restoredCats = (await CategoryRepo.getAll()).filter((c) => c.kind === 'out');
    expect(restoredCats.find((c) => c.id === 'makan')?.hidden).toBe(true);
    expect(restoredCats[0].id).toBe(reversedIds[0]);

    const restoredTransfers = await TransferRepo.getAll();
    expect(restoredTransfers).toHaveLength(1);
    expect(restoredTransfers[0].amount).toBe(350000);
  });

  it('Skenario 8: Pengaturan animasi intro di SQLite (pertama kali penuh -> berikutnya singkat -> pilihan pengguna)', async () => {
    // Simulasikan kondisi awal sebelum pengguna memilih mode eksplisit dan belum pernah melihat intro
    db.run("DELETE FROM settings WHERE key IN ('intro_mode', 'intro_seen');");

    expect(await SettingsRepo.getIntroModeSetting()).toBeNull();
    expect(await SettingsRepo.hasSeenIntro()).toBe(false);
    expect(await SettingsRepo.getEffectiveIntroMode()).toBe('full');

    // Setelah intro pertama selesai diputar
    await SettingsRepo.markIntroSeen();
    expect(await SettingsRepo.hasSeenIntro()).toBe(true);
    expect(await SettingsRepo.getEffectiveIntroMode()).toBe('short');

    // Pengguna memilih mode eksplisit di halaman Saya
    await SettingsRepo.setIntroMode('off');
    expect(await SettingsRepo.getIntroModeSetting()).toBe('off');
    expect(await SettingsRepo.getEffectiveIntroMode()).toBe('off');

    const loadedOff = await AppDataRepo.loadState();
    expect(loadedOff.introMode).toBe('off');

    await SettingsRepo.setIntroMode('full');
    const loadedFull = await AppDataRepo.loadState();
    expect(loadedFull.introMode).toBe('full');
  });

  it('Skenario 9: Rencana Target -> Setor/Tarik hanya memengaruhi alokasi Rekening, tidak mengubah saldo atau Riwayat/Grafik/Kalender/Analisis', async () => {
    await AccountRepo.upsert({
      id: 'l-kk',
      name: 'Kartu Kredit',
      group: 'liabilitas',
      icon_type: 'emoji',
      icon_value: '💳',
      init: 200000,
      sort_order: 2,
    });

    // Rekening liabilitas tidak boleh menjadi sumber rencana
    await expect(
      PlanRepo.upsertPlan({
        id: 'p-bad',
        type: 'target',
        name: 'Tidak boleh',
        icon_type: 'iconify',
        icon_value: 'mdi:flag-outline',
        icon_bg: '#3f7a68',
        target_amount: 500000,
        auto_target: false,
        deadline: null,
        account_id: 'l-kk',
        category_id: null,
        recur_every: null,
        recur_unit: null,
        next_due: null,
        remind_days_before: 3,
        note: '',
        status: 'aktif',
        created_at: 1000,
        updated_at: 1000,
      })
    ).rejects.toThrow(/liabilitas/i);

    await PlanRepo.upsertPlan({
      id: 'p-pc',
      type: 'target',
      name: 'Rakit PC',
      icon_type: 'iconify',
      icon_value: 'mdi:desktop-tower',
      icon_bg: '#3f6fa3',
      target_amount: 4000000,
      auto_target: false,
      deadline: '2026-12-31',
      account_id: 'a-bank',
      category_id: 'belanja',
      recur_every: null,
      recur_unit: null,
      next_due: null,
      remind_days_before: 3,
      note: 'Tabungan PC',
      status: 'aktif',
      created_at: 1000,
      updated_at: 1000,
    });

    await PlanRepo.addDeposit({
      id: 'dep-1',
      plan_id: 'p-pc',
      date: '2026-11-12',
      kind: 'setor',
      amount: 1500000,
      note: 'Sisihan gaji',
      created_at: 1001,
    });
    await PlanRepo.addDeposit({
      id: 'dep-2',
      plan_id: 'p-pc',
      date: '2026-11-13',
      kind: 'tarik',
      amount: 300000,
      note: 'Keperluan mendadak',
      created_at: 1002,
    });
    // Menarik lebih dari terkumpul (1.200.000) harus ditolak
    await expect(
      PlanRepo.addDeposit({
        id: 'dep-bad',
        plan_id: 'p-pc',
        date: '2026-11-13',
        kind: 'tarik',
        amount: 2000000,
        note: '',
        created_at: 1003,
      })
    ).rejects.toThrow(/melebihi/i);

    const novRange = { s: '2026-11-01', e: '2026-11-30', label: 'November 2026' };
    const [balances, netWorth, periodTotals, entries, budgetStatus] = await Promise.all([
      AppQueries.getAccountBalances(),
      AppQueries.getNetWorthFromDb(),
      AppQueries.getPeriodTotals(novRange),
      AppQueries.getHistoryEntriesInRange(novRange),
      AppQueries.getBudgetUsage(new Date(2026, 10, 1), new Date(2026, 10, 12)),
    ]);

    const bankBal = balances.find((b) => b.account.id === 'a-bank')!;
    expect(bankBal.balance).toBe(5000000);
    expect(bankBal.allocated).toBe(1200000);
    expect(bankBal.available).toBe(3800000);
    expect(netWorth.assets).toBe(6000000);
    expect(periodTotals).toEqual({ outTotal: 0, inTotal: 0, saldo: 0 });
    expect(entries).toHaveLength(0);
    expect(budgetStatus.totalSpent).toBe(0);

    // Arsipkan atau selesaikan rencana -> alokasi langsung kembali bebas
    await PlanRepo.setStatus('p-pc', 'arsip');
    const balancesAfterArchive = await AppQueries.getAccountBalances();
    const bankAfter = balancesAfterArchive.find((b) => b.account.id === 'a-bank')!;
    expect(bankAfter.allocated).toBe(0);
    expect(bankAfter.available).toBe(5000000);
  });

  it('Skenario 10: Beli komponen Target, Tandai selesai Perawatan, hapus rencana mempertahankan transaksi lama, dan cadangan v4 round-trip', async () => {
    await PlanRepo.upsertPlan(
      {
        id: 'p-build',
        type: 'target',
        name: 'Upgrade Laptop',
        icon_type: 'iconify',
        icon_value: 'mdi:laptop',
        icon_bg: '#3f7a68',
        target_amount: 0,
        auto_target: true,
        deadline: null,
        account_id: 'a-bank',
        category_id: 'belanja',
        recur_every: null,
        recur_unit: null,
        next_due: null,
        remind_days_before: 3,
        note: '',
        status: 'aktif',
        created_at: 1000,
        updated_at: 1000,
      },
      [
        { id: 'pi-1', plan_id: 'p-build', name: 'SSD 1TB', est_price: 1100000, qty: 1, sort_order: 0, transaction_id: null },
        { id: 'pi-2', plan_id: 'p-build', name: 'RAM 16GB', est_price: 600000, qty: 1, sort_order: 1, transaction_id: null },
      ]
    );

    await PlanRepo.upsertPlan({
      id: 'p-servis',
      type: 'perawatan',
      name: 'Servis Motor',
      icon_type: 'iconify',
      icon_value: 'mdi:motorbike',
      icon_bg: '#c26d47',
      target_amount: 150000,
      auto_target: false,
      deadline: null,
      account_id: 'a-tunai',
      category_id: 'transport',
      recur_every: 3,
      recur_unit: 'bulan',
      next_due: '2026-11-20',
      remind_days_before: 3,
      note: 'Ganti oli rutin',
      status: 'aktif',
      created_at: 1005,
      updated_at: 1005,
    });

    await PlanRepo.addDeposit({
      id: 'dep-build',
      plan_id: 'p-build',
      date: '2026-11-10',
      kind: 'setor',
      amount: 1000000,
      note: '',
      created_at: 1006,
    });

    // Beli komponen pertama (SSD) dengan harga aktual Rp 950.000
    await PlanRepo.recordPlanTransaction(
      {
        id: 'tx-ssd',
        date: '2026-11-12',
        kind: 'out',
        amount: 950000,
        category_id: 'belanja',
        account_id: 'a-bank',
        note: 'Upgrade Laptop - SSD 1TB',
        image_path: '',
        plan_id: 'p-build',
        plan_item_id: 'pi-1',
        created_at: 1010,
        updated_at: 1010,
      },
      { action: 'item' }
    );

    let detailBuild = await AppQueries.getPlanDetail('p-build');
    expect(detailBuild!.items[0].purchased).toBe(true);
    expect(detailBuild!.items[0].actual_amount).toBe(950000);
    // Target efektif: 950.000 (aktual) + 600.000 (estimasi) = 1.550.000
    expect(detailBuild!.summary.targetEfektif).toBe(1550000);
    expect(detailBuild!.summary.plan.status).toBe('aktif');

    // Beli komponen kedua -> rencana otomatis selesai
    await PlanRepo.recordPlanTransaction(
      {
        id: 'tx-ram',
        date: '2026-11-14',
        kind: 'out',
        amount: 600000,
        category_id: 'belanja',
        account_id: 'a-bank',
        note: 'Upgrade Laptop - RAM 16GB',
        image_path: '',
        plan_id: 'p-build',
        plan_item_id: 'pi-2',
        created_at: 1011,
        updated_at: 1011,
      },
      { action: 'item' }
    );

    detailBuild = await AppQueries.getPlanDetail('p-build');
    expect(detailBuild!.summary.plan.status).toBe('selesai');

    // Tandai selesai Perawatan -> transaksi dicatat & next_due maju 3 bulan ke 2027-02-20
    await PlanRepo.recordPlanTransaction(
      {
        id: 'tx-servis',
        date: '2026-11-15',
        kind: 'out',
        amount: 165000,
        category_id: 'transport',
        account_id: 'a-tunai',
        note: 'Servis Motor',
        image_path: '',
        plan_id: 'p-servis',
        plan_item_id: null,
        created_at: 1012,
        updated_at: 1012,
      },
      { action: 'perawatan' }
    );

    const servisAfter = await PlanRepo.getById('p-servis');
    expect(servisAfter!.next_due).toBe('2027-02-20');

    // Cadangan JSON v4 round-trip
    await SettingsRepo.setPlanReminderEnabled(true);
    await SettingsRepo.setPlanReminderTime('08:30');
    const preState = await AppDataRepo.loadState();
    const json = JSON.stringify(createBackupPayload(preState, {}, {}));
    await AppDataRepo.replaceAll(blankState(), { clearImages: false });
    const parsed = parseAndValidateBackup(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      await applyValidatedBackup(parsed.data);
    }

    const restoredPlans = await PlanRepo.getAll();
    expect(restoredPlans).toHaveLength(2);
    expect(await SettingsRepo.getPlanReminderTime()).toBe('08:30');
    const restoredDeposits = await PlanRepo.getDeposits('p-build');
    expect(restoredDeposits).toHaveLength(1);

    // Hapus rencana -> komponen & setoran terhapus, namun transaksi riwayat tetap utuh dengan plan_id = NULL
    await PlanRepo.deletePlan('p-build');
    expect(await PlanRepo.getById('p-build')).toBeNull();
    expect(await PlanRepo.getItems('p-build')).toHaveLength(0);
    expect(await PlanRepo.getDeposits('p-build')).toHaveLength(0);
    const txSsd = await TransactionRepo.getById('tx-ssd');
    expect(txSsd).not.toBeNull();
    expect(txSsd!.plan_id).toBeNull();
    expect(txSsd!.plan_item_id).toBeNull();
  });

  it('Skenario 11: Migrasi database skema v3 -> v4 menjaga seluruh data lama dan mengaktifkan fitur Rencana', async () => {
    const SQL = await initSqlJs();
    const v3Db = new SQL.Database();
    v3Db.run(`
      CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL);
      INSERT INTO schema_migrations VALUES (3, 1000);
      CREATE TABLE accounts (id TEXT PRIMARY KEY, name TEXT NOT NULL, grp TEXT NOT NULL, icon_type TEXT NOT NULL, icon_value TEXT NOT NULL, init_amount INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0);
      INSERT INTO accounts VALUES ('a1', 'Dompet', 'aset', 'emoji', '💵', 250000, 0, 1000);
      CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, icon_type TEXT NOT NULL, icon_value TEXT NOT NULL, icon_bg TEXT NOT NULL, is_hidden INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0);
      INSERT INTO categories VALUES ('c1', 'Makan', 'out', 'iconify', 'mdi:noodles', '#c26d47', 0, 0, 1000);
      CREATE TABLE transactions (id TEXT PRIMARY KEY, date TEXT NOT NULL, kind TEXT NOT NULL, amount INTEGER NOT NULL, category_id TEXT NULL REFERENCES categories(id) ON DELETE SET NULL, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT, note TEXT NOT NULL DEFAULT '', image_path TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      INSERT INTO transactions VALUES ('t1', '2026-11-01', 'out', 20000, 'c1', 'a1', 'Bakmi', '', 1000, 1000);
      CREATE TABLE transfers (id TEXT PRIMARY KEY, date TEXT NOT NULL, amount INTEGER NOT NULL, from_account_id TEXT NOT NULL, to_account_id TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', image_path TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      CREATE TABLE budgets (id INTEGER PRIMARY KEY AUTOINCREMENT, category_id TEXT NULL UNIQUE, limit_amount INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `);

    setDbDriverForTesting(createSqlJsDriver(v3Db));
    await initDatabase();

    const verRes = await createSqlJsDriver(v3Db).query<{ ver: number }>(
      'SELECT MAX(version) AS ver FROM schema_migrations;'
    );
    expect(Number(verRes[0].ver)).toBe(CURRENT_SCHEMA_VERSION);

    const txs = await TransactionRepo.getAll();
    expect(txs).toHaveLength(1);
    expect(txs[0].amount).toBe(20000);
    expect(txs[0].plan_id).toBeNull();
    expect(await SettingsRepo.getPlanReminderEnabled()).toBe(true);
    expect(await SettingsRepo.getPlanReminderTime()).toBe('09:00');

    // Dapat membuat rencana langsung di database hasil migrasi
    await PlanRepo.upsertPlan({
      id: 'p-migrated',
      type: 'target',
      name: 'Sepeda',
      icon_type: 'iconify',
      icon_value: 'mdi:bicycle',
      icon_bg: '#3f7a68',
      target_amount: 1500000,
      auto_target: false,
      deadline: null,
      account_id: 'a1',
      category_id: 'c1',
      recur_every: null,
      recur_unit: null,
      next_due: null,
      remind_days_before: 3,
      note: '',
      status: 'aktif',
      created_at: 2000,
      updated_at: 2000,
    });
    expect(await PlanRepo.getAll()).toHaveLength(1);
  });
});
