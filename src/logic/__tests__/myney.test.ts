import { describe, expect, it } from 'vitest';
import { searchIcons } from '../../data/iconRegistry.ts';
import { createBackupPayload, parseAndValidateBackup } from '../backup.ts';
import {
  appendComma,
  appendDigit,
  appendOperator,
  appendTripleZero,
  backspaceExpression,
  clearExpression,
  collapseExpressionToResult,
  computeAmountFontSizePx,
  estimateExpressionWidthPx,
  evaluateExpression,
  formatExpressionDisplay,
  formatNumberId,
} from '../calculator.ts';
import {
  countDaysInclusive,
  dialogDateTitle,
  getGrafikPeriodTabs,
  isValidYmd,
  numpadDateLabel,
  periodBoxLabel,
  rangeOf,
  shiftAnchor,
} from '../date.ts';
import { blankState } from '../defaults.ts';
import { migrateEmojiToCategoryIcon } from '../emojiMigration.ts';
import {
  accountBalance,
  chartBuckets,
  computeBalanceSummary,
  computeBudgetStatus,
  netWorthSummary,
} from '../finance.ts';
import { expandIndonesianSearch, matchesIconItem } from '../iconSynonyms.ts';
import { INTRO_CONFIG, resolveIntroPlaybackVariant } from '../../ui/intro/intro.config.ts';
import type { Account, Transaction, Transfer } from '../../types/models.ts';

describe('Kalkulator input jumlah (ekspresi, pemformatan, dan batas digit)', () => {
  it('memformat ribuan titik, desimal koma, dan operator minus', () => {
    expect(formatExpressionDisplay('0')).toBe('0');
    expect(formatExpressionDisplay('15000+20000-2500,5')).toBe('15.000+20.000−2.500,5');
    expect(formatNumberId(1250000)).toBe('1.250.000');
    expect(formatNumberId(-45000)).toBe('−45.000');
  });

  it('menangani input digit, 000, koma, operator, backspace, dan clear', () => {
    expect(appendTripleZero('0')).toBe('0');
    expect(appendDigit('0', '5')).toBe('5');
    expect(appendTripleZero('5')).toBe('5000');
    expect(appendComma('0')).toBe('0,');
    expect(appendComma('15,5')).toBe('15,5'); // Hanya satu koma per operan
    expect(appendOperator('15,', '+')).toBe('15+');
    expect(appendOperator('15+', '-')).toBe('15-'); // Ganti operator menggantung
    expect(backspaceExpression('15+')).toBe('15');
    expect(backspaceExpression('5')).toBe('0');
    expect(clearExpression()).toBe('0');
  });

  it('membatasi maksimal 12 digit per operan', () => {
    const twelve = '123456789012';
    expect(appendDigit(twelve, '9')).toBe(twelve);
    expect(appendTripleZero('12345678901')).toBe('123456789010');
    // Setelah operator, operan kedua punya jatah 12 digit baru
    expect(appendDigit(`${twelve}+`, '5')).toBe(`${twelve}+5`);
  });

  it('mengevaluasi ekspresi kiri-ke-kanan dan membulatkan hasil akhir ke rupiah terdekat', () => {
    const e1 = evaluateExpression('15000+20000-2500');
    expect(e1.roundedValue).toBe(32500);
    expect(e1.hasOperator).toBe(true);
    expect(e1.hasTrailingOperator).toBe(false);
    expect(e1.isPositive).toBe(true);

    const e2 = evaluateExpression('1000,6+500,1');
    expect(e2.rawValue).toBeCloseTo(1500.7, 5);
    expect(e2.roundedValue).toBe(1501);

    const trailing = evaluateExpression('15000+');
    expect(trailing.hasTrailingOperator).toBe(true);
    expect(trailing.roundedValue).toBe(15000);

    expect(collapseExpressionToResult('15000+2500')).toBe('17500');
    expect(collapseExpressionToResult('500-1000')).toBe('0');
  });
});

describe('Kalkulasi rentang tanggal & label kotak periode', () => {
  const anchor = new Date(2026, 2, 18); // Rabu, 18 Maret 2026
  const today = new Date(2026, 2, 18);

  it('menghitung rentang harian dengan benar', () => {
    const r = rangeOf('harian', anchor, undefined, undefined, today);
    expect(r.s).toBe('2026-03-18');
    expect(r.e).toBe('2026-03-18');
    expect(r.label).toContain('18 Mar 2026');
  });

  it('menghitung rentang mingguan (Senin-Minggu)', () => {
    const r = rangeOf('mingguan', anchor, undefined, undefined, today);
    expect(r.s).toBe('2026-03-16');
    expect(r.e).toBe('2026-03-22');
  });

  it('menghitung rentang bulanan termasuk tahun kabisat', () => {
    const feb2024 = rangeOf('bulanan', new Date(2024, 1, 15));
    expect(feb2024.s).toBe('2024-02-01');
    expect(feb2024.e).toBe('2024-02-29');

    const mar2026 = rangeOf('bulanan', anchor);
    expect(mar2026.s).toBe('2026-03-01');
    expect(mar2026.e).toBe('2026-03-31');
  });

  it('menghitung rentang tahunan', () => {
    const r = rangeOf('tahunan', anchor);
    expect(r.s).toBe('2026-01-01');
    expect(r.e).toBe('2026-12-31');
    expect(r.label).toBe('2026');
  });

  it('menukar otomatis tanggal periode jika terbalik dan fallback jika tidak valid', () => {
    const swapped = rangeOf('periode', anchor, '2026-03-20', '2026-03-05', today);
    expect(swapped.s).toBe('2026-03-05');
    expect(swapped.e).toBe('2026-03-20');

    const invalid = rangeOf('periode', anchor, '2026-02-30', '', today);
    expect(invalid.s).toBe('2026-03-18');
    expect(invalid.e).toBe('2026-03-18');
  });

  it('menghasilkan label kotak periode untuk seluruh 5 mode', () => {
    const nov = new Date(2026, 10, 12); // Kamis, 12 Nov 2026
    expect(periodBoxLabel('bulanan', nov)).toEqual({ top: '2026', bottom: 'Nov' });
    expect(periodBoxLabel('tahunan', nov)).toEqual({ top: 'Tahun', bottom: '2026' });
    expect(periodBoxLabel('harian', nov)).toEqual({ top: 'Nov 2026', bottom: '12' });
    expect(periodBoxLabel('mingguan', nov)).toEqual({ top: 'Minggu', bottom: '9-15 Nov' });
    expect(periodBoxLabel('periode', nov, '2026-11-01', '2026-11-12', nov)).toEqual({
      top: 'Periode',
      bottom: '1-12 Nov',
    });
  });

  it('menghasilkan label tombol numpad dan judul dialog pemilih tanggal', () => {
    const nov12 = new Date(2026, 10, 12);
    expect(numpadDateLabel('2026-11-12', nov12)).toBe('Hari ini');
    expect(numpadDateLabel('2026-11-11', nov12)).toBe('Kemarin');
    expect(numpadDateLabel('2026-11-05', nov12)).toBe('5 Nov');
    expect(numpadDateLabel('2027-01-15', nov12)).toBe('15 Jan 2027');
    expect(dialogDateTitle('2026-11-12')).toBe('Kam, 12 Nov 2026');
  });

  it('menggeser bulan dari tanggal 31 tanpa melompati Februari', () => {
    const jan31 = new Date(2026, 0, 31);
    const shifted = shiftAnchor('bulanan', jan31, 1);
    expect(shifted.getFullYear()).toBe(2026);
    expect(shifted.getMonth()).toBe(1);
    expect(shifted.getDate()).toBe(1);
  });

  it('validasi tanggal dan hitung jumlah hari inklusif', () => {
    expect(isValidYmd('2024-02-29')).toBe(true);
    expect(isValidYmd('2026-02-29')).toBe(false);
    expect(countDaysInclusive('2026-03-01', '2026-03-31')).toBe(31);
  });

  it('membuat bucket bulanan untuk periode panjang', () => {
    const r = rangeOf('tahunan', anchor);
    const b = chartBuckets(r, 'tahunan');
    expect(b.out).toHaveLength(12);
    expect(b.out[0].key).toBe('2026-01');
    expect(b.out[11].key).toBe('2026-12');
  });

  it('menghasilkan tab periode Grafik untuk bulan (12), pekan (8), dan tahun (4)', () => {
    const refToday = new Date(2026, 10, 12); // Kam, 12 Nov 2026 (pekan 9–15 Nov)

    const bulanan = getGrafikPeriodTabs('bulanan', refToday, refToday);
    expect(bulanan).toHaveLength(12);
    expect(bulanan[0].label).toBe('Des 2025');
    expect(bulanan[9].label).toBe('Sep 2026');
    expect(bulanan[11]).toMatchObject({
      key: '2026-11',
      label: 'Bulan ini',
      active: true,
    });

    const mingguan = getGrafikPeriodTabs('mingguan', new Date(2026, 10, 5), refToday);
    expect(mingguan).toHaveLength(8);
    expect(mingguan[7].label).toBe('Pekan ini');
    expect(mingguan[6]).toMatchObject({
      label: '2–8 Nov',
      active: true,
    });
    // Cross-month week check (26 Okt–1 Nov)
    expect(mingguan[5].label).toBe('26 Okt–1 Nov');

    const tahunan = getGrafikPeriodTabs('tahunan', new Date(2024, 5, 1), refToday);
    expect(tahunan).toHaveLength(4);
    expect(tahunan.map((t) => t.label)).toEqual(['2023', '2024', '2025', 'Tahun ini']);
    expect(tahunan[1].active).toBe(true);
    expect(tahunan[3].active).toBe(false);
  });
});

describe('Saldo aset vs liabilitas, transfer antar-rekening & Saldo ringkasan', () => {
  const accts: Account[] = [
    { id: 'a1', name: 'Bank', group: 'aset', icon_type: 'emoji', icon_value: '🏦', init: 1000000 },
    { id: 'a2', name: 'Tunai', group: 'aset', icon_type: 'emoji', icon_value: '💵', init: 200000 },
    { id: 'l1', name: 'Kartu Kredit', group: 'liabilitas', icon_type: 'emoji', icon_value: '💳', init: 100000 },
  ];

  const txs: Transaction[] = [
    { id: 't1', date: '2026-03-01', kind: 'in', category_id: 'gaji', amount: 3000000, note: '', account_id: 'a1', image_path: '', created_at: 1, updated_at: 1 },
    { id: 't2', date: '2026-03-02', kind: 'out', category_id: 'makan', amount: 500000, note: '', account_id: 'a1', image_path: '', created_at: 2, updated_at: 2 },
    { id: 't3', date: '2026-03-03', kind: 'out', category_id: 'belanja', amount: 250000, note: '', account_id: 'l1', image_path: '', created_at: 3, updated_at: 3 },
    { id: 't4', date: '2026-03-04', kind: 'in', category_id: 'lain-i', amount: 50000, note: 'Refund', account_id: 'l1', image_path: '', created_at: 4, updated_at: 4 },
  ];

  const transfers: Transfer[] = [
    { id: 'tr1', date: '2026-03-05', amount: 500000, from_account_id: 'a1', to_account_id: 'a2', note: 'Tarik tunai', image_path: '', created_at: 5, updated_at: 5 },
    { id: 'tr2', date: '2026-03-06', amount: 150000, from_account_id: 'a1', to_account_id: 'l1', note: 'Bayar KK', image_path: '', created_at: 6, updated_at: 6 },
  ];

  it('menghitung ulang saldo aset dengan benar', () => {
    expect(accountBalance(accts[0], txs)).toBe(3500000);
    expect(accountBalance(accts[1], txs)).toBe(200000);
  });

  it('menghitung ulang saldo liabilitas (pengeluaran menambah utang, pemasukan mengurangi utang)', () => {
    expect(accountBalance(accts[2], txs)).toBe(300000);
  });

  it('menghitung kekayaan bersih (aset - liabilitas)', () => {
    const nw = netWorthSummary(accts, txs);
    expect(nw.assets).toBe(3700000);
    expect(nw.liabilities).toBe(300000);
    expect(nw.netWorth).toBe(3400000);
  });

  it('memperhitungkan transfer antar-rekening pada saldo tanpa mengubah kekayaan bersih', () => {
    expect(accountBalance(accts[0], txs, transfers)).toBe(2850000);
    expect(accountBalance(accts[1], txs, transfers)).toBe(700000);
    expect(accountBalance(accts[2], txs, transfers)).toBe(150000);

    const nw = netWorthSummary(accts, txs, transfers);
    expect(nw.assets).toBe(3550000);
    expect(nw.liabilities).toBe(150000);
    expect(nw.netWorth).toBe(3400000);
  });

  it('menghitung Saldo ringkasan = Pemasukan - Pengeluaran', () => {
    const sum = computeBalanceSummary([
      { kind: 'in', amount: 50000 },
      { kind: 'out', amount: 45464 },
    ]);
    expect(sum).toEqual({ outTotal: 45464, inTotal: 50000, saldo: 4536 });

    const minus = computeBalanceSummary([
      { kind: 'in', amount: 10000 },
      { kind: 'out', amount: 25000 },
    ]);
    expect(minus.saldo).toBe(-15000);
  });
});

describe('Perhitungan anggaran bulanan', () => {
  const base = blankState();
  const monthDate = new Date(2026, 2, 1);
  const todayDate = new Date(2026, 2, 22);

  it('menghitung sisa anggaran, status peringatan, dan jatah harian', () => {
    const txs: Transaction[] = [
      { id: '1', date: '2026-03-05', kind: 'out', category_id: 'makan', amount: 1800000, note: '', account_id: 'a-tunai', image_path: '', created_at: 1, updated_at: 1 },
      { id: '2', date: '2026-03-06', kind: 'out', category_id: 'transport', amount: 700000, note: '', account_id: 'a-tunai', image_path: '', created_at: 2, updated_at: 2 },
      { id: '3', date: '2026-03-07', kind: 'in', category_id: 'gaji', amount: 5000000, note: '', account_id: 'a-tunai', image_path: '', created_at: 3, updated_at: 3 },
    ];

    const status = computeBudgetStatus(
      { total: 3000000, by: { makan: 2000000, transport: 600000 } },
      txs,
      base.cats,
      monthDate,
      todayDate
    );

    expect(status.totalSpent).toBe(2500000);
    expect(status.totalRemaining).toBe(500000);
    expect(status.totalSeverity).toBe('warn');
    expect(status.dailyAllowance).toBe(50000);

    const makan = status.categories.find((c) => c.cat.id === 'makan')!;
    const transport = status.categories.find((c) => c.cat.id === 'transport')!;
    expect(makan.severity).toBe('warn');
    expect(transport.severity).toBe('over');
  });
});

describe('Pencarian ikon offline & sinonim bahasa Indonesia', () => {
  it('memetakan kata kunci Indonesia ke sinonim ikon Inggris', () => {
    const qKopi = expandIndonesianSearch('kopi');
    expect(matchesIconItem('coffee-outline', 'food', qKopi)).toBe(true);

    const qBensin = expandIndonesianSearch('bensin');
    expect(matchesIconItem('gas-station', 'transportation', qBensin)).toBe(true);

    const qBayi = expandIndonesianSearch('bayi');
    expect(matchesIconItem('baby-carriage', '', qBayi)).toBe(true);
  });

  it('mencari lintas set lokal yang dibundel untuk kata kunci Indonesia', async () => {
    const hasilKopi = await searchIcons({
      activeSet: 'mdi',
      groupBit: null,
      query: 'kopi',
      limit: 30,
    });
    expect(hasilKopi.some((i) => i.fullName === 'mdi:coffee-outline')).toBe(true);

    const hasilHewan = await searchIcons({
      activeSet: 'all',
      groupBit: 10, // Hewan
      query: 'kucing',
      limit: 30,
    });
    expect(hasilHewan.length).toBeGreaterThan(0);
    expect(hasilHewan.some((i) => i.name.includes('cat'))).toBe(true);
  });
});

describe('Migrasi emoji bawaan ke ikon Iconify', () => {
  it('memigrasikan seluruh emoji bawaan ke nama Iconify dan mempertahankan emoji kustom', () => {
    expect(migrateEmojiToCategoryIcon('🍜', 'makan')).toEqual({
      icon_type: 'iconify',
      icon_value: 'mdi:noodles',
      icon_bg: '#c26d47',
    });
    expect(migrateEmojiToCategoryIcon('🚌', 'transport')).toEqual({
      icon_type: 'iconify',
      icon_value: 'mdi:bus',
      icon_bg: '#3f6fa3',
    });
    expect(migrateEmojiToCategoryIcon('🛒', 'belanja').icon_value).toBe('mdi:cart-outline');
    expect(migrateEmojiToCategoryIcon('💡', 'tagihan').icon_value).toBe('mdi:lightbulb-outline');
    expect(migrateEmojiToCategoryIcon('💼', 'gaji').icon_value).toBe('mdi:briefcase-outline');
    expect(migrateEmojiToCategoryIcon('💊', 'sehat').icon_value).toBe('mdi:pill');

    // Emoji buatan pengguna tetap dipertahankan sebagai emoji
    expect(migrateEmojiToCategoryIcon('🧋', 'custom-boba')).toEqual({
      icon_type: 'emoji',
      icon_value: '🧋',
      icon_bg: '#3f7a68',
    });
  });
});

describe('Ekspor dan impor cadangan JSON v3 & kompatibilitas v1', () => {
  it('melakukan round-trip ekspor dan validasi impor v3 beserta transaksi, transfer, gambar, dan kategori tersembunyi', () => {
    const s = blankState();
    s.accts.push({
      id: 'a-bank',
      name: 'Bank',
      group: 'aset',
      icon_type: 'emoji',
      icon_value: '🏦',
      init: 1000000,
    });
    s.profile.name = 'Budi';
    s.theme = 'dark';
    s.introMode = 'off';
    s.hapticEnabled = false;
    s.budget = { total: 4000000, by: { makan: 1500000 } };
    s.cats.push({
      id: 'cat-custom',
      name: 'Boba',
      kind: 'out',
      icon_type: 'image',
      icon_value: 'category-icons/boba.png',
      icon_bg: '#8a5a8c',
      hidden: true,
    });
    s.tx.push({
      id: 'tx1',
      date: '2026-03-10',
      kind: 'out',
      category_id: 'makan',
      amount: 45000,
      note: 'Nasi goreng',
      account_id: 'a-tunai',
      image_path: 'receipts/tx1.jpg',
      created_at: 100,
      updated_at: 100,
    });
    s.transfers.push({
      id: 'tr1',
      date: '2026-03-11',
      amount: 250000,
      from_account_id: 'a-bank',
      to_account_id: 'a-tunai',
      note: 'Tarik ATM',
      image_path: 'receipts/tr1.jpg',
      created_at: 110,
      updated_at: 110,
    });

    const payload = createBackupPayload(
      s,
      { tx1: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' },
      { 'cat-custom': 'data:image/png;base64,iVBORw0KGgo=' },
      { tr1: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' }
    );
    expect(payload.formatVersion).toBe(4);

    const json = JSON.stringify(payload);
    const parsed = parseAndValidateBackup(json);

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.state.profile.name).toBe('Budi');
      expect(parsed.data.state.theme).toBe('dark');
      expect(parsed.data.state.introMode).toBe('off');
      expect(parsed.data.state.hapticEnabled).toBe(false);
      expect(parsed.data.state.tx).toHaveLength(1);
      expect(parsed.data.state.tx[0].amount).toBe(45000);
      expect(parsed.data.state.transfers).toHaveLength(1);
      expect(parsed.data.state.transfers[0].from_account_id).toBe('a-bank');
      expect(parsed.data.state.cats.find((c) => c.id === 'cat-custom')?.hidden).toBe(true);
      expect(parsed.data.txImagesById.tx1).toBe('data:image/jpeg;base64,/9j/4AAQSkZJRg==');
      expect(parsed.data.transferImagesById.tr1).toBe('data:image/jpeg;base64,/9j/4AAQSkZJRg==');
      expect(parsed.data.catImagesById['cat-custom']).toBe('data:image/png;base64,iVBORw0KGgo=');
    }
  });

  it('memvalidasi dan memigrasikan cadangan format v1 lama dengan aman', () => {
    const v1Json = JSON.stringify({
      v: 1,
      profile: { name: 'Ani' },
      theme: 'light',
      cats: [{ id: 'makan', name: 'Makanan', icon: '🍜', type: 'out' }],
      accts: [{ id: 'a1', name: 'Tunai', group: 'aset', icon: '💵', init: 100000 }],
      tx: [{ id: 't1', date: '2026-03-10', type: 'out', cat: 'makan', amount: 25000, note: 'Soto', acct: 'a1', ts: 50 }],
      budget: { total: 1000000, by: { makan: 500000 } },
    });
    const res = parseAndValidateBackup(v1Json);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.state.cats[0].icon_type).toBe('iconify');
      expect(res.data.state.cats[0].icon_value).toBe('mdi:noodles');
      expect(res.data.state.tx[0].category_id).toBe('makan');
      expect(res.data.state.tx[0].account_id).toBe('a1');
      expect(res.data.state.transfers).toEqual([]);
    }
  });

  it('menolak file cadangan yang rusak atau tidak valid', () => {
    expect(parseAndValidateBackup('')).toEqual({
      ok: false,
      error: 'File cadangan kosong.',
    });
    expect(parseAndValidateBackup('{not-json')).toEqual({
      ok: false,
      error: 'Format JSON tidak valid.',
    });

    const badTx = JSON.stringify({
      cats: [{ id: 'makan', name: 'Makanan', icon: '🍜', type: 'out' }],
      accts: [{ id: 'a1', name: 'Tunai', group: 'aset', icon: '💵', init: 0 }],
      tx: [
        {
          id: 't1',
          date: '2026-02-31',
          type: 'out',
          cat: 'makan',
          amount: -5000,
          note: '',
          acct: 'a1',
        },
      ],
    });
    const res = parseAndValidateBackup(badTx);
    expect(res.ok).toBe(false);
  });
});

describe('Konfigurasi dan resolusi mode animasi intro', () => {
  it('memilih varian penuh pada buka pertama, singkat pada buka berikutnya, dan patuh pada prefers-reduced-motion', () => {
    expect(
      resolveIntroPlaybackVariant({
        explicitMode: null,
        introSeen: false,
        prefersReducedMotion: false,
      })
    ).toBe('full');

    expect(
      resolveIntroPlaybackVariant({
        explicitMode: null,
        introSeen: true,
        prefersReducedMotion: false,
      })
    ).toBe('short');

    expect(
      resolveIntroPlaybackVariant({
        explicitMode: 'full',
        introSeen: true,
        prefersReducedMotion: false,
      })
    ).toBe('full');

    expect(
      resolveIntroPlaybackVariant({
        explicitMode: 'full',
        introSeen: false,
        prefersReducedMotion: true,
      })
    ).toBe('reduced');

    expect(
      resolveIntroPlaybackVariant({
        explicitMode: 'off',
        introSeen: false,
        prefersReducedMotion: true,
      })
    ).toBe('off');
  });

  it('memastikan durasi storyboard diperpanjang dengan urutan waktu koin yang konsisten', () => {
    expect(INTRO_CONFIG.colors.background).toBe('#3F765F');
    expect(INTRO_CONFIG.full.totalDurationMs).toBe(4200);
    expect(INTRO_CONFIG.short.totalDurationMs).toBe(2000);
    expect(INTRO_CONFIG.reduced.totalDurationMs).toBe(900);
    expect(INTRO_CONFIG.full.coins).toHaveLength(3);
    expect(INTRO_CONFIG.full.coins[1].startMs - INTRO_CONFIG.full.coins[0].startMs).toBe(440);
    expect(INTRO_CONFIG.full.coins[2].startMs - INTRO_CONFIG.full.coins[1].startMs).toBe(460);
    expect(INTRO_CONFIG.full.revealEndMs).toBe(INTRO_CONFIG.full.totalDurationMs);
    expect(INTRO_CONFIG.short.revealEndMs).toBe(INTRO_CONFIG.short.totalDurationMs);
  });
});

describe('Penyesuaian ukuran font jumlah pada layar Tambah (320-412 dp)', () => {
  const viewportWidths = [320, 360, 393, 412];
  const samples = [
    '0',
    '8.566',
    '1.250.000',
    '999.999.999.999',
    '15.000+20.000−2.500',
  ];

  it('menjaga ukuran 28px untuk nominal pendek dan mengecilkan bertahap ke minimal 18px untuk angka/ekspresi panjang', () => {
    for (const vw of viewportWidths) {
      // Lebar kolom jumlah di sebelah kanan tombol rekening (~40% maks + padding samping 32px + gap 10px)
      const innerRow = vw - 32;
      const acctReserved = Math.min(132, Math.round(innerRow * 0.4));
      const availableAmountWidth = innerRow - acctReserved - 10;

      const rZero = computeAmountFontSizePx({
        text: '0',
        availableWidthPx: availableAmountWidth,
      });
      expect(rZero).toEqual({ fontSizePx: 28, overflows: false });

      const rShort = computeAmountFontSizePx({
        text: '8.566',
        availableWidthPx: availableAmountWidth,
      });
      expect(rShort).toEqual({ fontSizePx: 28, overflows: false });

      for (const expr of samples) {
        const res = computeAmountFontSizePx({
          text: expr,
          availableWidthPx: availableAmountWidth,
        });
        expect(res.fontSizePx).toBeGreaterThanOrEqual(18);
        expect(res.fontSizePx).toBeLessThanOrEqual(28);
        if (!res.overflows) {
          expect(estimateExpressionWidthPx(expr, res.fontSizePx)).toBeLessThanOrEqual(
            availableAmountWidth
          );
        }
      }
    }
  });

  it('menandai overflow pada batas minimal 18px ketika lebar kolom sangat sempit atau skala font sistem 1.3x', () => {
    const ultraLong = '999.999.999.999+888.888.888.888';
    const narrowResult = computeAmountFontSizePx({
      text: ultraLong,
      availableWidthPx: 145,
      measureWidth: (txt, px) => estimateExpressionWidthPx(txt, px * 1.3),
    });
    expect(narrowResult.fontSizePx).toBe(18);
    expect(narrowResult.overflows).toBe(true);
  });
});

