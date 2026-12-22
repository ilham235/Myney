import { esc } from '../logic/format.ts';
import type { ReportTab, TabId } from '../types/models.ts';
import { I } from './icons.ts';

export interface TourStepDef {
  tab: TabId;
  repTab?: ReportTab;
  selector: string;
  title: string;
  desc: string;
}

export const TOUR_STEPS: TourStepDef[] = [
  {
    tab: 'riwayat',
    selector: '.hist-sum-bar',
    title: 'Periode & Ringkasan Riwayat',
    desc: 'Ketuk kotak periode untuk memilih harian, mingguan, bulanan, tahunan, atau rentang tanggal khusus, serta pantau total pengeluaran, pemasukan, dan saldo.',
  },
  {
    tab: 'riwayat',
    selector: '.top-hist-bar .acts',
    title: 'Pencarian & Kalender',
    desc: 'Cari transaksi tertentu lewat ikon kaca pembesar, atau buka kalender untuk melihat ringkasan keluar-masuk uang per tanggal.',
  },
  {
    tab: 'grafik',
    selector: '.grafik-top',
    title: 'Grafik Pengeluaran & Pemasukan',
    desc: 'Beralih antara Pengeluaran dan Pemasukan, lalu pilih rentang Pekan, Bulan, Tahun, atau Periode untuk melihat grafik donat per kategori.',
  },
  {
    tab: 'tambah',
    selector: '.add-tabs',
    title: 'Catat Pengeluaran, Pemasukan & Transfer',
    desc: 'Pilih jenis pencatatan di atas. Untuk Pengeluaran/Pemasukan, ketuk kategori terlebih dahulu agar numpad kalkulator muncul.',
  },
  {
    tab: 'laporan',
    repTab: 'analisis',
    selector: '[data-act="budget"]',
    title: 'Analisis & Anggaran Bulanan',
    desc: 'Bandingkan arus kas bulan ini dengan bulan lalu dan atur batas anggaran bulanan agar pengeluaran tetap terkontrol.',
  },
  {
    tab: 'laporan',
    repTab: 'rekening',
    selector: '.card.hero',
    title: 'Total Saldo & Rekening',
    desc: 'Pantau gabungan saldo seluruh dompet (Tunai, Bank, E-wallet) dan kelola atau tambah rekening baru di halaman ini.',
  },
  {
    tab: 'saya',
    selector: '[data-act="backup"]',
    title: 'Cadangkan Data Offline (.json)',
    desc: 'Semua data tersimpan 100% offline di HP Anda. Gunakan Cadangkan data sebelum pindah perangkat atau update APK.',
  },
];

export function renderTourMarkup(step: number): string {
  if (step <= 0) {
    return `<div class="tour-offer-backdrop">
      <div class="dialog tut-dialog" role="dialog" aria-modal="true" aria-label="Selamat datang di Myney">
        <div class="tut-wrap">
          <div class="tut-ico">${I.doc}</div>
          <div class="sh-t" style="text-align:center">Selamat datang di Myney</div>
          <p class="hint" style="text-align:center;margin:8px 0 18px">Pencatat keuangan pribadi 100% offline di perangkat Anda. Mau ikuti tur singkat langsung ke setiap fitur aplikasinya?</p>
          <div class="btns" style="margin-top:0">
            <button type="button" class="btn sec" data-act="tut-exit">Keluar</button>
            <button type="button" class="btn cta" data-act="tut-next">Ikuti Tur</button>
          </div>
        </div>
      </div>
    </div>`;
  }

  const total = TOUR_STEPS.length;
  const idx = Math.max(1, Math.min(total, step));
  const item = TOUR_STEPS[idx - 1];
  const isLast = idx >= total;
  const dots = TOUR_STEPS.map(
    (_, i) => `<span class="tut-dot${i + 1 === idx ? ' is-act' : ''}"></span>`
  ).join('');

  return `<div class="tour-overlay" role="dialog" aria-modal="true" aria-label="${esc(item.title)}">
    <div class="tour-spot" id="tour-spot" aria-hidden="true"></div>
    <div class="tour-card" id="tour-card">
      <div class="sh-head" style="margin-bottom:8px">
        <span class="tut-step-lbl">Tur ${idx} / ${total}</span>
        <button type="button" class="btn sm sec" data-act="tut-exit">Keluar</button>
      </div>
      <div class="tour-title">${esc(item.title)}</div>
      <p class="tour-desc">${esc(item.desc)}</p>
      <div class="tut-dots" aria-hidden="true">${dots}</div>
      <div class="btns" style="margin-top:12px">
        ${idx > 1 ? '<button type="button" class="btn sec" data-act="tut-prev">Kembali</button>' : '<button type="button" class="btn sec" data-act="tut-exit">Keluar</button>'}
        <button type="button" class="btn cta" data-act="${isLast ? 'tut-exit' : 'tut-next'}">${isLast ? 'Selesai' : 'Lanjut'}</button>
      </div>
    </div>
  </div>`;
}

export function positionTourSpotlight(root: HTMLElement, step: number): void {
  if (step <= 0) return;
  const def = TOUR_STEPS[Math.max(0, Math.min(TOUR_STEPS.length - 1, step - 1))];
  const spot = root.querySelector<HTMLElement>('#tour-spot');
  const card = root.querySelector<HTMLElement>('#tour-card');
  if (!spot || !card) return;

  const target = document.querySelector<HTMLElement>(def.selector);
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pad = 6;

  if (!target) {
    spot.style.opacity = '0';
    card.style.left = '16px';
    card.style.right = '16px';
    card.style.top = `${Math.max(24, Math.round(vh / 2 - 110))}px`;
    return;
  }

  target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const r = target.getBoundingClientRect();
  const top = Math.max(8, Math.round(r.top - pad));
  const left = Math.max(8, Math.round(r.left - pad));
  const width = Math.min(vw - 16, Math.round(r.width + pad * 2));
  const height = Math.min(vh - 16, Math.round(r.height + pad * 2));

  spot.style.opacity = '1';
  spot.style.top = `${top}px`;
  spot.style.left = `${left}px`;
  spot.style.width = `${width}px`;
  spot.style.height = `${height}px`;

  const cardHeight = card.offsetHeight || 200;
  const spaceBelow = vh - (top + height) - 16;
  const placeBelow = spaceBelow >= cardHeight || top < vh * 0.45;
  const cardTop = placeBelow
    ? Math.min(vh - cardHeight - 16, top + height + 14)
    : Math.max(16, top - cardHeight - 14);

  card.style.top = `${Math.round(cardTop)}px`;
  card.style.left = '16px';
  card.style.right = '16px';
}
