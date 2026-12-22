import {
  INTRO_CONFIG,
  type IntroCoinSpec,
  type IntroPlaybackVariant,
  type IntroSpeed,
} from './intro.config.ts';

export interface IntroPhaseInfo {
  elapsedMs: number;
  totalMs: number;
  phaseLabel: string;
}

export interface IntroPlayOptions {
  stageEl: HTMLElement;
  variant: IntroPlaybackVariant;
  speed?: IntroSpeed;
  /** Elemen halaman Riwayat (#app) untuk efek circular reveal */
  targetAppEl?: HTMLElement | null;
  /** Menunggu kesiapan database/render awal sebelum masuk ke Riwayat */
  dataReadyPromise?: Promise<void>;
  /** Apakah mode gelap sedang aktif untuk warna lingkaran reveal */
  isDarkTheme?: boolean;
  /** Dapat dilewati dengan ketuk layar (true saat startup, false pada studio preview) */
  allowTapToSkip?: boolean;
  /** Dipanggil sekali ketika kancing dompet menutup */
  onClaspSnap?: () => void;
  /** Callback progres (dipakai oleh /intro-preview) */
  onProgress?: (info: IntroPhaseInfo) => void;
  /** Dipanggil setelah seluruh transisi selesai */
  onComplete?: () => void;
}

export interface IntroController {
  setSpeed: (speed: IntroSpeed) => void;
  skip: () => void;
  destroy: () => void;
}

function phaseNameFor(variant: IntroPlaybackVariant, ms: number): string {
  if (variant === 'reduced') {
    return ms < INTRO_CONFIG.reduced.revealStartMs ? 'Memudar masuk' : 'Masuk ke Riwayat';
  }
  if (variant === 'short') {
    const s = INTRO_CONFIG.short;
    if (ms < s.claspStartMs) return 'Koin masuk';
    if (ms < s.textStartMs) return 'Kancing & kilau';
    if (ms < s.revealStartMs) return 'Nama & tagline';
    return 'Circular reveal';
  }
  const f = INTRO_CONFIG.full;
  if (ms < f.handoffHoldEndMs) return 'Serah terima splash';
  if (ms < f.coins[0].startMs) return 'Dompet membesar & daun terangkat';
  if (ms < f.claspStartMs) return 'Tiga koin masuk';
  if (ms < f.textStartMs) return 'Gesper menutup & kilau';
  if (ms < f.revealStartMs) return 'Teks Myney & tagline';
  return 'Circular reveal';
}

function animateCoin(
  el: HTMLElement | SVGElement | null,
  spec: IntroCoinSpec,
  coinDurationMs: number,
  easingFall: string,
  easingOut: string
): Animation | null {
  return safeAnimate(
    el,
    [
      {
        opacity: 0,
        transform: `translate(${spec.startX}px, ${spec.startY}px) rotate(${spec.rotateStartDeg}deg) scale(0.92)`,
        offset: 0,
      },
      {
        opacity: 1,
        transform: `translate(${spec.startX * 0.6}px, ${spec.startY * 0.55}px) rotate(${spec.rotateStartDeg * 0.4}deg) scale(1)`,
        offset: 0.2,
        easing: easingFall,
      },
      {
        opacity: 1,
        transform: `translate(${spec.landX}px, ${spec.lipY}px) rotate(${spec.rotateEndDeg}deg) scale(1.04, 0.94)`,
        offset: 0.54, // Pantulan tipis di bibir dompet
        easing: easingOut,
      },
      {
        opacity: 1,
        transform: `translate(${spec.landX}px, ${spec.lipY - 9}px) rotate(${spec.rotateEndDeg * 0.5}deg) scale(0.98, 1.03)`,
        offset: 0.72,
      },
      {
        opacity: 0,
        transform: `translate(${spec.landX * 0.4}px, ${spec.pocketY}px) rotate(0deg) scale(0.86)`,
        offset: 1,
      },
    ],
    {
      duration: coinDurationMs,
      delay: spec.startMs,
      fill: 'both',
      easing: 'linear',
    }
  );
}

function animateRipple(
  el: HTMLElement | SVGElement | null,
  impactMs: number,
  rippleDurationMs: number,
  easingOut: string
): Animation | null {
  return safeAnimate(
    el,
    [
      { opacity: 0, transform: 'scale(0.86)', offset: 0 },
      { opacity: 0.72, transform: 'scale(1.06)', offset: 0.18 },
      { opacity: 0, transform: 'scale(1.62)', offset: 1 },
    ],
    {
      duration: rippleDurationMs,
      delay: impactMs,
      fill: 'both',
      easing: easingOut,
    }
  );
}

function safeAnimate(
  el: HTMLElement | SVGElement | null | undefined,
  keyframes: Keyframe[] | PropertyIndexedKeyframes,
  options: KeyframeAnimationOptions
): Animation | null {
  if (!el || typeof el.animate !== 'function') return null;
  try {
    return el.animate(keyframes, options);
  } catch {
    return null;
  }
}

export function playIntroSequence(options: IntroPlayOptions): IntroController {
  const { stageEl, variant } = options;
  let speed: IntroSpeed = options.speed ?? 1;
  let destroyed = false;
  let finished = false;
  let skipping = false;
  let waitingDataForReveal = false;
  let claspTriggered = false;
  let revealStarted = false;
  let dataReady = !options.dataReadyPromise;
  let rafId = 0;
  let revealFallbackTimer: number | null = null;
  let dataWaitTimer: number | null = null;
  let lastNow = performance.now();
  let virtualMs = 0;

  const animations: Animation[] = [];
  const revealAnimations: Animation[] = [];

  const logoEl = stageEl.querySelector<HTMLElement>('[data-intro-logo]');
  const centerEl = stageEl.querySelector<HTMLElement>('.intro-center');
  const walletEl = stageEl.querySelector<SVGGElement>('[data-intro-wallet]');
  const leafEl = stageEl.querySelector<SVGGElement>('[data-intro-leaf]');
  const claspEl = stageEl.querySelector<SVGGElement>('[data-intro-clasp]');
  const sheenEl = stageEl.querySelector<SVGGElement>('[data-intro-sheen]');
  const taglineEl = stageEl.querySelector<HTMLElement>('[data-intro-tagline]');
  const letters = Array.from(
    stageEl.querySelectorAll<HTMLElement>('[data-intro-letter]')
  );
  const revealCircleEl = stageEl.querySelector<HTMLElement>(
    '[data-intro-reveal-circle]'
  );

  const register = (anim: Animation | null | undefined): void => {
    if (!anim) return;
    anim.playbackRate = speed;
    animations.push(anim);
  };

  const releaseWaitingDataForReveal = (): void => {
    if (dataWaitTimer !== null) {
      window.clearTimeout(dataWaitTimer);
      dataWaitTimer = null;
    }
    dataReady = true;
    if (waitingDataForReveal && !destroyed && !finished) {
      waitingDataForReveal = false;
      animations.forEach((a) => {
        try {
          a.play();
        } catch {
          // ignore
        }
      });
      if (!revealStarted) {
        startRevealSequence(skipping ? INTRO_CONFIG.skipTransitionMs : undefined);
      }
    }
  };

  if (options.dataReadyPromise) {
    // Baik resolve maupun reject harus melepaskan reveal agar intro tidak pernah macet di logo
    void options.dataReadyPromise.then(
      releaseWaitingDataForReveal,
      releaseWaitingDataForReveal
    );
  }

  const totalMs =
    variant === 'full'
      ? INTRO_CONFIG.full.totalDurationMs
      : variant === 'short'
        ? INTRO_CONFIG.short.totalDurationMs
        : INTRO_CONFIG.reduced.totalDurationMs;

  const revealStartMs =
    variant === 'full'
      ? INTRO_CONFIG.full.revealStartMs
      : variant === 'short'
        ? INTRO_CONFIG.short.revealStartMs
        : INTRO_CONFIG.reduced.revealStartMs;

  const claspTriggerMs =
    variant === 'full'
      ? INTRO_CONFIG.full.claspStartMs + 90
      : variant === 'short'
        ? INTRO_CONFIG.short.claspStartMs + 70
        : -1;

  const resolveRevealMintColor = (): string => {
    const docTheme = document.documentElement.getAttribute('data-theme');
    const isDark =
      docTheme === 'dark'
        ? true
        : docTheme === 'light'
          ? false
          : Boolean(options.isDarkTheme);
    return isDark
      ? INTRO_CONFIG.colors.revealMintDark
      : INTRO_CONFIG.colors.revealMintLight;
  };

  // Konfigurasi animasi per varian
  if (variant === 'reduced') {
    if (logoEl) {
      register(
        logoEl.animate(
          [
            { opacity: 0, transform: `translateY(${INTRO_CONFIG.sizing.liftOffsetPx}px) scale(1)` },
            { opacity: 1, transform: `translateY(${INTRO_CONFIG.sizing.liftOffsetPx}px) scale(1)` },
          ],
          {
            duration: INTRO_CONFIG.reduced.fadeInEndMs,
            fill: 'both',
            easing: INTRO_CONFIG.easings.easeOut,
          }
        )
      );
    }
    if (leafEl) {
      leafEl.style.transform = 'translateY(-3px) scale(1)';
    }
    if (claspEl) {
      claspEl.style.transform = 'translateX(0px)';
    }
    letters.forEach((l) => {
      register(
        l.animate(
          [
            { opacity: 0, transform: 'translateY(0px)' },
            { opacity: 1, transform: 'translateY(0px)' },
          ],
          {
            duration: INTRO_CONFIG.reduced.fadeInEndMs,
            fill: 'both',
            easing: INTRO_CONFIG.easings.easeOut,
          }
        )
      );
    });
    if (taglineEl) {
      register(
        taglineEl.animate(
          [
            { opacity: 0, transform: 'translateY(0px)' },
            { opacity: 1, transform: 'translateY(0px)' },
          ],
          {
            duration: INTRO_CONFIG.reduced.fadeInEndMs,
            delay: 80,
            fill: 'both',
            easing: INTRO_CONFIG.easings.easeOut,
          }
        )
      );
    }
  } else if (variant === 'full') {
    const cfg = INTRO_CONFIG.full;
    const { startScale, endScale, liftOffsetPx, leafInitialScale, leafAfterFirstLiftScale } =
      INTRO_CONFIG.sizing;

    // 1. Serah terima & membesar dengan kurva spring (0,00-0,55 dtk)
    if (logoEl) {
      register(
        logoEl.animate(
          [
            { transform: `translateY(0px) scale(${startScale})`, offset: 0 },
            {
              transform: `translateY(0px) scale(${startScale})`,
              offset: cfg.handoffHoldEndMs / cfg.iconExpandEndMs,
              easing: INTRO_CONFIG.easings.easeOut,
            },
            {
              transform: `translateY(${liftOffsetPx * 1.12}px) scale(${endScale * 1.07})`,
              offset: 0.72,
              easing: INTRO_CONFIG.easings.easeInOut,
            },
            {
              transform: `translateY(${liftOffsetPx * 0.96}px) scale(${endScale * 0.98})`,
              offset: 0.88,
            },
            {
              transform: `translateY(${liftOffsetPx}px) scale(${endScale})`,
              offset: 1,
            },
          ],
          {
            duration: cfg.iconExpandEndMs,
            fill: 'both',
            easing: 'linear',
          }
        )
      );
    }

    // 2. Daun terangkat, tumbuh ~10% per koin, bergoyang, lalu tegak sempurna
    if (leafEl) {
      const D = cfg.claspEndMs;
      const [c1, c2, c3] = cfg.coins;
      const liftPeakMs = Math.round((cfg.leafLiftStartMs + cfg.leafLiftEndMs) * 0.5);
      register(
        leafEl.animate(
          [
            { transform: `translateY(0px) scale(${leafInitialScale}) rotate(0deg)`, offset: 0 },
            { transform: `translateY(0px) scale(${leafInitialScale}) rotate(0deg)`, offset: cfg.leafLiftStartMs / D },
            { transform: `translateY(-5px) scale(${leafAfterFirstLiftScale}) rotate(-6deg)`, offset: liftPeakMs / D },
            { transform: `translateY(-2px) scale(${leafAfterFirstLiftScale}) rotate(3deg)`, offset: cfg.leafLiftEndMs / D },
            { transform: `translateY(-2px) scale(${leafAfterFirstLiftScale}) rotate(0deg)`, offset: c1.impactMs / D },
            { transform: `translateY(-4px) scale(${c1.leafScaleAfter}) rotate(${c1.leafTiltDeg}deg)`, offset: (c1.impactMs + 100) / D },
            { transform: `translateY(-2px) scale(${c1.leafScaleAfter}) rotate(1.5deg)`, offset: (c2.impactMs - 60) / D },
            { transform: `translateY(-2px) scale(${c1.leafScaleAfter}) rotate(0deg)`, offset: c2.impactMs / D },
            { transform: `translateY(-5px) scale(${c2.leafScaleAfter}) rotate(${c2.leafTiltDeg}deg)`, offset: (c2.impactMs + 100) / D },
            { transform: `translateY(-2px) scale(${c2.leafScaleAfter}) rotate(-1.5deg)`, offset: (c3.impactMs - 60) / D },
            { transform: `translateY(-2px) scale(${c2.leafScaleAfter}) rotate(0deg)`, offset: c3.impactMs / D },
            { transform: `translateY(-6px) scale(${c3.leafScaleAfter}) rotate(${c3.leafTiltDeg}deg)`, offset: (c3.impactMs + 110) / D },
            { transform: `translateY(-3px) scale(${c3.leafScaleAfter}) rotate(2deg)`, offset: (cfg.claspStartMs + 60) / D },
            { transform: `translateY(-3px) scale(1) rotate(0deg)`, offset: 1 },
          ],
          {
            duration: D,
            fill: 'both',
            easing: 'linear',
          }
        )
      );
    }

    // 3. Dompet menelan (squash & stretch) tiap kali koin masuk + tutup ringan saat kancing klik
    if (walletEl) {
      const D = cfg.claspEndMs;
      const [c1, c2, c3] = cfg.coins;
      const squashFrames = (impactMs: number): Keyframe[] => [
        { transform: 'scale(1, 1)', offset: (impactMs - 15) / D },
        { transform: 'scale(1.06, 0.94)', offset: (impactMs + 75) / D },
        { transform: 'scale(0.985, 1.02)', offset: (impactMs + 175) / D },
        { transform: 'scale(1, 1)', offset: (impactMs + 280) / D },
      ];
      register(
        walletEl.animate(
          [
            { transform: 'scale(1, 1)', offset: 0 },
            ...squashFrames(c1.impactMs),
            ...squashFrames(c2.impactMs),
            ...squashFrames(c3.impactMs),
            { transform: 'scale(1, 1)', offset: cfg.claspStartMs / D },
            { transform: 'scale(0.985, 1.015)', offset: (cfg.claspStartMs + 130) / D },
            { transform: 'scale(1, 1)', offset: 1 },
          ],
          {
            duration: D,
            fill: 'both',
            easing: 'linear',
          }
        )
      );
    }

    // 4. Tiga koin jatuh + tiga riak tipis
    cfg.coins.forEach((coinSpec, idx) => {
      const coinEl = stageEl.querySelector<SVGGElement>(
        `[data-intro-coin="${coinSpec.id}"]`
      );
      register(
        animateCoin(
          coinEl,
          coinSpec,
          cfg.coinDurationMs,
          INTRO_CONFIG.easings.easeIn,
          INTRO_CONFIG.easings.easeOut
        )
      );
      const rippleEl = stageEl.querySelector<SVGCircleElement>(
        `[data-intro-ripple="${idx}"]`
      );
      register(
        animateRipple(
          rippleEl,
          coinSpec.impactMs,
          cfg.rippleDurationMs,
          INTRO_CONFIG.easings.easeOut
        )
      );
    });

    // 5. Gesper menutup dengan klik + kilau satu kali
    if (claspEl) {
      register(
        claspEl.animate(
          [
            { transform: 'translateX(6px) scale(1)', offset: 0 },
            { transform: 'translateX(6px) scale(1)', offset: cfg.claspStartMs / cfg.claspEndMs },
            {
              transform: 'translateX(-2.5px) scale(0.96, 1.03)',
              offset: (cfg.claspStartMs + 120) / cfg.claspEndMs,
              easing: INTRO_CONFIG.easings.claspSnap,
            },
            { transform: 'translateX(0px) scale(1)', offset: 1 },
          ],
          {
            duration: cfg.claspEndMs,
            fill: 'both',
            easing: 'linear',
          }
        )
      );
    }

    if (sheenEl) {
      register(
        sheenEl.animate(
          [
            { opacity: 0, transform: 'translateX(-60px)', offset: 0 },
            { opacity: 0.9, transform: 'translateX(45px)', offset: 0.35 },
            { opacity: 0, transform: 'translateX(190px)', offset: 1 },
          ],
          {
            duration: cfg.sheenEndMs - cfg.sheenStartMs,
            delay: cfg.sheenStartMs,
            fill: 'both',
            easing: INTRO_CONFIG.easings.easeInOut,
          }
        )
      );
    }

    // 6. Teks "Myney" huruf demi huruf (40 ms stagger, overshoot naik) + tagline
    letters.forEach((el, idx) => {
      register(
        el.animate(
          [
            { opacity: 0, transform: 'translateY(14px) scale(0.9)', offset: 0 },
            { opacity: 1, transform: 'translateY(-3.5px) scale(1.03)', offset: 0.65 },
            { opacity: 1, transform: 'translateY(0px) scale(1)', offset: 1 },
          ],
          {
            duration: cfg.letterDurationMs,
            delay: cfg.textStartMs + idx * cfg.letterStaggerMs,
            fill: 'both',
            easing: INTRO_CONFIG.easings.letterSpring,
          }
        )
      );
    });

    if (taglineEl) {
      register(
        taglineEl.animate(
          [
            { opacity: 0, transform: 'translateY(6px)' },
            { opacity: 1, transform: 'translateY(0px)' },
          ],
          {
            duration: cfg.taglineEndMs - cfg.taglineStartMs,
            delay: cfg.taglineStartMs,
            fill: 'both',
            easing: INTRO_CONFIG.easings.easeOut,
          }
        )
      );
    }
  } else {
    // Varian 'short' (~1,2 dtk): langsung ukuran akhir, satu koin masuk, teks muncul, transisi keluar
    const cfg = INTRO_CONFIG.short;
    const { liftOffsetPx } = INTRO_CONFIG.sizing;

    if (logoEl) {
      logoEl.style.transform = `translateY(${liftOffsetPx}px) scale(1)`;
    }

    if (leafEl) {
      const D = cfg.claspEndMs;
      const c = cfg.coin;
      register(
        leafEl.animate(
          [
            { transform: 'translateY(-2px) scale(0.86) rotate(0deg)', offset: 0 },
            { transform: 'translateY(-2px) scale(0.86) rotate(0deg)', offset: c.impactMs / D },
            { transform: `translateY(-5px) scale(1.0) rotate(${c.leafTiltDeg}deg)`, offset: (c.impactMs + 90) / D },
            { transform: 'translateY(-3px) scale(1.0) rotate(2deg)', offset: (D - 90) / D },
            { transform: 'translateY(-3px) scale(1.0) rotate(0deg)', offset: 1 },
          ],
          {
            duration: D,
            fill: 'both',
            easing: 'linear',
          }
        )
      );
    }

    if (walletEl) {
      const D = cfg.claspEndMs;
      const imp = cfg.coin.impactMs;
      register(
        walletEl.animate(
          [
            { transform: 'scale(1, 1)', offset: 0 },
            { transform: 'scale(1, 1)', offset: (imp - 10) / D },
            { transform: 'scale(1.055, 0.945)', offset: (imp + 55) / D },
            { transform: 'scale(0.985, 1.015)', offset: (imp + 135) / D },
            { transform: 'scale(1, 1)', offset: 1 },
          ],
          {
            duration: D,
            fill: 'both',
            easing: 'linear',
          }
        )
      );
    }

    const coinEl = stageEl.querySelector<SVGGElement>(
      `[data-intro-coin="coin-1"]`
    );
    register(
      animateCoin(
        coinEl,
        cfg.coin,
        cfg.coinDurationMs,
        INTRO_CONFIG.easings.easeIn,
        INTRO_CONFIG.easings.easeOut
      )
    );
    const rippleEl = stageEl.querySelector<SVGCircleElement>(
      '[data-intro-ripple="0"]'
    );
    register(
      animateRipple(
        rippleEl,
        cfg.coin.impactMs,
        cfg.rippleDurationMs,
        INTRO_CONFIG.easings.easeOut
      )
    );

    if (claspEl) {
      register(
        claspEl.animate(
          [
            { transform: 'translateX(5px) scale(1)', offset: 0 },
            { transform: 'translateX(5px) scale(1)', offset: cfg.claspStartMs / cfg.claspEndMs },
            { transform: 'translateX(-2px) scale(0.97, 1.02)', offset: (cfg.claspStartMs + 90) / cfg.claspEndMs },
            { transform: 'translateX(0px) scale(1)', offset: 1 },
          ],
          {
            duration: cfg.claspEndMs,
            fill: 'both',
            easing: 'linear',
          }
        )
      );
    }

    if (sheenEl) {
      register(
        sheenEl.animate(
          [
            { opacity: 0, transform: 'translateX(-60px)', offset: 0 },
            { opacity: 0.85, transform: 'translateX(45px)', offset: 0.35 },
            { opacity: 0, transform: 'translateX(190px)', offset: 1 },
          ],
          {
            duration: cfg.sheenEndMs - cfg.sheenStartMs,
            delay: cfg.sheenStartMs,
            fill: 'both',
            easing: INTRO_CONFIG.easings.easeInOut,
          }
        )
      );
    }

    letters.forEach((el, idx) => {
      register(
        el.animate(
          [
            { opacity: 0, transform: 'translateY(12px) scale(0.92)', offset: 0 },
            { opacity: 1, transform: 'translateY(-3px) scale(1.03)', offset: 0.65 },
            { opacity: 1, transform: 'translateY(0px) scale(1)', offset: 1 },
          ],
          {
            duration: cfg.letterDurationMs,
            delay: cfg.textStartMs + idx * cfg.letterStaggerMs,
            fill: 'both',
            easing: INTRO_CONFIG.easings.letterSpring,
          }
        )
      );
    });

    if (taglineEl) {
      register(
        taglineEl.animate(
          [
            { opacity: 0, transform: 'translateY(5px)' },
            { opacity: 1, transform: 'translateY(0px)' },
          ],
          {
            duration: cfg.taglineEndMs - cfg.taglineStartMs,
            delay: cfg.taglineStartMs,
            fill: 'both',
            easing: INTRO_CONFIG.easings.easeOut,
          }
        )
      );
    }
  }

  function finishIntro(): void {
    if (finished || destroyed) return;
    finished = true;
    window.cancelAnimationFrame(rafId);
    if (revealFallbackTimer !== null) {
      window.clearTimeout(revealFallbackTimer);
      revealFallbackTimer = null;
    }
    if (dataWaitTimer !== null) {
      window.clearTimeout(dataWaitTimer);
      dataWaitTimer = null;
    }

    const appEl = options.targetAppEl;
    if (appEl) {
      appEl.classList.remove('intro-reveal-target');
      appEl.style.clipPath = '';
      appEl.style.opacity = '';
      appEl.style.transform = '';
      appEl.style.zIndex = '';
    }
    revealAnimations.forEach((a) => {
      try {
        a.cancel();
      } catch {
        // ignore
      }
    });
    options.onProgress?.({
      elapsedMs: totalMs,
      totalMs,
      phaseLabel: 'Selesai',
    });
    options.onComplete?.();
  }

  function enterWaitingData(maxWaitMs: number): void {
    if (waitingDataForReveal || dataReady || destroyed || finished) return;
    waitingDataForReveal = true;
    animations.forEach((a) => {
      try {
        a.pause();
      } catch {
        // ignore
      }
    });
    dataWaitTimer = window.setTimeout(() => {
      releaseWaitingDataForReveal();
    }, maxWaitMs);
  }

  function startRevealSequence(fastDurationMs?: number): void {
    if (revealStarted || destroyed || finished) return;
    revealStarted = true;
    if (dataWaitTimer !== null) {
      window.clearTimeout(dataWaitTimer);
      dataWaitTimer = null;
    }

    const stageRect = stageEl.getBoundingClientRect();
    const stageW = stageRect.width || window.innerWidth || 360;
    const stageH = stageRect.height || window.innerHeight || 640;
    const logoRect = logoEl?.getBoundingClientRect();
    const hasLogoRect = Boolean(logoRect && logoRect.width > 0 && logoRect.height > 0);
    const cx = hasLogoRect
      ? logoRect!.left - stageRect.left + logoRect!.width / 2
      : stageW / 2;
    const cy = hasLogoRect
      ? logoRect!.top - stageRect.top + logoRect!.height / 2
      : stageH * 0.44;
    const maxRadius =
      Math.hypot(Math.max(cx, stageW - cx), Math.max(cy, stageH - cy)) + 16;

    const totalRevealMs =
      fastDurationMs ??
      (variant === 'full'
        ? INTRO_CONFIG.full.revealEndMs - INTRO_CONFIG.full.revealStartMs
        : variant === 'short'
          ? INTRO_CONFIG.short.revealEndMs - INTRO_CONFIG.short.revealStartMs
          : INTRO_CONFIG.reduced.revealEndMs - INTRO_CONFIG.reduced.revealStartMs);

    // Failsafe waktu nyata bila WAAPI onfinish gagal terpanggil di WebView Android
    revealFallbackTimer = window.setTimeout(
      () => finishIntro(),
      Math.max(80, Math.ceil(totalRevealMs / speed) + 220)
    );

    if (variant === 'reduced') {
      if (options.targetAppEl) {
        options.targetAppEl.style.opacity = '1';
      }
      const fadeAnim = safeAnimate(stageEl, [{ opacity: 1 }, { opacity: 0 }], {
        duration: totalRevealMs,
        fill: 'both',
        easing: INTRO_CONFIG.easings.easeOut,
      });
      if (fadeAnim) {
        fadeAnim.playbackRate = speed;
        revealAnimations.push(fadeAnim);
        fadeAnim.onfinish = () => finishIntro();
      } else {
        finishIntro();
      }
      return;
    }

    const expandMs = Math.round(totalRevealMs * 0.48);
    const appRevealMs = Math.max(120, totalRevealMs - expandMs + 40);
    const appDelayMs = Math.max(40, expandMs - 40);

    // 1) Lingkaran hijau muda mengembang dari pusat dompet hingga menutup layar
    const activeRevealMintColor = resolveRevealMintColor();
    if (revealCircleEl) {
      revealCircleEl.style.background = activeRevealMintColor;
      revealCircleEl.style.left = `${cx}px`;
      revealCircleEl.style.top = `${cy}px`;
      revealCircleEl.style.width = `${maxRadius * 2}px`;
      revealCircleEl.style.height = `${maxRadius * 2}px`;
      revealCircleEl.style.opacity = '1';

      const circleAnim = safeAnimate(
        revealCircleEl,
        [
          { transform: 'translate(-50%, -50%) scale(0.01)' },
          { transform: 'translate(-50%, -50%) scale(1)' },
        ],
        {
          duration: expandMs,
          fill: 'both',
          easing: INTRO_CONFIG.easings.easeInOut,
        }
      );
      if (circleAnim) {
        circleAnim.playbackRate = speed;
        revealAnimations.push(circleAnim);
      }
    }

    if (centerEl) {
      const centerFade = safeAnimate(centerEl, [{ opacity: 1 }, { opacity: 0 }], {
        duration: Math.round(expandMs * 0.72),
        fill: 'both',
        easing: INTRO_CONFIG.easings.easeOut,
      });
      if (centerFade) {
        centerFade.playbackRate = speed;
        revealAnimations.push(centerFade);
      }
    }

    // 2) Halaman Riwayat muncul dari balik lingkaran hijau muda dengan circular reveal + geser 16 px
    const appEl = options.targetAppEl;
    if (appEl) {
      if (revealCircleEl) {
        const bgEnd =
          getComputedStyle(document.documentElement)
            .getPropertyValue('--bg')
            .trim() || (options.isDarkTheme ? '#0F1612' : '#E4EEE7');
        const bgMorph = safeAnimate(
          revealCircleEl,
          [{ backgroundColor: activeRevealMintColor }, { backgroundColor: bgEnd }],
          {
            duration: appRevealMs,
            delay: appDelayMs,
            fill: 'both',
            easing: INTRO_CONFIG.easings.easeOut,
          }
        );
        if (bgMorph) {
          bgMorph.playbackRate = speed;
          revealAnimations.push(bgMorph);
        }
      }

      appEl.classList.add('intro-reveal-target');
      appEl.style.zIndex = '10001';
      const appRect = appEl.getBoundingClientRect();
      const appW = appRect.width || window.innerWidth || stageW;
      const appH = appRect.height || window.innerHeight || stageH;
      const appCx = hasLogoRect
        ? logoRect!.left + logoRect!.width / 2 - appRect.left
        : appW / 2;
      const appCy = hasLogoRect
        ? logoRect!.top + logoRect!.height / 2 - appRect.top
        : appH * 0.44;
      const appRadius =
        Math.hypot(Math.max(appCx, appW - appCx), Math.max(appCy, appH - appCy)) +
        24;

      const slidePx = INTRO_CONFIG.sizing.riwayatSlidePx;
      const appAnim = safeAnimate(
        appEl,
        [
          {
            clipPath: `circle(0px at ${appCx}px ${appCy}px)`,
            opacity: 0,
            transform: `translateY(${slidePx}px)`,
          },
          {
            clipPath: `circle(${appRadius}px at ${appCx}px ${appCy}px)`,
            opacity: 1,
            transform: 'translateY(0px)',
          },
        ],
        {
          duration: appRevealMs,
          delay: appDelayMs,
          fill: 'both',
          easing: INTRO_CONFIG.easings.easeOut,
        }
      );
      if (appAnim) {
        appAnim.playbackRate = speed;
        revealAnimations.push(appAnim);
        appAnim.onfinish = () => finishIntro();
      } else {
        finishIntro();
      }
    } else {
      // Fallback jika dipanggil di preview tanpa targetAppEl eksternal: transisi di dalam stage
      const previewAppEl = stageEl.querySelector<HTMLElement>(
        '[data-intro-preview-riwayat]'
      );
      if (previewAppEl) {
        const slidePx = INTRO_CONFIG.sizing.riwayatSlidePx;
        const pAnim = safeAnimate(
          previewAppEl,
          [
            {
              clipPath: `circle(0px at ${cx}px ${cy}px)`,
              opacity: 0,
              transform: `translateY(${slidePx}px)`,
            },
            {
              clipPath: `circle(${maxRadius}px at ${cx}px ${cy}px)`,
              opacity: 1,
              transform: 'translateY(0px)',
            },
          ],
          {
            duration: appRevealMs,
            delay: appDelayMs,
            fill: 'both',
            easing: INTRO_CONFIG.easings.easeOut,
          }
        );
        if (pAnim) {
          pAnim.playbackRate = speed;
          revealAnimations.push(pAnim);
          pAnim.onfinish = () => finishIntro();
        } else {
          finishIntro();
        }
      }
    }
  }

  const onStageTap = (): void => {
    if (options.allowTapToSkip === false) return;
    controller.skip();
  };
  if (options.allowTapToSkip !== false) {
    stageEl.addEventListener('pointerdown', onStageTap, { passive: true });
  }

  const tick = (now: number): void => {
    if (destroyed || finished) return;
    const dt = Math.min(64, Math.max(0, now - lastNow));
    lastNow = now;

    if (!waitingDataForReveal) {
      virtualMs = Math.min(totalMs, virtualMs + dt * speed);
    }

    if (
      claspTriggerMs >= 0 &&
      !claspTriggered &&
      virtualMs >= claspTriggerMs &&
      !skipping
    ) {
      claspTriggered = true;
      options.onClaspSnap?.();
    }

    if (!revealStarted && virtualMs >= revealStartMs) {
      if (dataReady) {
        startRevealSequence();
      } else {
        enterWaitingData(5000);
      }
    }

    options.onProgress?.({
      elapsedMs: virtualMs,
      totalMs,
      phaseLabel: waitingDataForReveal
        ? 'Menyiapkan data...'
        : phaseNameFor(variant, virtualMs),
    });

    if (!finished) {
      rafId = window.requestAnimationFrame(tick);
    }
  };

  rafId = window.requestAnimationFrame(tick);

  const controller: IntroController = {
    setSpeed(nextSpeed: IntroSpeed) {
      speed = nextSpeed;
      animations.forEach((a) => {
        a.playbackRate = speed;
      });
      revealAnimations.forEach((a) => {
        a.playbackRate = speed;
      });
    },

    skip() {
      if (destroyed || finished || skipping) return;
      skipping = true;
      // Jeda animasi pada posisi berjalan agar tidak melompat kasar saat diketuk, lalu langsung circular reveal
      animations.forEach((a) => {
        try {
          a.pause();
        } catch {
          // ignore
        }
      });
      virtualMs = revealStartMs;
      if (dataReady) {
        startRevealSequence(INTRO_CONFIG.skipTransitionMs);
      } else {
        enterWaitingData(1500);
      }
    },

    destroy() {
      if (destroyed) return;
      destroyed = true;
      window.cancelAnimationFrame(rafId);
      if (revealFallbackTimer !== null) {
        window.clearTimeout(revealFallbackTimer);
        revealFallbackTimer = null;
      }
      if (dataWaitTimer !== null) {
        window.clearTimeout(dataWaitTimer);
        dataWaitTimer = null;
      }
      if (options.allowTapToSkip !== false) {
        stageEl.removeEventListener('pointerdown', onStageTap);
      }
      animations.forEach((a) => {
        try {
          a.cancel();
        } catch {
          // ignore
        }
      });
      revealAnimations.forEach((a) => {
        try {
          a.cancel();
        } catch {
          // ignore
        }
      });
      const appEl = options.targetAppEl;
      if (appEl) {
        appEl.classList.remove('intro-reveal-target');
        appEl.style.clipPath = '';
        appEl.style.opacity = '';
        appEl.style.transform = '';
        appEl.style.zIndex = '';
      }
    },
  };

  return controller;
}
