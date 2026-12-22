import type { IntroMode } from '../../types/models.ts';

export type IntroPlaybackVariant = 'full' | 'short' | 'reduced';
export type IntroSpeed = 0.25 | 0.5 | 1;

export interface IntroCoinSpec {
  id: string;
  startMs: number;
  fallMs: number;
  impactMs: number;
  /** Offset horizontal awal dan saat mendarat di mulut dompet (dalam unit viewBox 200x200) */
  startX: number;
  landX: number;
  startY: number;
  lipY: number;
  pocketY: number;
  rotateStartDeg: number;
  rotateEndDeg: number;
  leafScaleAfter: number;
  leafTiltDeg: number;
}

export const INTRO_CONFIG = {
  brandName: 'Myney',
  tagline: 'Catat. Pantau. Hemat.',

  colors: {
    /** Warna latar persis dari native splash (colors.xml -> myney_sage) */
    background: '#3F765F',
    walletFill: '#F7FAF7',
    walletShadow: 'rgba(14, 38, 28, 0.22)',
    walletCardLine: '#AED8C4',
    leafFill: '#C2E2D2',
    leafVein: '#3F765F',
    claspDot: '#9FD0B9',
    coinBody: '#F2CA5E',
    coinRim: '#D6A432',
    coinShine: '#FFF5CA',
    rippleStroke: 'rgba(220, 238, 229, 0.45)',
    revealMintLight: '#CDE4D8',
    revealMintDark: '#244638',
    textMain: '#FFFFFF',
    textTagline: 'rgba(232, 245, 238, 0.86)',
  },

  sizing: {
    /** Ukuran awal (0,00-0,15 dtk) mendekati ikon splash native (~15% lebar layar), lalu membesar ke ~30% */
    startScale: 0.51,
    endScale: 1.0,
    /** Pergeseran vertikal ke atas agar memberi ruang untuk judul dan tagline */
    liftOffsetPx: -34,
    /** Skala awal daun di 0,00 dtk sebelum koin masuk; naik ~10% per koin hingga 1.0 */
    leafInitialScale: 0.74,
    leafAfterFirstLiftScale: 0.76,
    /** Geser ke atas untuk halaman Riwayat saat transisi reveal */
    riwayatSlidePx: 16,
  },

  easings: {
    easeOut: 'cubic-bezier(0.22, 1, 0.36, 1)',
    easeInOut: 'cubic-bezier(0.42, 0, 0.2, 1)',
    easeIn: 'cubic-bezier(0.55, 0.06, 0.68, 0.19)',
    springOvershoot: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
    letterSpring: 'cubic-bezier(0.26, 1.48, 0.52, 1)',
    claspSnap: 'cubic-bezier(0.2, 1.35, 0.45, 1)',
  },

  full: {
    totalDurationMs: 4200,
    handoffHoldEndMs: 200,
    iconExpandStartMs: 200,
    iconExpandEndMs: 750,
    leafLiftStartMs: 240,
    leafLiftEndMs: 700,
    coinDurationMs: 460,
    rippleDurationMs: 600,
    coins: [
      {
        id: 'coin-1',
        startMs: 650,
        fallMs: 270,
        impactMs: 900,
        startX: -38,
        landX: -28,
        startY: -126,
        lipY: -6,
        pocketY: 24,
        rotateStartDeg: -22,
        rotateEndDeg: 8,
        leafScaleAfter: 0.84,
        leafTiltDeg: -6,
      },
      {
        id: 'coin-2',
        startMs: 1090, // +440 ms
        fallMs: 270,
        impactMs: 1340,
        startX: 38,
        landX: 28,
        startY: -132,
        lipY: -6,
        pocketY: 24,
        rotateStartDeg: 22,
        rotateEndDeg: -10,
        leafScaleAfter: 0.92,
        leafTiltDeg: 6.5,
      },
      {
        id: 'coin-3',
        startMs: 1550, // +460 ms (variasi alami)
        fallMs: 270,
        impactMs: 1800,
        startX: -8,
        landX: 0,
        startY: -136,
        lipY: -2,
        pocketY: 28,
        rotateStartDeg: -14,
        rotateEndDeg: 4,
        leafScaleAfter: 1.0,
        leafTiltDeg: -4.5,
      },
    ] satisfies IntroCoinSpec[],
    claspStartMs: 2150,
    claspEndMs: 2650,
    sheenStartMs: 2220,
    sheenEndMs: 2680,
    textStartMs: 2450,
    letterStaggerMs: 65,
    letterDurationMs: 420,
    taglineStartMs: 2820,
    taglineEndMs: 3250,
    revealStartMs: 3500,
    revealCircleExpandEndMs: 3860,
    revealEndMs: 4200,
  },

  short: {
    totalDurationMs: 2000,
    coinDurationMs: 440,
    rippleDurationMs: 520,
    coin: {
      id: 'coin-short',
      startMs: 140,
      fallMs: 260,
      impactMs: 390,
      startX: 6,
      landX: 2,
      startY: -122,
      lipY: -8,
      pocketY: 20,
      rotateStartDeg: 14,
      rotateEndDeg: -6,
      leafScaleAfter: 1.0,
      leafTiltDeg: -5,
    } satisfies IntroCoinSpec,
    claspStartMs: 720,
    claspEndMs: 1050,
    sheenStartMs: 770,
    sheenEndMs: 1090,
    textStartMs: 860,
    letterStaggerMs: 52,
    letterDurationMs: 340,
    taglineStartMs: 1120,
    taglineEndMs: 1420,
    revealStartMs: 1520,
    revealCircleExpandEndMs: 1760,
    revealEndMs: 2000,
  },

  reduced: {
    totalDurationMs: 900,
    fadeInEndMs: 520,
    revealStartMs: 640,
    revealEndMs: 900,
  },

  skipTransitionMs: 240,
} as const;

export function resolveIntroPlaybackVariant(params: {
  explicitMode: IntroMode | null;
  introSeen: boolean;
  prefersReducedMotion: boolean;
}): IntroPlaybackVariant | 'off' {
  if (params.explicitMode === 'off') return 'off';
  if (params.prefersReducedMotion) return 'reduced';
  if (params.explicitMode === 'full') return 'full';
  if (params.explicitMode === 'short') return 'short';
  return params.introSeen ? 'short' : 'full';
}

export function prefersReducedMotionNow(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}
