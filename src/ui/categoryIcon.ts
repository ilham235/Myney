import {
  renderIconifySvgAsync,
  renderIconifySvgSync,
} from '../data/iconRegistry.ts';
import { getCachedImageUrl, warmImageUrl } from '../data/imageStore.ts';
import { esc } from '../logic/format.ts';
import type { IconType } from '../types/models.ts';

export interface CategoryIconInput {
  icon_type: IconType;
  icon_value: string;
  icon_bg?: string;
  pendingDataUrl?: string;
  sizePx?: number;
  className?: string;
  preserveBg?: boolean;
  tintKey?: string;
}

function clayTintIndex(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 4;
}

/**
 * Komponen tunggal `CategoryIcon` untuk merender ikon kategori (Iconify SVG lokal,
 * gambar manual 128x128 di Directory.Data, atau emoji) di seluruh halaman.
 */
export function renderCategoryIcon(input: CategoryIconInput): string {
  const size = input.sizePx ?? 40;
  const svgSize = Math.round(size * 0.56);
  const isAddTile = Boolean(input.className && input.className.includes('cat-add-'));
  const useClayTint =
    input.icon_type !== 'image' && !input.preserveBg && !isAddTile;
  const tintCls = useClayTint
    ? `cat-tint-${clayTintIndex(input.tintKey || input.icon_value || input.icon_bg || '')}`
    : '';
  const extraCls = [input.className, tintCls].filter(Boolean).join(' ');
  const cls = extraCls ? `cat-ico ${extraCls}` : 'cat-ico';
  const bg = input.icon_bg || 'var(--accent)';
  const style =
    useClayTint || isAddTile
      ? `width:${size}px;height:${size}px`
      : `width:${size}px;height:${size}px;background:${esc(bg)}`;

  if (input.icon_type === 'image') {
    const src =
      input.pendingDataUrl ||
      (input.icon_value ? getCachedImageUrl(input.icon_value) : '');
    if (src) {
      return `<span class="${cls} cat-ico-img" style="${style}"><img src="${esc(src)}" alt="" aria-hidden="true"></span>`;
    }
    return `<span class="${cls} cat-ico-img" style="${style}" data-lazy-img="${esc(input.icon_value)}"></span>`;
  }

  if (input.icon_type === 'emoji') {
    const fontSize = Math.round(size * 0.52);
    return `<span class="${cls}" style="${style};font-size:${fontSize}px" aria-hidden="true">${esc(input.icon_value || '🏷️')}</span>`;
  }

  const svg = renderIconifySvgSync(input.icon_value, svgSize);
  if (svg) {
    return `<span class="${cls}" style="${style}" aria-hidden="true">${svg}</span>`;
  }

  const fallback = renderIconifySvgSync('mdi:tag-outline', svgSize) || '🏷️';
  return `<span class="${cls}" style="${style}" data-lazy-icon="${esc(input.icon_value)}" data-lazy-size="${svgSize}" aria-hidden="true">${fallback}</span>`;
}

/**
 * Menghidrasi ikon Iconify atau gambar kustom yang belum sempat dimuat secara sinkron.
 */
export function hydrateDeferredIcons(root: ParentNode = document): void {
  const lazyIcons = root.querySelectorAll<HTMLElement>('[data-lazy-icon]');
  lazyIcons.forEach((el) => {
    const name = el.dataset.lazyIcon;
    const size = Number(el.dataset.lazySize || 22);
    if (!name) return;
    el.removeAttribute('data-lazy-icon');
    void renderIconifySvgAsync(name, size).then((svg) => {
      if (el.isConnected) el.innerHTML = svg;
    });
  });

  const lazyImgs = root.querySelectorAll<HTMLElement>('[data-lazy-img]');
  lazyImgs.forEach((el) => {
    const path = el.dataset.lazyImg;
    if (!path) return;
    el.removeAttribute('data-lazy-img');
    void warmImageUrl(path).then((url) => {
      if (url && el.isConnected) {
        el.innerHTML = `<img src="${esc(url)}" alt="" aria-hidden="true">`;
      }
    });
  });
}
