import type { IconType } from '../types/models.ts';

export const ICON_BG_PALETTE: string[] = [
  '#3f7a68', // Sage (default accent)
  '#2f7c85', // Teal
  '#3f6fa3', // Ocean
  '#5c5fa6', // Indigo
  '#8a5a8c', // Plum
  '#ae5c50', // Rose
  '#c26d47', // Terracotta
  '#b58328', // Amber / Ochre
  '#6f853c', // Olive
  '#2e8555', // Emerald
  '#54686e', // Slate
  '#424b47', // Charcoal
];

// Pemetaan emoji bawaan prototipe lama ke ikon Iconify yang sepadan
export const EMOJI_TO_ICONIFY: Record<string, string> = {
  '🍜': 'mdi:noodles',
  '🚌': 'mdi:bus',
  '🛒': 'mdi:cart-outline',
  '💡': 'mdi:lightbulb-outline',
  '💼': 'mdi:briefcase-outline',
  '🎬': 'mdi:movie-open-outline',
  '💊': 'mdi:pill',
  '📚': 'mdi:book-open-variant',
  '🏠': 'mdi:home-outline',
  '📶': 'mdi:wifi',
  '🏷️': 'mdi:tag-outline',
  '🎁': 'mdi:gift-outline',
  '💻': 'mdi:laptop',
  '📈': 'mdi:chart-line',
  '💰': 'mdi:cash',
  '☕': 'mdi:coffee-outline',
  '⛽': 'mdi:gas-station-outline',
  '🐾': 'mdi:paw',
  '👶': 'mdi:baby-carriage',
  '✈️': 'mdi:airplane',
  '💵': 'mdi:cash-multiple',
  '🏦': 'mdi:bank-outline',
  '📱': 'mdi:cellphone',
  '💳': 'mdi:credit-card-outline',
};

export const DEFAULT_CAT_BG_BY_ID: Record<string, string> = {
  makan: '#c26d47',
  kopi: '#8a5a8c',
  transport: '#3f6fa3',
  bensin: '#54686e',
  parkir: '#5c5fa6',
  belanja: '#b58328',
  tagihan: '#ae5c50',
  hiburan: '#8a5a8c',
  sehat: '#2e8555',
  edu: '#3f6fa3',
  rumah: '#3f7a68',
  pulsa: '#2f7c85',
  zakat: '#2e8555',
  cicilan: '#ae5c50',
  tabungan: '#3f7a68',
  asuransi: '#2f7c85',
  perawatan: '#8a5a8c',
  hewan: '#6f853c',
  anak: '#c26d47',
  hadiah: '#b58328',
  liburan: '#2f7c85',
  langganan: '#5c5fa6',
  donasi: '#2e8555',
  pajak: '#54686e',
  'lain-o': '#54686e',
  gaji: '#3f7a68',
  bonus: '#b58328',
  freelance: '#3f6fa3',
  invest: '#2e8555',
  'lain-i': '#6f853c',
};

export interface MigratedIconSpec {
  icon_type: IconType;
  icon_value: string;
  icon_bg: string;
}

/**
 * Memigrasikan ikon emoji bawaan ke format Iconify ('prefix:nama').
 * Jika kategori buatan pengguna memakai emoji non-bawaan, tetap dipertahankan sebagai 'emoji'.
 */
export function migrateEmojiToCategoryIcon(
  rawIcon: string,
  categoryId?: string
): MigratedIconSpec {
  const trimmed = (rawIcon || '').trim();
  const bg =
    (categoryId && DEFAULT_CAT_BG_BY_ID[categoryId]) || ICON_BG_PALETTE[0];

  if (trimmed.includes(':') && /^[a-z0-9-]+:[a-z0-9-]+$/i.test(trimmed)) {
    return { icon_type: 'iconify', icon_value: trimmed, icon_bg: bg };
  }

  const mapped = EMOJI_TO_ICONIFY[trimmed];
  if (mapped) {
    return { icon_type: 'iconify', icon_value: mapped, icon_bg: bg };
  }

  if (trimmed) {
    return { icon_type: 'emoji', icon_value: trimmed, icon_bg: bg };
  }

  return {
    icon_type: 'iconify',
    icon_value: 'mdi:tag-outline',
    icon_bg: bg,
  };
}
