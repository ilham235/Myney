import type { CategoryBreakdownRow, ChartBucket } from '../logic/finance.ts';
import { cmp, esc } from '../logic/format.ts';

export function barSvg(bk: ChartBucket[], colors: string[]): string {
  const W = 340;
  const H = 170;
  const L = 38;
  const B = 22;
  const T = 10;
  const R = 4;
  const iw = W - L - R;
  const ih = H - T - B;
  const n = Math.max(bk.length, 1);
  const ns = Math.max(colors.length, 1);
  let max = 0;

  for (const b of bk) {
    for (const v of b.vals) {
      if (v > max) max = v;
    }
  }
  if (!max) max = 1;

  const bw = iw / n;
  const gw = Math.min(bw * 0.7, 26 * ns);
  const w = gw / ns;
  const k = Math.max(1, Math.ceil(n / 8));

  let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Grafik batang">`;
  for (const f of [0, 0.5, 1]) {
    const y = T + ih - ih * f;
    s += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" class="gl"/><text x="${L - 6}" y="${y + 3}" text-anchor="end" class="ax">${f ? cmp(max * f) : '0'}</text>`;
  }

  bk.forEach((b, i) => {
    const x0 = L + bw * i + (bw - gw) / 2;
    b.vals.forEach((v, j) => {
      const h = (ih * v) / max;
      if (h > 0) {
        const barW = Math.max(w - 1, 1);
        const rx = Math.min(6, barW / 2, h / 2).toFixed(1);
        s += `<rect x="${(x0 + w * j).toFixed(1)}" y="${(T + ih - h).toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx}" style="fill:${colors[j]}"/>`;
      }
    });
    if (i % k === 0) {
      s += `<text x="${(L + bw * i + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="ax">${esc(b.label)}</text>`;
    }
  });

  return `${s}</svg>`;
}

export function donutSvg(rows: CategoryBreakdownRow[], total: number): string {
  let cum = 0;
  const m = rows.length > 1 ? 0.9 : 0;
  let s =
    '<svg viewBox="0 0 42 42" role="img" aria-label="Diagram lingkaran per kategori"><circle cx="21" cy="21" r="15.915" fill="none" stroke-width="5.5" style="stroke:var(--surface-2)"/>';

  rows.forEach((r, i) => {
    const p = total > 0 ? (r.v / total) * 100 : 0;
    s += `<circle cx="21" cy="21" r="15.915" fill="none" stroke-width="5.5" style="stroke:var(--c${(i % 8) + 1})" stroke-dasharray="${Math.max(p - m, 0.01).toFixed(2)} ${(100 - p + m).toFixed(2)}" stroke-dashoffset="${(25 - cum).toFixed(2)}"/>`;
    cum += p;
  });

  return `${s}</svg>`;
}
