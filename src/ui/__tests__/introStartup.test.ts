import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildIntroMarkup } from '../intro/introArtwork.ts';
import { playIntroSequence } from '../intro/introPlayer.ts';

function readProjectFile(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

function createFakeElement(tagName = 'div'): HTMLElement {
  const classes = new Set<string>();
  const style: Record<string, string> = {};
  const listeners = new Map<string, Set<EventListener>>();

  const el = {
    tagName: tagName.toUpperCase(),
    style,
    classList: {
      add: (c: string) => classes.add(c),
      remove: (c: string) => classes.delete(c),
      contains: (c: string) => classes.has(c),
      toggle: (c: string, force?: boolean) => {
        if (force === undefined) {
          if (classes.has(c)) classes.delete(c);
          else classes.add(c);
        } else if (force) {
          classes.add(c);
        } else {
          classes.delete(c);
        }
      },
    },
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      width: 360,
      height: 760,
      right: 360,
      bottom: 760,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }),
    querySelector: (selector: string) => {
      if (selector === '[data-intro-logo]') return logoEl;
      if (selector === '.intro-center') return centerEl;
      if (selector === '[data-intro-reveal-circle]') return revealEl;
      return null;
    },
    querySelectorAll: () => [],
    addEventListener: (type: string, fn: EventListener) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: EventListener) => {
      listeners.get(type)?.delete(fn);
    },
    // Sengaja tidak memanggil onfinish otomatis untuk menguji fallback timer
    animate: () => ({
      playbackRate: 1,
      onfinish: null as null | (() => void),
      pause: () => {},
      play: () => {},
      cancel: () => {},
    }),
  } as unknown as HTMLElement;

  return el;
}

let logoEl: HTMLElement;
let centerEl: HTMLElement;
let revealEl: HTMLElement;

describe('Ketahanan startup, SplashScreen, dan animasi intro agar tidak macet di logo', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    logoEl = createFakeElement('div');
    centerEl = createFakeElement('div');
    revealEl = createFakeElement('div');

    let nextRafId = 1;
    let fakeNow = 0;
    const rafTimers = new Map<number, ReturnType<typeof setTimeout>>();

    vi.stubGlobal('performance', {
      now: () => fakeNow,
    });
    vi.stubGlobal('getComputedStyle', () => ({
      getPropertyValue: () => '#f2f5f1',
    }));
    vi.stubGlobal('document', {
      documentElement: {
        getAttribute: () => 'light',
      },
    });
    vi.stubGlobal('window', {
      innerWidth: 360,
      innerHeight: 760,
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      requestAnimationFrame: (cb: FrameRequestCallback) => {
        const id = nextRafId++;
        const t = globalThis.setTimeout(() => {
          rafTimers.delete(id);
          fakeNow += 16;
          cb(fakeNow);
        }, 16);
        rafTimers.set(id, t);
        return id;
      },
      cancelAnimationFrame: (id: number) => {
        const t = rafTimers.get(id);
        if (t) {
          globalThis.clearTimeout(t);
          rafTimers.delete(id);
        }
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('tetap menyelesaikan intro dan memanggil onComplete meski dataReadyPromise reject dan WAAPI onfinish tidak terpanggil', async () => {
    const stageEl = createFakeElement('div');
    const appEl = createFakeElement('div');
    appEl.classList.add('is-behind-intro');

    const rejected = Promise.reject(new Error('SQLite plugin missing'));
    // Hindari unhandledRejection warning di Vitest sebelum listener terpasang
    rejected.catch(() => {});

    const onComplete = vi.fn();
    const phases: string[] = [];

    const controller = playIntroSequence({
      stageEl,
      variant: 'short',
      targetAppEl: appEl,
      dataReadyPromise: rejected,
      onProgress: (p) => phases.push(p.phaseLabel),
      onComplete,
    });

    // Jalankan timer sampai selesai melewati durasi short intro + reveal fallback
    await vi.advanceTimersByTimeAsync(3000);

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(appEl.classList.contains('intro-reveal-target')).toBe(false);
    expect(phases[phases.length - 1]).toBe('Selesai');
    controller.destroy();
  });

  it('tetap keluar dari logo saat dataReadyPromise menggantung tanpa batas', async () => {
    const stageEl = createFakeElement('div');
    const appEl = createFakeElement('div');
    const neverSettled = new Promise<void>(() => {});
    const onComplete = vi.fn();

    const controller = playIntroSequence({
      stageEl,
      variant: 'reduced',
      targetAppEl: appEl,
      dataReadyPromise: neverSettled,
      onComplete,
    });

    // Durasi reduced (640ms) + batas tunggu data (5000ms) + reveal fallback (~480ms)
    await vi.advanceTimersByTimeAsync(7000);

    expect(onComplete).toHaveBeenCalledTimes(1);
    controller.destroy();
  });

  it('markup intro memiliki elemen target yang dibutuhkan oleh introPlayer', () => {
    const markup = buildIntroMarkup();
    expect(markup).toContain('data-intro-stage');
    expect(markup).toContain('data-intro-logo');
    expect(markup).toContain('data-intro-reveal-circle');
  });

  it('seluruh plugin Capacitor terdaftar di settings.gradle.kts, app/build.gradle.kts, dan SplashScreen memakai auto-hide failsafe', () => {
    const settingsGradle = readProjectFile('settings.gradle.kts');
    const appGradle = readProjectFile('app/build.gradle.kts');
    const capConfig = readProjectFile('capacitor.config.ts');

    const requiredModules = [
      ':capacitor-android',
      ':capacitor-app',
      ':capacitor-camera',
      ':capacitor-filesystem',
      ':capacitor-keyboard',
      ':capacitor-share',
      ':capacitor-splash-screen',
      ':capacitor-status-bar',
      ':capacitor-community-sqlite',
    ];

    for (const mod of requiredModules) {
      expect(settingsGradle).toContain(`include("${mod}")`);
      expect(appGradle).toContain(`implementation(project("${mod}"))`);
    }

    expect(capConfig).toContain('launchAutoHide: true');
    expect(capConfig).toMatch(/launchShowDuration:\s*2500/);
  });
});
