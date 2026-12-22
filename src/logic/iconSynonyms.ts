export interface PopularGroupDef {
  bit: number;
  label: string;
}

export const POPULAR_ICON_GROUPS: PopularGroupDef[] = [
  { bit: 0, label: 'Makanan' },
  { bit: 1, label: 'Transportasi' },
  { bit: 2, label: 'Belanja' },
  { bit: 3, label: 'Tagihan' },
  { bit: 4, label: 'Kesehatan' },
  { bit: 5, label: 'Pendidikan' },
  { bit: 6, label: 'Hiburan' },
  { bit: 7, label: 'Keuangan' },
  { bit: 8, label: 'Rumah' },
  { bit: 9, label: 'Keluarga' },
  { bit: 10, label: 'Hewan' },
  { bit: 11, label: 'Pekerjaan' },
];

// Tabel sinonim kata kunci Indonesia -> kata kunci pencarian Iconify (bahasa Inggris)
export const INDONESIAN_ICON_SYNONYMS: Record<string, string[]> = {
  makan: ['food', 'noodle', 'rice', 'bowl', 'utensil', 'fork', 'knife', 'restaurant', 'dining', 'lunch', 'dinner', 'burger', 'pizza', 'bread'],
  makanan: ['food', 'noodle', 'meal', 'restaurant', 'dining', 'snack', 'dish'],
  minum: ['drink', 'cup', 'glass', 'bottle', 'coffee', 'tea', 'juice', 'soda', 'water', 'beverage'],
  minuman: ['drink', 'beverage', 'cup', 'bottle', 'coffee', 'tea'],
  kopi: ['coffee', 'cafe', 'espresso', 'latte', 'mug', 'cup'],
  teh: ['tea', 'cup', 'mug', 'leaf'],
  sarapan: ['breakfast', 'egg', 'bread', 'coffee', 'croissant'],
  bensin: ['gas', 'fuel', 'petrol', 'station', 'oil', 'pump'],
  bbm: ['gas', 'fuel', 'station'],
  listrik: ['electric', 'flash', 'bolt', 'lightning', 'power', 'plug', 'lightbulb', 'bulb', 'energy'],
  pln: ['electric', 'bolt', 'power', 'lightbulb'],
  air: ['water', 'droplet', 'drop', 'faucet', 'tap', 'shower', 'wave'],
  pdam: ['water', 'faucet', 'droplet'],
  pulsa: ['phone', 'cellphone', 'smartphone', 'mobile', 'sim', 'signal'],
  kuota: ['wifi', 'signal', 'network', 'cellular'],
  internet: ['wifi', 'network', 'globe', 'router', 'signal', 'web'],
  wifi: ['wifi', 'router', 'signal'],
  gaji: ['briefcase', 'cash', 'money', 'wallet', 'salary', 'pay', 'dollar', 'coin'],
  upah: ['cash', 'money', 'briefcase', 'coin'],
  belanja: ['cart', 'shopping', 'bag', 'basket', 'store', 'shop', 'market', 'mall'],
  baju: ['shirt', 'tshirt', 'clothes', 'dress', 'hanger'],
  pakaian: ['shirt', 'clothes', 'dress', 'shoe', 'fashion'],
  sepatu: ['shoe', 'boot', 'sneaker'],
  sekolah: ['school', 'book', 'grad', 'graduation', 'backpack', 'pencil', 'student'],
  pendidikan: ['school', 'education', 'book', 'grad', 'study', 'notebook', 'university'],
  kuliah: ['grad', 'university', 'college', 'book', 'cap'],
  buku: ['book', 'library', 'read', 'notebook'],
  kesehatan: ['health', 'medical', 'hospital', 'heart', 'pulse', 'clinic', 'stethoscope', 'first-aid'],
  sehat: ['health', 'heart', 'medical', 'fitness', 'activity', 'spa'],
  obat: ['pill', 'capsule', 'medicine', 'pharmacy', 'syringe', 'medical'],
  dokter: ['doctor', 'stethoscope', 'medical', 'hospital'],
  rumah_sakit: ['hospital', 'ambulance', 'medical', 'clinic'],
  rs: ['hospital', 'medical'],
  kendaraan: ['car', 'bus', 'bike', 'motorcycle', 'scooter', 'truck', 'train', 'vehicle', 'taxi'],
  mobil: ['car', 'taxi', 'vehicle'],
  motor: ['motorcycle', 'motorbike', 'scooter', 'helmet'],
  sepeda: ['bike', 'bicycle'],
  parkir: ['parking', 'car'],
  tol: ['highway', 'road', 'car', 'ticket'],
  kereta: ['train', 'tram', 'subway', 'metro'],
  pesawat: ['plane', 'airplane', 'flight'],
  rumah: ['home', 'house', 'building', 'apartment', 'key', 'sofa', 'bed'],
  kos: ['home', 'bed', 'key', 'building'],
  kontrakan: ['home', 'house', 'key'],
  perabot: ['sofa', 'chair', 'table', 'bed', 'lamp'],
  hiburan: ['movie', 'film', 'music', 'game', 'gamepad', 'party', 'ticket', 'popcorn', 'tv'],
  nonton: ['movie', 'film', 'cinema', 'tv', 'video'],
  musik: ['music', 'song', 'headphone', 'speaker', 'guitar'],
  game: ['game', 'gamepad', 'controller', 'joystick', 'dice'],
  liburan: ['airplane', 'beach', 'island', 'luggage', 'suitcase', 'camp', 'tent', 'sun'],
  hadiah: ['gift', 'present', 'ribbon', 'party', 'cake'],
  kado: ['gift', 'present', 'box'],
  zakat: ['mosque', 'hand-heart', 'charity', 'coin', 'moon', 'star'],
  sedekah: ['hand-heart', 'heart', 'charity', 'donate', 'coin', 'gift'],
  infaq: ['hand-heart', 'mosque', 'charity', 'coin'],
  donasi: ['hand-heart', 'heart', 'charity', 'donate'],
  cicilan: ['credit-card', 'calendar', 'clock', 'percent', 'receipt', 'bank'],
  kredit: ['credit-card', 'card', 'bank'],
  utang: ['credit-card', 'receipt', 'percent', 'cash'],
  hutang: ['credit-card', 'receipt', 'percent', 'cash'],
  tabungan: ['piggy', 'piggy-bank', 'safe', 'vault', 'wallet', 'coin', 'bank'],
  nabung: ['piggy', 'piggy-bank', 'coin', 'bank'],
  investasi: ['chart', 'trend', 'stock', 'graph', 'diamond', 'gold', 'coin'],
  saham: ['chart', 'trend', 'stock'],
  bayi: ['baby', 'carriage', 'stroller', 'bottle', 'crib', 'child'],
  anak: ['child', 'kid', 'baby', 'toy', 'family', 'school'],
  keluarga: ['family', 'people', 'group', 'home', 'heart'],
  hewan: ['paw', 'pet', 'cat', 'dog', 'bird', 'fish', 'rabbit', 'turtle'],
  kucing: ['cat', 'paw', 'pet'],
  anjing: ['dog', 'paw', 'pet', 'bone'],
  peliharaan: ['paw', 'pet', 'cat', 'dog'],
  kerja: ['work', 'briefcase', 'office', 'laptop', 'computer', 'desk'],
  pekerjaan: ['work', 'briefcase', 'office', 'job', 'laptop'],
  kantor: ['office', 'building', 'briefcase', 'desk'],
  tagihan: ['receipt', 'invoice', 'bill', 'file-document', 'credit-card', 'lightbulb', 'water'],
  pajak: ['file-document', 'percent', 'scale', 'receipt', 'bank'],
  asuransi: ['shield', 'shield-check', 'umbrella', 'heart'],
  langganan: ['repeat', 'refresh', 'calendar', 'tv', 'music'],
  perawatan: ['spa', 'beauty', 'lotus', 'mirror', 'scissors', 'comb'],
  salon: ['scissors', 'hair', 'spa'],
  olahraga: ['dumbbell', 'fitness', 'run', 'sport', 'bicycle', 'trophy'],
  uang: ['cash', 'money', 'wallet', 'coin', 'currency', 'dollar', 'bank'],
  dompet: ['wallet', 'purse'],
  bank: ['bank', 'atm', 'card'],
  tunai: ['cash', 'money', 'banknote'],
};

export interface ExpandedSearchQuery {
  rawTerms: string[];
  expandedGroups: string[][];
}

export function expandIndonesianSearch(query: string): ExpandedSearchQuery {
  const cleaned = query
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]+/gu, ' ');
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return { rawTerms: [], expandedGroups: [] };
  }

  const expandedGroups: string[][] = [];
  for (const tok of tokens) {
    const terms = new Set<string>([tok]);
    if (INDONESIAN_ICON_SYNONYMS[tok]) {
      for (const syn of INDONESIAN_ICON_SYNONYMS[tok]) {
        terms.add(syn);
      }
    }
    // Partial prefix match against Indonesian synonym keys when token >= 3 chars
    if (tok.length >= 3) {
      for (const [key, syns] of Object.entries(INDONESIAN_ICON_SYNONYMS)) {
        if (key.startsWith(tok) || key.includes(tok)) {
          for (const syn of syns) terms.add(syn);
        }
      }
    }
    expandedGroups.push(Array.from(terms));
  }

  return { rawTerms: tokens, expandedGroups };
}

export function matchesIconItem(
  name: string,
  rawCat: string | undefined,
  expanded: ExpandedSearchQuery
): boolean {
  if (expanded.expandedGroups.length === 0) return true;
  const hay = rawCat ? `${name} ${rawCat}`.toLowerCase() : name.toLowerCase();
  for (const group of expanded.expandedGroups) {
    let matchedGroup = false;
    for (const term of group) {
      if (hay.includes(term)) {
        matchedGroup = true;
        break;
      }
    }
    if (!matchedGroup) return false;
  }
  return true;
}
