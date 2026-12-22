import type { Account, AppState, Category } from '../types/models.ts';
import { addDays, getToday, ymd } from './date.ts';
import { DEFAULT_CAT_BG_BY_ID } from './emojiMigration.ts';
import { uid } from './format.ts';

interface DefaultCatSeed {
  id: string;
  name: string;
  icon: string;
  kind: 'out' | 'in';
}

const DEFAULT_OUT_CATS: DefaultCatSeed[] = [
  { id: 'makan', name: 'Makanan', icon: 'mdi:noodles', kind: 'out' },
  { id: 'kopi', name: 'Kopi & Minum', icon: 'mdi:coffee-outline', kind: 'out' },
  { id: 'transport', name: 'Transportasi', icon: 'mdi:bus', kind: 'out' },
  { id: 'bensin', name: 'Bensin', icon: 'mdi:gas-station-outline', kind: 'out' },
  { id: 'parkir', name: 'Parkir & Tol', icon: 'mdi:parking', kind: 'out' },
  { id: 'belanja', name: 'Belanja', icon: 'mdi:cart-outline', kind: 'out' },
  { id: 'tagihan', name: 'Tagihan', icon: 'mdi:lightbulb-outline', kind: 'out' },
  { id: 'pulsa', name: 'Pulsa & Internet', icon: 'mdi:wifi', kind: 'out' },
  { id: 'hiburan', name: 'Hiburan', icon: 'mdi:movie-open-outline', kind: 'out' },
  { id: 'sehat', name: 'Kesehatan', icon: 'mdi:pill', kind: 'out' },
  { id: 'perawatan', name: 'Perawatan Diri', icon: 'mdi:spa-outline', kind: 'out' },
  { id: 'edu', name: 'Pendidikan', icon: 'mdi:book-open-variant', kind: 'out' },
  { id: 'rumah', name: 'Rumah', icon: 'mdi:home-outline', kind: 'out' },
  { id: 'anak', name: 'Anak', icon: 'mdi:baby-carriage', kind: 'out' },
  { id: 'hewan', name: 'Hewan Peliharaan', icon: 'mdi:paw', kind: 'out' },
  { id: 'hadiah', name: 'Hadiah', icon: 'mdi:gift-outline', kind: 'out' },
  { id: 'liburan', name: 'Liburan', icon: 'mdi:airplane', kind: 'out' },
  { id: 'langganan', name: 'Langganan', icon: 'mdi:repeat', kind: 'out' },
  { id: 'zakat', name: 'Zakat & Sedekah', icon: 'mdi:hand-heart-outline', kind: 'out' },
  { id: 'donasi', name: 'Donasi', icon: 'mdi:heart-outline', kind: 'out' },
  { id: 'cicilan', name: 'Cicilan', icon: 'mdi:credit-card-clock-outline', kind: 'out' },
  { id: 'tabungan', name: 'Tabungan', icon: 'mdi:piggy-bank-outline', kind: 'out' },
  { id: 'asuransi', name: 'Asuransi', icon: 'mdi:shield-check-outline', kind: 'out' },
  { id: 'pajak', name: 'Pajak', icon: 'mdi:file-document-outline', kind: 'out' },
  { id: 'lain-o', name: 'Lainnya', icon: 'mdi:tag-outline', kind: 'out' },
];

const DEFAULT_IN_CATS: DefaultCatSeed[] = [
  { id: 'gaji', name: 'Gaji', icon: 'mdi:briefcase-outline', kind: 'in' },
  { id: 'bonus', name: 'Bonus', icon: 'mdi:gift-outline', kind: 'in' },
  { id: 'freelance', name: 'Freelance', icon: 'mdi:laptop', kind: 'in' },
  { id: 'invest', name: 'Investasi', icon: 'mdi:chart-line', kind: 'in' },
  { id: 'lain-i', name: 'Lainnya', icon: 'mdi:cash', kind: 'in' },
];

export function defaultCategories(): Category[] {
  const now = Date.now();
  return [...DEFAULT_OUT_CATS, ...DEFAULT_IN_CATS].map((c, idx) => ({
    id: c.id,
    name: c.name,
    kind: c.kind,
    icon_type: 'iconify',
    icon_value: c.icon,
    icon_bg: DEFAULT_CAT_BG_BY_ID[c.id] || '#3f7a68',
    sort_order: idx,
    created_at: now,
  }));
}

export function defaultAccounts(): Account[] {
  const now = Date.now();
  return [
    {
      id: 'a-tunai',
      name: 'Tunai',
      group: 'aset',
      icon_type: 'emoji',
      icon_value: '💵',
      init: 0,
      sort_order: 0,
      created_at: now,
    },
  ];
}

export function blankState(): AppState {
  return {
    v: 3,
    profile: { name: 'Pengguna' },
    theme: 'auto',
    introMode: 'full',
    hapticEnabled: true,
    sample: false,
    cats: defaultCategories(),
    accts: defaultAccounts(),
    tx: [],
    transfers: [],
    budget: { total: 0, by: {} },
  };
}

export function createSampleData(todayDate: Date = getToday()): AppState {
  const s = blankState();
  const now = Date.now();
  s.sample = true;
  s.accts = [
    { id: 'a-tunai', name: 'Tunai', group: 'aset', icon_type: 'emoji', icon_value: '💵', init: 350000, sort_order: 0, created_at: now },
    { id: 'a-bank', name: 'Rekening Bank', group: 'aset', icon_type: 'emoji', icon_value: '🏦', init: 2500000, sort_order: 1, created_at: now },
    { id: 'a-ew', name: 'E-wallet', group: 'aset', icon_type: 'emoji', icon_value: '📱', init: 120000, sort_order: 2, created_at: now },
  ];
  s.budget = {
    total: 5000000,
    by: { makan: 2200000, transport: 600000, belanja: 900000, hiburan: 400000 },
  };

  let seed = 7;
  function rnd(): number {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function pick<T>(a: T[]): T {
    return a[Math.floor(rnd() * a.length)];
  }
  function rd(a: number, b: number): number {
    return Math.round((a + rnd() * (b - a)) / 500) * 500;
  }
  function add(
    d: Date,
    kind: 'in' | 'out',
    catId: string,
    amount: number,
    note: string,
    acctId: string
  ): void {
    const idx = s.tx.length;
    s.tx.push({
      id: uid(),
      date: ymd(d),
      kind,
      amount,
      category_id: catId,
      account_id: acctId,
      note,
      image_path: '',
      created_at: now - 100000 + idx,
      updated_at: now - 100000 + idx,
    });
  }

  const pay = ['a-tunai', 'a-bank', 'a-ew'];
  for (let i = 76; i >= 0; i--) {
    const d = addDays(todayDate, -i);
    const dom = d.getDate();
    add(d, 'out', 'makan', rd(15000, 40000), pick(['Sarapan', 'Nasi padang', 'Bakso', 'Mie ayam']), pick(pay));
    if (rnd() < 0.45) {
      add(d, 'out', 'kopi', rd(18000, 35000), pick(['Kopi susu', 'Es americano', 'Teh tarik']), pick(['a-ew', 'a-tunai']));
    }
    if (rnd() < 0.8) {
      add(d, 'out', 'makan', rd(25000, 60000), pick(['Makan malam', 'Ayam geprek', 'Sate', 'Makan siang kantor']), pick(pay));
    }
    if (rnd() < 0.65) {
      add(d, 'out', 'transport', rd(10000, 35000), pick(['Ojek online', 'Parkir', 'KRL']), pick(['a-ew', 'a-tunai']));
    }
    if (rnd() < 0.25) {
      add(d, 'out', 'bensin', rd(25000, 60000), 'Pertamax', pick(['a-ew', 'a-tunai']));
    }
    if (rnd() < 0.14) {
      add(d, 'out', 'belanja', rd(60000, 250000), pick(['Belanja bulanan', 'Kebutuhan rumah', 'Pakaian']), pick(['a-bank', 'a-kk']));
    }
    if (rnd() < 0.08) {
      add(d, 'out', 'hiburan', rd(40000, 150000), pick(['Nonton bioskop', 'Langganan streaming', 'Nongkrong']), pick(['a-ew', 'a-kk']));
    }
    if (rnd() < 0.04) {
      add(d, 'out', 'sehat', rd(30000, 120000), 'Obat dan vitamin', 'a-tunai');
    }
    if (dom === 3) add(d, 'out', 'rumah', 100000, 'Iuran lingkungan', 'a-tunai');
    if (dom === 5) add(d, 'out', 'tagihan', rd(380000, 460000), 'Listrik', 'a-bank');
    if (dom === 8) add(d, 'out', 'pulsa', 350000, 'Internet rumah', 'a-bank');
    if (dom === 2) add(d, 'out', 'pulsa', 100000, 'Paket data', 'a-ew');
    if (dom === 25) add(d, 'in', 'gaji', 7500000, 'Gaji bulanan', 'a-bank');
    if (dom === 18) add(d, 'in', 'freelance', rd(600000, 1500000), 'Proyek desain', 'a-bank');
  }
  return s;
}
