import {
  INTRO_CONFIG,
  type IntroPlaybackVariant,
  type IntroSpeed,
} from './intro.config.ts';
import { buildIntroMarkup } from './introArtwork.ts';
import { playIntroSequence, type IntroController } from './introPlayer.ts';

function buildPreviewRiwayatMock(): string {
  return `
    <div class="intro-preview-riwayat" data-intro-preview-riwayat aria-hidden="true">
      <div class="ipr-top">
        <span class="ipr-brand">MYNEY</span>
        <div class="ipr-title">Riwayat</div>
      </div>
      <div class="ipr-summary">
        <div><span>Pengeluaran</span><b>Rp 45.464</b></div>
        <div><span>Pemasukan</span><b>Rp 50.000</b></div>
        <div><span>Saldo</span><b>+Rp 4.536</b></div>
      </div>
      <div class="ipr-card">
        <div class="ipr-row"><span>Gaji</span><b class="in">+Rp 50.000</b></div>
        <div class="ipr-row"><span>Belanja</span><b class="out">-Rp 45.464</b></div>
      </div>
    </div>
  `;
}

export function isIntroPreviewRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.pathname === '/intro-preview' ||
    window.location.pathname.endsWith('/intro-preview') ||
    window.location.hash === '#/intro-preview'
  );
}

/**
 * Rute pratinjau tersembunyi (/intro-preview) dengan tombol Ulangi dan penggeser kecepatan (0,25x, 0,5x, 1x).
 */
export function mountIntroPreviewStudio(
  root: HTMLElement,
  options: {
    isDarkTheme: boolean;
    onExitPreview: () => void;
  }
): () => void {
  let variant: IntroPlaybackVariant = 'full';
  let speed: IntroSpeed = 1;
  let controller: IntroController | null = null;
  let disposed = false;

  const speeds: IntroSpeed[] = [0.25, 0.5, 1];

  const fmtDur1 = (ms: number): string => (ms / 1000).toFixed(1).replace('.', ',');
  const fmtDur2 = (ms: number): string => (ms / 1000).toFixed(2).replace('.', ',');

  root.innerHTML = `
    <div class="intro-preview-shell">
      <div class="intro-preview-viewport" data-ip-viewport></div>
      <div class="intro-preview-dock" role="region" aria-label="Kontrol pratinjau intro">
        <div class="ipd-status">
          <span class="ipd-phase" data-ip-phase>Memuat...</span>
          <span class="ipd-time" data-ip-time>0,00 / ${fmtDur2(INTRO_CONFIG.full.totalDurationMs)} dtk</span>
        </div>
        <div class="ipd-variants" role="tablist" aria-label="Mode intro">
          <button type="button" class="ipd-pill" data-ip-variant="full" aria-pressed="true">Penuh (${fmtDur1(INTRO_CONFIG.full.totalDurationMs)} dtk)</button>
          <button type="button" class="ipd-pill" data-ip-variant="short" aria-pressed="false">Singkat (${fmtDur1(INTRO_CONFIG.short.totalDurationMs)} dtk)</button>
          <button type="button" class="ipd-pill" data-ip-variant="reduced" aria-pressed="false">Reduced (${fmtDur1(INTRO_CONFIG.reduced.totalDurationMs)} dtk)</button>
        </div>
        <div class="ipd-speed-row">
          <label class="ipd-speed-lab" for="ipd-speed-range">Kecepatan</label>
          <input
            id="ipd-speed-range"
            class="ipd-range"
            type="range"
            min="0"
            max="2"
            step="1"
            value="2"
            data-ip-range
            aria-label="Kecepatan animasi"
          />
          <div class="ipd-speed-ticks">
            <button type="button" data-ip-speed="0.25" aria-pressed="false">0,25x</button>
            <button type="button" data-ip-speed="0.5" aria-pressed="false">0,5x</button>
            <button type="button" data-ip-speed="1" aria-pressed="true">1x</button>
          </div>
        </div>
        <div class="ipd-actions">
          <button type="button" class="btn sm" data-ip-replay>Ulangi</button>
          <button type="button" class="btn sm sec" data-ip-exit>Ke Aplikasi</button>
        </div>
      </div>
    </div>
  `;

  const viewportEl = root.querySelector<HTMLElement>('[data-ip-viewport]')!;
  const phaseEl = root.querySelector<HTMLElement>('[data-ip-phase]')!;
  const timeEl = root.querySelector<HTMLElement>('[data-ip-time]')!;
  const rangeEl = root.querySelector<HTMLInputElement>('[data-ip-range]')!;

  function updateControlsUi(): void {
    root.querySelectorAll<HTMLButtonElement>('[data-ip-variant]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.ipVariant === variant));
    });
    root.querySelectorAll<HTMLButtonElement>('[data-ip-speed]').forEach((b) => {
      b.setAttribute('aria-pressed', String(Number(b.dataset.ipSpeed) === speed));
    });
    const idx = speeds.indexOf(speed);
    if (idx >= 0) rangeEl.value = String(idx);
  }

  function startRun(): void {
    if (disposed) return;
    controller?.destroy();
    viewportEl.innerHTML = buildIntroMarkup({ preview: true });
    const stageEl = viewportEl.querySelector<HTMLElement>('[data-intro-stage]')!;
    stageEl.insertAdjacentHTML('beforeend', buildPreviewRiwayatMock());

    controller = playIntroSequence({
      stageEl,
      variant,
      speed,
      isDarkTheme: options.isDarkTheme,
      allowTapToSkip: false,
      onProgress(info) {
        const curSec = (info.elapsedMs / 1000).toFixed(2).replace('.', ',');
        const totSec = (info.totalMs / 1000).toFixed(2).replace('.', ',');
        phaseEl.textContent = info.phaseLabel;
        timeEl.textContent = `${curSec} / ${totSec} dtk`;
      },
      onComplete() {
        phaseEl.textContent = 'Selesai';
      },
    });
  }

  const onRootClick = (e: Event): void => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const varBtn = target.closest<HTMLElement>('[data-ip-variant]');
    if (varBtn) {
      const next = varBtn.dataset.ipVariant as IntroPlaybackVariant | undefined;
      if (next === 'full' || next === 'short' || next === 'reduced') {
        variant = next;
        updateControlsUi();
        startRun();
      }
      return;
    }
    const spdBtn = target.closest<HTMLElement>('[data-ip-speed]');
    if (spdBtn) {
      const val = Number(spdBtn.dataset.ipSpeed) as IntroSpeed;
      if (speeds.includes(val)) {
        speed = val;
        updateControlsUi();
        controller?.setSpeed(speed);
      }
      return;
    }
    if (target.closest('[data-ip-replay]')) {
      startRun();
      return;
    }
    if (target.closest('[data-ip-exit]')) {
      options.onExitPreview();
    }
  };

  const onRangeInput = (): void => {
    const idx = Math.max(0, Math.min(2, Number(rangeEl.value) || 0));
    speed = speeds[idx];
    updateControlsUi();
    controller?.setSpeed(speed);
  };

  root.addEventListener('click', onRootClick);
  rangeEl.addEventListener('input', onRangeInput);

  updateControlsUi();
  startRun();

  // Pastikan total durasi terbaca dari INTRO_CONFIG
  void INTRO_CONFIG;

  return () => {
    disposed = true;
    controller?.destroy();
    root.removeEventListener('click', onRootClick);
    rangeEl.removeEventListener('input', onRangeInput);
    root.innerHTML = '';
  };
}
