import fs from 'node:fs';
import path from 'node:path';
import { getIconData } from '@iconify/utils';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'src', 'generated');
fs.mkdirSync(OUT_DIR, { recursive: true });

const SETS = [
  { prefix: 'mdi', label: 'MDI' },
  { prefix: 'lucide', label: 'Lucide' },
  { prefix: 'tabler', label: 'Tabler' },
  { prefix: 'ph', label: 'Phosphor' },
  { prefix: 'solar', label: 'Solar' },
  { prefix: 'fa6-solid', label: 'FA Solid' },
  { prefix: 'fluent-emoji-flat', label: 'Emoji Datar' },
];

// 12 kelompok populer (indeks bit 0..11)
const GROUP_KEYWORDS = [
  // 0: Makanan
  ['food', 'drink', 'coffee', 'tea', 'cafe', 'cup', 'noodle', 'rice', 'bowl', 'pizza', 'burger', 'bread', 'cake', 'cookie', 'restaurant', 'utensil', 'fork', 'knife', 'spoon', 'beer', 'wine', 'bottle', 'fruit', 'apple', 'meat', 'fish', 'egg', 'milk', 'ice-cream', 'dining', 'kitchen', 'lunch', 'dinner', 'breakfast', 'snack', 'candy', 'bento', 'ramen', 'soup', 'mug', 'glass'],
  // 1: Transportasi
  ['car', 'bus', 'train', 'tram', 'subway', 'metro', 'bike', 'bicycle', 'motorcycle', 'scooter', 'taxi', 'truck', 'van', 'plane', 'airplane', 'flight', 'ship', 'boat', 'ferry', 'fuel', 'gas', 'ev-station', 'parking', 'road', 'highway', 'traffic', 'wheel', 'tire', 'helmet', 'navigation', 'map', 'compass', 'route', 'ticket', 'luggage'],
  // 2: Belanja
  ['cart', 'shopping', 'bag', 'basket', 'store', 'shop', 'market', 'mall', 'tag', 'price', 'barcode', 'qr', 'receipt', 'tshirt', 'shirt', 'shoe', 'dress', 'clothes', 'fashion', 'hat', 'glasses', 'watch', 'package', 'box', 'delivery', 'gift'],
  // 3: Tagihan
  ['bill', 'invoice', 'receipt', 'lightbulb', 'bulb', 'lamp', 'flash', 'bolt', 'electric', 'power', 'plug', 'water', 'droplet', 'drop', 'faucet', 'wifi', 'signal', 'router', 'phone', 'cellphone', 'smartphone', 'sim', 'network', 'globe', 'tv', 'television', 'antenna', 'credit-card', 'calendar-clock', 'repeat', 'subscription', 'file-document'],
  // 4: Kesehatan
  ['health', 'medical', 'med', 'hospital', 'clinic', 'doctor', 'nurse', 'pill', 'capsule', 'tablet', 'syringe', 'bandage', 'stethoscope', 'heart', 'pulse', 'activity', 'thermometer', 'tooth', 'dental', 'eye', 'brain', 'virus', 'mask', 'ambulance', 'first-aid', 'spa', 'yoga', 'fitness', 'dumbbell', 'run', 'walk', 'weight'],
  // 5: Pendidikan
  ['book', 'school', 'education', 'study', 'student', 'teacher', 'grad', 'graduation', 'cap', 'university', 'college', 'library', 'pencil', 'pen', 'notebook', 'notepad', 'ruler', 'calculator', 'backpack', 'desk', 'blackboard', 'science', 'atom', 'microscope', 'globe', 'certificate', 'award', 'trophy'],
  // 6: Hiburan
  ['movie', 'film', 'cinema', 'video', 'music', 'song', 'headphone', 'speaker', 'mic', 'guitar', 'piano', 'game', 'gamepad', 'controller', 'joystick', 'dice', 'puzzle', 'camera', 'photo', 'image', 'palette', 'brush', 'ticket', 'party', 'confetti', 'popcorn', 'theater', 'tv', 'radio', 'book-open', 'beach', 'island', 'tent', 'camp'],
  // 7: Keuangan
  ['cash', 'money', 'coin', 'coins', 'currency', 'dollar', 'bank', 'wallet', 'purse', 'piggy', 'safe', 'vault', 'chart', 'graph', 'trend', 'stock', 'invest', 'percent', 'calculator', 'credit-card', 'card', 'atm', 'exchange', 'transfer', 'hand-coin', 'hand-heart', 'charity', 'mosque', 'donate', 'tax', 'shield', 'insurance', 'scale', 'balance'],
  // 8: Rumah
  ['home', 'house', 'building', 'apartment', 'bed', 'sofa', 'couch', 'chair', 'table', 'door', 'window', 'bath', 'shower', 'toilet', 'sink', 'broom', 'clean', 'wash', 'laundry', 'iron', 'fridge', 'oven', 'stove', 'fan', 'air-conditioner', 'key', 'lock', 'hammer', 'wrench', 'tool', 'screwdriver', 'paint', 'garden', 'plant', 'flower', 'tree'],
  // 9: Keluarga
  ['family', 'baby', 'child', 'kid', 'boy', 'girl', 'man', 'woman', 'person', 'people', 'group', 'users', 'user', 'parent', 'mother', 'father', 'stroller', 'carriage', 'crib', 'toy', 'teddy', 'cake', 'ring', 'heart', 'wedding', 'elderly'],
  // 10: Hewan
  ['pet', 'paw', 'dog', 'cat', 'bird', 'fish', 'rabbit', 'turtle', 'horse', 'cow', 'sheep', 'pig', 'duck', 'chicken', 'owl', 'butterfly', 'bee', 'bug', 'bone', 'aquarium', 'feather'],
  // 11: Pekerjaan
  ['work', 'job', 'office', 'briefcase', 'business', 'laptop', 'computer', 'desktop', 'monitor', 'keyboard', 'mouse', 'printer', 'folder', 'file', 'document', 'clipboard', 'calendar', 'clock', 'alarm', 'meeting', 'presentation', 'chart', 'badge', 'id-card', 'mail', 'email', 'send', 'rocket', 'code', 'terminal', 'server'],
];

// Ikon bawaan kategori & rekening yang wajib tersedia sinkron saat startup
const PRELOAD_ICONS = [
  'mdi:noodles',
  'mdi:bus',
  'mdi:cart-outline',
  'mdi:lightbulb-outline',
  'mdi:movie-open-outline',
  'mdi:pill',
  'mdi:book-open-variant',
  'mdi:home-outline',
  'mdi:wifi',
  'mdi:tag-outline',
  'mdi:briefcase-outline',
  'mdi:gift-outline',
  'mdi:laptop',
  'mdi:chart-line',
  'mdi:cash',
  'mdi:coffee-outline',
  'mdi:gas-station-outline',
  'mdi:parking',
  'mdi:hand-heart-outline',
  'mdi:credit-card-clock-outline',
  'mdi:piggy-bank-outline',
  'mdi:shield-check-outline',
  'mdi:spa-outline',
  'mdi:paw',
  'mdi:baby-carriage',
  'mdi:airplane',
  'mdi:repeat',
  'mdi:heart-outline',
  'mdi:file-document-outline',
  'mdi:bank-outline',
  'mdi:wallet-outline',
  'mdi:cellphone',
  'mdi:credit-card-outline',
  'mdi:cash-multiple',
  'mdi:help-circle-outline',
];

const EXCLUDED_ICON_RE =
  /(?:^|-)(?:off|alert|remove|cancel|error|warning|minus|plus|check|edit|lock|cog|arrow|chevron|dots|broken|linear|multiple|question|help)(?:-|$)/;
const STYLE_SUFFIX_RE =
  /-(?:outline|fill|filled|bold|duotone|solid|regular|light|thin|rounded|sharp|alt|\d+)$/;
const MAX_ICONS_PER_SET = 60;

const preloadSet = new Set(PRELOAD_ICONS);
const preloaded = {};
const setsMeta = [];

for (const setInfo of SETS) {
  const pkgDir = path.join(ROOT, 'node_modules', '@iconify-json', setInfo.prefix);
  const iconsJson = JSON.parse(fs.readFileSync(path.join(pkgDir, 'icons.json'), 'utf8'));
  const metaJson = JSON.parse(fs.readFileSync(path.join(pkgDir, 'metadata.json'), 'utf8'));
  const infoJson = JSON.parse(fs.readFileSync(path.join(pkgDir, 'info.json'), 'utf8'));

  // Map iconName -> category tags from metadata.json
  const iconMetaCats = new Map();
  if (metaJson && metaJson.categories) {
    for (const [catName, names] of Object.entries(metaJson.categories)) {
      const cleanCat = catName.toLowerCase();
      for (const nm of names) {
        const prev = iconMetaCats.get(nm);
        iconMetaCats.set(nm, prev ? `${prev} ${cleanCat}` : cleanCat);
      }
    }
  }

  // Gather all icon names (canonical icons + aliases)
  const allNames = new Set(Object.keys(iconsJson.icons || {}));
  if (iconsJson.aliases) {
    for (const aliasName of Object.keys(iconsJson.aliases)) {
      allNames.add(aliasName);
    }
  }

  const sortedNames = Array.from(allNames).sort((a, b) => a.localeCompare(b));
  const items = [];
  const seenBase = new Set();

  const addIconEntry = (name, mask, catTags) => {
    const data = getIconData(iconsJson, name);
    if (!data) return false;
    items.push(catTags ? [name, mask, catTags] : [name, mask]);
    preloaded[`${setInfo.prefix}:${name}`] = {
      body: data.body,
      width: data.width || iconsJson.width || infoJson.height || 24,
      height: data.height || iconsJson.height || infoJson.height || 24,
    };
    return true;
  };

  for (const name of sortedNames) {
    const fullName = `${setInfo.prefix}:${name}`;
    const isPreload = preloadSet.has(fullName);
    const catTags = iconMetaCats.get(name) || '';
    const searchable = `${name} ${catTags}`.toLowerCase();
    let mask = 0;
    for (let g = 0; g < GROUP_KEYWORDS.length; g++) {
      const kws = GROUP_KEYWORDS[g];
      for (let k = 0; k < kws.length; k++) {
        if (searchable.includes(kws[k])) {
          mask |= 1 << g;
          break;
        }
      }
    }

    if (isPreload) {
      addIconEntry(name, mask || 1 << 7, catTags);
      continue;
    }

    if (items.length >= MAX_ICONS_PER_SET) continue;
    if (mask === 0) continue;
    if (EXCLUDED_ICON_RE.test(name)) continue;

    const base = name.replace(STYLE_SUFFIX_RE, '');
    if (seenBase.has(base)) continue;
    seenBase.add(base);

    addIconEntry(name, mask, catTags);
  }

  items.sort((a, b) => a[0].localeCompare(b[0]));

  fs.writeFileSync(
    path.join(OUT_DIR, `index-${setInfo.prefix}.json`),
    JSON.stringify(items)
  );

  setsMeta.push({
    prefix: setInfo.prefix,
    label: setInfo.label,
    total: items.length,
    width: iconsJson.width || infoJson.height || 24,
    height: iconsJson.height || infoJson.height || 24,
  });
}

fs.writeFileSync(
  path.join(OUT_DIR, 'preloadedIcons.json'),
  JSON.stringify(preloaded)
);

fs.writeFileSync(
  path.join(OUT_DIR, 'iconSetsMeta.json'),
  JSON.stringify(setsMeta, null, 2)
);

console.log('Generated icon assets:', setsMeta.map((s) => `${s.prefix}:${s.total}`).join(', '));
