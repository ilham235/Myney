import {
  ensureIconSetsLoaded,
  renderIconifySvgSync,
  searchIcons,
  type IconIndexEntry,
} from '../data/iconRegistry.ts';
import { ICON_BG_PALETTE } from '../logic/emojiMigration.ts';
import { esc } from '../logic/format.ts';
import { POPULAR_ICON_GROUPS } from '../logic/iconSynonyms.ts';
import type { IconSetPrefix, IconSpec, ModalState } from '../types/models.ts';
import { renderCategoryIcon } from './categoryIcon.ts';
import { I } from './icons.ts';

type IconPickerModal = Extract<ModalState, { k: 'icon-picker' }>;
type IconCropModal = Extract<ModalState, { k: 'icon-crop' }>;

const COLS = 5;
const ROW_HEIGHT = 56;
const OVERSCAN_ROWS = 3;

let currentResults: IconIndexEntry[] = [];
let activeSearchToken = 0;
let debounceTimer: number | undefined;
let virtualBoundEl: HTMLElement | null = null;
let lastSelectedKey = '';

// State untuk canvas cropper 1:1
interface CropState {
  img: HTMLImageElement | null;
  sourceUrl: string;
  zoom: number;
  offsetX: number;
  offsetY: number;
  dragging: boolean;
  startX: number;
  startY: number;
  startOffsetX: number;
  startOffsetY: number;
  canvasSize: number;
}

const crop: CropState = {
  img: null,
  sourceUrl: '',
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  dragging: false,
  startX: 0,
  startY: 0,
  startOffsetX: 0,
  startOffsetY: 0,
  canvasSize: 248,
};

export function renderIconPickerSheet(
  m: IconPickerModal,
  recentIcons: IconSpec[]
): string {
  const previewHtml = renderCategoryIcon({
    icon_type: m.selectedType,
    icon_value: m.selectedValue,
    icon_bg: m.selectedBg,
    pendingDataUrl: m.pendingCustomDataUrl,
    sizePx: 54,
    preserveBg: true,
  });

  const paletteHtml = ICON_BG_PALETTE.map(
    (hex) =>
      `<button type="button" class="swatch" data-act="ip-bg" data-v="${hex}" aria-pressed="${m.selectedBg.toLowerCase() === hex.toLowerCase()}" aria-label="Warna ${hex}" style="background:${hex}"></button>`
  ).join('');

  const recentHtml =
    recentIcons.length > 0
      ? `<div class="ip-sec-label">Terakhir dipakai</div><div class="ip-recent">${recentIcons
          .map((spec) => {
            const active =
              m.selectedType === spec.icon_type &&
              m.selectedValue === spec.icon_value;
            return `<button type="button" class="ip-rec-btn" data-act="ip-pick-recent" data-type="${spec.icon_type}" data-val="${esc(spec.icon_value)}" aria-pressed="${active}" aria-label="${esc(spec.icon_value)}">${renderCategoryIcon({
              icon_type: spec.icon_type,
              icon_value: spec.icon_value,
              icon_bg: active ? m.selectedBg : 'var(--muted)',
              sizePx: 36,
              preserveBg: true,
            })}</button>`;
          })
          .join('')}</div>`
      : '';

  const groupChipsHtml = POPULAR_ICON_GROUPS.map(
    (g) =>
      `<button type="button" class="chip sm" data-act="ip-group" data-v="${g.bit}" aria-pressed="${m.activeGroup === g.bit}">${esc(g.label)}</button>`
  ).join('');

  return `
    <div class="sh-head">
      <div class="sh-t">Pilih ikon</div>
      <button type="button" class="icon-btn" data-act="ip-cancel" aria-label="Tutup">${I.x}</button>
    </div>

    <div class="ip-preview-row">
      ${previewHtml}
      <div class="ip-preview-meta">
        <b>Pratinjau & warna latar</b>
        <div class="swatches">${paletteHtml}</div>
      </div>
    </div>

    ${recentHtml}

    <div class="ip-search-bar">
      <div class="search">${I.search}<input id="ip-q" type="search" placeholder="Cari ikon (contoh: kopi, bensin, zakat, belanja)" value="${esc(m.query)}" autocomplete="off" aria-label="Cari ikon"></div>
    </div>

    <div class="chips ip-groups" role="group" aria-label="Kelompok populer">${groupChipsHtml}</div>

    <div class="ip-count" id="ip-count">Memuat ikon…</div>

    <div class="ip-vscroll" id="ip-vscroll" role="grid" aria-label="Daftar ikon">
      <div class="ip-vspacer" id="ip-vspacer">
        <div class="ip-vgrid" id="ip-vgrid"></div>
      </div>
    </div>

    <div class="ip-custom-box">
      <div class="ip-emoji-row">
        <input id="ip-emoji" class="inp" type="text" value="${esc(m.emojiInput)}" maxlength="8" placeholder="Ketik emoji (cth: 🧋)" aria-label="Ketik emoji">
        <button type="button" class="btn sec sm" data-act="ip-use-emoji">Pakai emoji</button>
      </div>
      <div class="ip-manual-row">
        <button type="button" class="btn sec sm" data-act="ip-custom-gallery">${I.img} Ikon sendiri (Galeri)</button>
        <button type="button" class="btn sec sm" data-act="ip-custom-camera">${I.cam} Kamera</button>
      </div>
    </div>

    <div class="btns" style="margin-top:12px">
      <button type="button" class="btn sec" data-act="ip-cancel">Batal</button>
      <button type="button" class="btn cta" data-act="ip-apply">Gunakan ikon</button>
    </div>
  `;
}

export function mountIconPicker(m: IconPickerModal): void {
  lastSelectedKey =
    m.selectedType === 'iconify' ? m.selectedValue : '';
  const scroller = document.getElementById('ip-vscroll');
  if (scroller && scroller !== virtualBoundEl) {
    virtualBoundEl = scroller;
    scroller.addEventListener('scroll', () => {
      renderVirtualRows();
    });
  }
  void refreshIconSearch(m);
}

export function scheduleIconSearch(m: IconPickerModal): void {
  window.clearTimeout(debounceTimer);
  debounceTimer = window.setTimeout(() => {
    void refreshIconSearch(m);
  }, 180);
}

export async function refreshIconSearch(m: IconPickerModal): Promise<void> {
  const token = ++activeSearchToken;
  const countEl = document.getElementById('ip-count');
  if (countEl) countEl.textContent = 'Mencari ikon…';

  const items = await searchIcons({
    activeSet: m.activeSet,
    groupBit: m.activeGroup,
    query: m.query,
    limit: 6000,
  });

  if (token !== activeSearchToken) return;
  currentResults = items;
  lastSelectedKey = m.selectedType === 'iconify' ? m.selectedValue : '';

  const scroller = document.getElementById('ip-vscroll');
  if (scroller) scroller.scrollTop = 0;

  if (countEl) {
    countEl.textContent = items.length
      ? `${items.length.toLocaleString('id-ID')} ikon tersedia`
      : 'Tidak ada ikon yang cocok';
  }

  renderVirtualRows();
}

export function updateIconPickerSelectionVisual(selectedValue: string): void {
  lastSelectedKey = selectedValue;
  const grid = document.getElementById('ip-vgrid');
  if (!grid) return;
  const buttons = grid.querySelectorAll<HTMLButtonElement>('[data-act="ip-pick"]');
  buttons.forEach((btn) => {
    btn.setAttribute(
      'aria-pressed',
      btn.dataset.v === selectedValue ? 'true' : 'false'
    );
  });
}

function renderVirtualRows(): void {
  const scroller = document.getElementById('ip-vscroll');
  const spacer = document.getElementById('ip-vspacer');
  const grid = document.getElementById('ip-vgrid');
  if (!scroller || !spacer || !grid) return;

  const totalItems = currentResults.length;
  const totalRows = Math.ceil(totalItems / COLS);
  const totalHeight = Math.max(totalRows * ROW_HEIGHT, 56);
  spacer.style.height = `${totalHeight}px`;

  if (totalItems === 0) {
    grid.style.transform = 'translateY(0px)';
    grid.innerHTML =
      '<div class="ip-empty">Coba kata kunci lain atau ubah set/kelompok ikon.</div>';
    return;
  }

  const viewHeight = scroller.clientHeight || 280;
  const scrollTop = scroller.scrollTop;
  const firstVisibleRow = Math.floor(scrollTop / ROW_HEIGHT);
  const visibleRowCount = Math.ceil(viewHeight / ROW_HEIGHT);

  const startRow = Math.max(0, firstVisibleRow - OVERSCAN_ROWS);
  const endRow = Math.min(totalRows, firstVisibleRow + visibleRowCount + OVERSCAN_ROWS);

  const startIdx = startRow * COLS;
  const endIdx = Math.min(totalItems, endRow * COLS);
  const slice = currentResults.slice(startIdx, endIdx);

  grid.style.transform = `translateY(${startRow * ROW_HEIGHT}px)`;

  const missingPrefixes = new Set<IconSetPrefix>();
  let html = '';

  for (const item of slice) {
    const svg = renderIconifySvgSync(item.fullName, 24);
    if (!svg) missingPrefixes.add(item.prefix);
    const pressed = item.fullName === lastSelectedKey ? 'true' : 'false';
    html += `<button type="button" class="ip-cell" data-act="ip-pick" data-v="${esc(item.fullName)}" aria-pressed="${pressed}" title="${esc(item.fullName)}" aria-label="${esc(item.name)}">${svg || '<span class="ip-dot"></span>'}</button>`;
  }

  grid.innerHTML = html;

  if (missingPrefixes.size > 0) {
    void ensureIconSetsLoaded(Array.from(missingPrefixes)).then((loadedNew) => {
      if (loadedNew && document.getElementById('ip-vgrid') === grid) {
        renderVirtualRows();
      }
    });
  }
}

/* ---------- 1:1 Image Cropper (128x128 px) ---------- */
export function renderIconCropSheet(_m: IconCropModal): string {
  return `
    <div class="sh-head">
      <div class="sh-t">Potong ikon (1:1)</div>
      <button type="button" class="icon-btn" data-act="crop-cancel" aria-label="Batal">${I.x}</button>
    </div>
    <p class="hint" style="margin-top:4px">Geser gambar dan atur pembesaran untuk memilih bagian persegi. Hasil akan diubah ke 128×128 px.</p>
    <div class="crop-wrap">
      <canvas id="crop-canvas" width="248" height="248"></canvas>
    </div>
    <div class="crop-controls">
      <span class="lab">Zoom</span>
      <input id="crop-zoom" type="range" min="1" max="4" step="0.05" value="${crop.zoom}">
    </div>
    <div class="btns">
      <button type="button" class="btn sec" data-act="crop-cancel">Batal</button>
      <button type="button" class="btn cta" data-act="crop-apply">Simpan 128×128</button>
    </div>
  `;
}

function clampCropOffsets(): void {
  if (!crop.img) return;
  const img = crop.img;
  const S = crop.canvasSize;
  const baseScale = Math.max(S / img.width, S / img.height);
  const drawW = img.width * baseScale * crop.zoom;
  const drawH = img.height * baseScale * crop.zoom;
  const maxX = Math.max(0, (drawW - S) / 2);
  const maxY = Math.max(0, (drawH - S) / 2);
  crop.offsetX = Math.max(-maxX, Math.min(maxX, crop.offsetX));
  crop.offsetY = Math.max(-maxY, Math.min(maxY, crop.offsetY));
}

function drawCropCanvas(): void {
  const canvas = document.getElementById('crop-canvas') as HTMLCanvasElement | null;
  if (!canvas || !crop.img) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const S = crop.canvasSize;
  const img = crop.img;
  const baseScale = Math.max(S / img.width, S / img.height);
  const drawW = img.width * baseScale * crop.zoom;
  const drawH = img.height * baseScale * crop.zoom;
  clampCropOffsets();

  const dx = (S - drawW) / 2 + crop.offsetX;
  const dy = (S - drawH) / 2 + crop.offsetY;

  ctx.clearRect(0, 0, S, S);
  ctx.drawImage(img, dx, dy, drawW, drawH);

  // Panduan lingkaran tipis di atas kotak 1:1
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, S / 2 - 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function mountIconCropper(m: IconCropModal): void {
  const canvas = document.getElementById('crop-canvas') as HTMLCanvasElement | null;
  const zoomInput = document.getElementById('crop-zoom') as HTMLInputElement | null;
  if (!canvas) return;

  if (crop.sourceUrl !== m.sourceDataUrl || !crop.img) {
    crop.sourceUrl = m.sourceDataUrl;
    crop.zoom = 1;
    crop.offsetX = 0;
    crop.offsetY = 0;
    const img = new Image();
    img.onload = () => {
      crop.img = img;
      drawCropCanvas();
    };
    img.src = m.sourceDataUrl;
  } else {
    drawCropCanvas();
  }

  if (zoomInput) {
    zoomInput.value = String(crop.zoom);
    zoomInput.oninput = () => {
      crop.zoom = Number(zoomInput.value) || 1;
      drawCropCanvas();
    };
  }

  canvas.onpointerdown = (e) => {
    crop.dragging = true;
    crop.startX = e.clientX;
    crop.startY = e.clientY;
    crop.startOffsetX = crop.offsetX;
    crop.startOffsetY = crop.offsetY;
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!crop.dragging) return;
    crop.offsetX = crop.startOffsetX + (e.clientX - crop.startX);
    crop.offsetY = crop.startOffsetY + (e.clientY - crop.startY);
    drawCropCanvas();
  };
  canvas.onpointerup = (e) => {
    crop.dragging = false;
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };
  canvas.onpointercancel = () => {
    crop.dragging = false;
  };
}

export function exportCropped128DataUrl(): string | null {
  if (!crop.img) return null;
  const img = crop.img;
  const S = crop.canvasSize;
  const outSize = 128;
  const out = document.createElement('canvas');
  out.width = outSize;
  out.height = outSize;
  const ctx = out.getContext('2d');
  if (!ctx) return null;

  const baseScale = Math.max(S / img.width, S / img.height);
  const drawW = img.width * baseScale * crop.zoom;
  const drawH = img.height * baseScale * crop.zoom;
  clampCropOffsets();
  const dx = (S - drawW) / 2 + crop.offsetX;
  const dy = (S - drawH) / 2 + crop.offsetY;

  const ratio = outSize / S;
  ctx.drawImage(img, dx * ratio, dy * ratio, drawW * ratio, drawH * ratio);
  return out.toDataURL('image/png');
}
