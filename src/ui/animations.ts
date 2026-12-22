import type {
  ChartRange,
  ModalState,
  ReportTab,
  TabId,
  UiState,
} from '../types/models.ts';
import { renderNavHtml, shouldHideNav } from './views.ts';

const TAB_ORDER: TabId[] = ['riwayat', 'grafik', 'tambah', 'laporan', 'saya'];
const REP_TAB_ORDER: ReportTab[] = ['analisis', 'rekening'];

const SELECTION_BOUNCE_ACTS = new Set([
  'filter',
  'g-range',
  'plan-filter',
  'ip-set',
  'ip-group',
  'g-type',
  'rep-tab',
  'theme',
  'intro-mode',
  'cm-kind',
  'acct-group',
  'add-tab',
  'pm-pick-month',
  'pm-pick-year',
  'dp-set-month',
  'calpick',
  'pm-pick-day',
  'dp-day',
  'add-cat-pick',
  'pf-type',
]);

const ARROW_NUDGE_ACTS = new Set([
  'shift',
  'calnav',
  'g-shift',
  'rep-shift',
  'dp-month',
  'dp-year',
  'pm-year',
  'pm-calnav',
  'pm-decade',
]);

interface PendingSelection {
  act: string;
  v?: string;
  id?: string;
  d?: string;
  m?: string;
  y?: string;
}

let pendingSelection: PendingSelection | null = null;
let lastNavHidden = false;
let lastNavTab: TabId | null = null;
let lastNavIndRect: { x: number; y: number; w: number; h: number } | null = null;
let lastModalKey: string | null = null;
let hideNavTimer: number | undefined;
let activePressEl: HTMLElement | null = null;
let activePressClass: string | null = null;
let activePageAnim: Animation | null = null;
let mountedNavRoot: HTMLElement | null = null;
let latestNavUiTab: TabId = 'riwayat';
let latestNavHidden = false;
let lastGrafikRange: ChartRange | null = null;
let lastGrafikInd: { left: number; width: number } | null = null;
let lastGrafikScrollLeft = 0;

let ecoMode = false;
let frameDrops = 0;
let frameSamples = 0;
let lastFrameTs = 0;
let frameMonitorActive = typeof window !== 'undefined';

export function setEcoMode(eco: boolean): void {
  ecoMode = eco;
  if (typeof document !== 'undefined' && document.body) {
    document.body.classList.toggle('anim-eco', eco);
  }
}

export function isReducedMotion(): boolean {
  return ecoMode || prefersReducedMotion();
}

function monitorFrameDrops(ts: number): void {
  if (!frameMonitorActive) return;
  frameSamples++;
  if (lastFrameTs > 0) {
    if (ts - lastFrameTs > 24) {
      frameDrops++;
      if (frameDrops >= 60) {
        setEcoMode(true);
        frameMonitorActive = false;
        return;
      }
    } else {
      frameDrops = Math.max(0, frameDrops - 1);
    }
  }
  if (frameSamples >= 120) {
    frameMonitorActive = false;
    return;
  }
  lastFrameTs = ts;
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(monitorFrameDrops);
  }
}

if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
  window.requestAnimationFrame(monitorFrameDrops);
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia) &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function computeTabDirection(
  prevTab: TabId | null,
  nextTab: TabId,
  prevRepTab: ReportTab | null,
  nextRepTab: ReportTab
): number {
  if (prevTab && prevTab !== nextTab) {
    const prevIdx = TAB_ORDER.indexOf(prevTab);
    const nextIdx = TAB_ORDER.indexOf(nextTab);
    if (prevIdx !== -1 && nextIdx !== -1) {
      return nextIdx > prevIdx ? 1 : -1;
    }
  }
  if (prevTab === 'laporan' && nextTab === 'laporan' && prevRepTab && prevRepTab !== nextRepTab) {
    const pIdx = REP_TAB_ORDER.indexOf(prevRepTab);
    const nIdx = REP_TAB_ORDER.indexOf(nextRepTab);
    if (pIdx !== -1 && nIdx !== -1) {
      return nIdx > pIdx ? 1 : -1;
    }
  }
  return 1;
}

function clearActivePress(): void {
  if (activePressEl && activePressClass) {
    activePressEl.classList.remove(activePressClass);
  }
  activePressEl = null;
  activePressClass = null;
}

function findPressTarget(rawTarget: HTMLElement): { el: HTMLElement; cls: string } | null {
  const calCell = rawTarget.closest<HTMLElement>('.cal-cell, .dp-cell');
  if (calCell && !calCell.hasAttribute('disabled')) {
    return { el: calCell, cls: 'is-cal-pressed' };
  }

  const compact = rawTarget.closest<HTMLElement>(
    '.btn, .chip, .seg button, .add-tab, .icon-btn, .shift-mini, .nb, .add-acct-btn, .np-key, .pm-opt, .dp-mo-btn, .dp-btn, .add-swap-btn, .add-cat-settings, .add-seg-btn, .add-cat-cell'
  );
  if (compact && !compact.hasAttribute('disabled') && !compact.classList.contains('is-disabled')) {
    return { el: compact, cls: 'is-pressed' };
  }

  const wide = rawTarget.closest<HTMLElement>(
    '.tx-row-flat, .menu, .ctile, .plan-card, .plan-item-row, .ap-row, .add-tr-card, .cat-icon-trigger, .pf-picker-btn, .period-box'
  );
  if (wide && !wide.hasAttribute('disabled')) {
    return { el: wide, cls: 'is-pressed-wide' };
  }

  return null;
}

function spawnRipple(host: HTMLElement, clientX: number, clientY: number): void {
  if (isReducedMotion()) return;
  if (host.classList.contains('nb') || host.classList.contains('add-cat-cell')) return;
  if (host.hasAttribute('disabled') || host.classList.contains('is-disabled')) return;

  const rect = host.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const localX = clientX > 0 || clientY > 0 ? clientX - rect.left : rect.width / 2;
  const localY = clientX > 0 || clientY > 0 ? clientY - rect.top : rect.height / 2;
  const radius = Math.hypot(
    Math.max(localX, rect.width - localX),
    Math.max(localY, rect.height - localY)
  );
  const diameter = Math.max(24, radius * 2);

  const ripple = document.createElement('span');
  ripple.className = 'clay-ripple';
  ripple.style.width = `${diameter}px`;
  ripple.style.height = `${diameter}px`;
  ripple.style.left = `${localX - diameter / 2}px`;
  ripple.style.top = `${localY - diameter / 2}px`;

  host.appendChild(ripple);
  const cleanup = () => ripple.remove();
  ripple.addEventListener('animationend', cleanup, { once: true });
  window.setTimeout(cleanup, 680);
}

function triggerArrowNudge(btn: HTMLElement): void {
  if (isReducedMotion() || typeof btn.animate !== 'function') return;
  const dir = Number(btn.dataset.dir || 1) < 0 ? -4 : 4;
  btn.animate(
    [
      { transform: 'translateX(0)' },
      { transform: `translateX(${dir}px)` },
      { transform: 'translateX(0)' },
    ],
    {
      duration: 240,
      easing: 'ease-out',
    }
  );
}

export function bindClayAnimations(): void {
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (isReducedMotion()) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;

      const pressInfo = findPressTarget(target);
      if (pressInfo) {
        clearActivePress();
        activePressEl = pressInfo.el;
        activePressClass = pressInfo.cls;
        pressInfo.el.classList.add(pressInfo.cls);
      }

      const rippleHost = target.closest<HTMLElement>(
        '.nb, .chip, .btn, .np-key, .icon-btn, .cal-cell, .dp-cell, .pm-opt'
      );
      if (rippleHost) {
        spawnRipple(rippleHost, e.clientX, e.clientY);
      }
    },
    { passive: true }
  );

  document.addEventListener('pointerup', clearActivePress, { passive: true });
  document.addEventListener('pointercancel', clearActivePress, { passive: true });
  window.addEventListener('scroll', clearActivePress, { passive: true });

  document.addEventListener(
    'click',
    (e) => {
      const target = e.target as HTMLElement | null;
      const actEl = target?.closest<HTMLElement>('[data-act]');
      if (!actEl) return;
      const act = actEl.dataset.act;
      if (!act) return;

      if (ARROW_NUDGE_ACTS.has(act)) {
        triggerArrowNudge(actEl);
      }
      if (SELECTION_BOUNCE_ACTS.has(act)) {
        pendingSelection = {
          act,
          v: actEl.dataset.v,
          id: actEl.dataset.id,
          d: actEl.dataset.d,
          m: actEl.dataset.m,
          y: actEl.dataset.y,
        };
      }
    },
    { capture: true, passive: true }
  );

  window.addEventListener('resize', () => {
    if (mountedNavRoot && !latestNavHidden) {
      positionIndicatorToTab(mountedNavRoot, latestNavUiTab, false);
    }
    const ptabs = document.getElementById('g-ptabs');
    if (ptabs && lastGrafikRange) {
      positionGrafikPeriodIndicator(ptabs, false);
    }
    const pager = document.getElementById('g-pager');
    if (pager) {
      const idx = Math.max(0, Math.min(2, Number(pager.dataset.page || 0)));
      if (pager.clientWidth > 0) {
        pager.scrollLeft = idx * pager.clientWidth;
      }
    }
  });

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    void document.fonts.ready.then(() => {
      if (mountedNavRoot && !latestNavHidden) {
        positionIndicatorToTab(mountedNavRoot, latestNavUiTab, false);
      }
      const ptabs = document.getElementById('g-ptabs');
      if (ptabs && lastGrafikRange) {
        positionGrafikPeriodIndicator(ptabs, false);
      }
    });
  }
}

function positionGrafikPeriodIndicator(
  ptabs: HTMLElement,
  animate: boolean
): void {
  const ind = ptabs.querySelector<HTMLElement>('.g-ptab-ind');
  const active = ptabs.querySelector<HTMLElement>('.g-ptab.is-active');
  if (!ind || !active || active.offsetWidth <= 0) {
    if (ind) ind.style.opacity = '0';
    return;
  }

  const left = active.offsetLeft;
  const width = active.offsetWidth;
  const prev = lastGrafikInd;
  lastGrafikInd = { left, width };

  if (!animate || !prev || isReducedMotion()) {
    ind.classList.add('no-trans');
    ind.style.width = `${width}px`;
    ind.style.transform = `translate3d(${left}px, 0, 0)`;
    ind.style.opacity = '1';
    void ind.offsetWidth;
    ind.classList.remove('no-trans');
    return;
  }

  ind.classList.add('no-trans');
  ind.style.width = `${prev.width}px`;
  ind.style.transform = `translate3d(${prev.left}px, 0, 0)`;
  ind.style.opacity = '1';
  void ind.offsetWidth;
  ind.classList.remove('no-trans');

  window.requestAnimationFrame(() => {
    ind.style.width = `${width}px`;
    ind.style.transform = `translate3d(${left}px, 0, 0)`;
    ind.style.opacity = '1';
  });
}

export function resetGrafikIndicatorCache(): void {
  lastGrafikRange = null;
  lastGrafikInd = null;
  lastGrafikScrollLeft = 0;
}

interface SegCache {
  val: string | null;
  rect: { left: number; top: number; width: number; height: number } | null;
}

function createSegSync(containerSel: string, indSel: string) {
  const cache: SegCache = { val: null, rect: null };

  return {
    reset(): void {
      cache.val = null;
      cache.rect = null;
    },
    sync(appRoot: HTMLElement, value: string, animate = false): void {
      const container = appRoot.querySelector<HTMLElement>(containerSel);
      if (!container) {
        cache.val = value;
        cache.rect = null;
        return;
      }
      const ind = container.querySelector<HTMLElement>(indSel);
      const btn = container.querySelector<HTMLElement>(`button[data-v="${CSS.escape(value)}"]`);
      if (!ind || !btn || btn.offsetWidth <= 0) {
        if (ind) ind.style.opacity = '0';
        return;
      }

      const left = btn.offsetLeft;
      const top = btn.offsetTop;
      const width = btn.offsetWidth;
      const height = btn.offsetHeight;
      const prevRect = cache.rect;
      const shouldAnim = animate && cache.val !== null && cache.val !== value && !isReducedMotion();
      cache.val = value;
      cache.rect = { left, top, width, height };

      if (!shouldAnim || !prevRect) {
        ind.classList.add('no-trans');
        ind.style.width = `${width}px`;
        ind.style.height = `${height}px`;
        ind.style.transform = `translate3d(${left}px, ${top}px, 0)`;
        ind.style.opacity = '1';
        void ind.offsetWidth;
        ind.classList.remove('no-trans');
        return;
      }

      ind.classList.add('no-trans');
      ind.style.width = `${prevRect.width}px`;
      ind.style.height = `${prevRect.height}px`;
      ind.style.transform = `translate3d(${prevRect.left}px, ${prevRect.top}px, 0)`;
      ind.style.opacity = '1';
      void ind.offsetWidth;
      ind.classList.remove('no-trans');

      window.requestAnimationFrame(() => {
        ind.style.width = `${width}px`;
        ind.style.height = `${height}px`;
        ind.style.transform = `translate3d(${left}px, ${top}px, 0)`;
        ind.style.opacity = '1';
      });
    },
  };
}

const grafikTypeSegSync = createSegSync('.seg.g-type-seg', '.g-type-ind');
const reportSegSync = createSegSync('.seg.rep-seg', '.rep-seg-ind');
const themeSegSync = createSegSync('.seg.theme-seg', '.theme-seg-ind');
const addTabSegSync = createSegSync('.add-tabs', '.add-tab-ind');
const catManageSegSync = createSegSync('.seg.cm-kind-seg', '.cm-kind-ind');
const catModalSegSync = createSegSync('.seg.cat-kind-seg', '.cat-kind-ind');

export const resetGrafikTypeCache = grafikTypeSegSync.reset;
export const syncGrafikTypeSeg = grafikTypeSegSync.sync;
export const resetReportSegCache = reportSegSync.reset;
export const syncReportSeg = reportSegSync.sync;
export const resetThemeSegCache = themeSegSync.reset;
export const syncThemeSeg = themeSegSync.sync;
export const resetAddTabCache = addTabSegSync.reset;
export const syncAddTabs = addTabSegSync.sync;
export const resetCatManageSegCache = catManageSegSync.reset;
export const syncCatManageSeg = catManageSegSync.sync;
export const resetCatModalSegCache = catModalSegSync.reset;
export const syncCatModalSeg = catModalSegSync.sync;

export function syncGrafikPeriodTabs(
  appRoot: HTMLElement,
  range: ChartRange
): void {
  const ptabs = appRoot.querySelector<HTMLElement>('#g-ptabs');
  if (!ptabs) {
    lastGrafikRange = range;
    lastGrafikInd = null;
    lastGrafikScrollLeft = 0;
    return;
  }

  const sameRange = lastGrafikRange === range;
  if (sameRange) {
    ptabs.scrollLeft = lastGrafikScrollLeft;
  }

  positionGrafikPeriodIndicator(ptabs, sameRange);
  lastGrafikRange = range;

  const active = ptabs.querySelector<HTMLElement>('.g-ptab.is-active');
  if (active && ptabs.scrollWidth > ptabs.clientWidth) {
    const viewW = ptabs.clientWidth;
    const maxScroll = Math.max(0, ptabs.scrollWidth - viewW);
    const pad = 20;
    const btnLeft = active.offsetLeft;
    const btnRight = btnLeft + active.offsetWidth;
    let targetScroll = ptabs.scrollLeft;

    if (!sameRange) {
      targetScroll = Math.min(
        maxScroll,
        Math.max(0, btnLeft - (viewW - active.offsetWidth) / 2)
      );
    } else if (btnLeft - pad < ptabs.scrollLeft) {
      targetScroll = Math.max(0, btnLeft - pad);
    } else if (btnRight + pad > ptabs.scrollLeft + viewW) {
      targetScroll = Math.min(maxScroll, btnRight + pad - viewW);
    }

    if (Math.abs(targetScroll - ptabs.scrollLeft) > 1) {
      if (!sameRange || isReducedMotion() || typeof ptabs.scrollTo !== 'function') {
        ptabs.scrollLeft = targetScroll;
      } else {
        ptabs.scrollTo({ left: targetScroll, behavior: 'smooth' });
      }
    }
    lastGrafikScrollLeft = targetScroll;
  } else {
    lastGrafikScrollLeft = 0;
  }

  ptabs.addEventListener(
    'scroll',
    () => {
      lastGrafikScrollLeft = ptabs.scrollLeft;
    },
    { passive: true }
  );
}

export function updateGrafikDotsDom(root: ParentNode, activeIdx: number): void {
  const dots = root.querySelectorAll<HTMLElement>('.g-dot');
  dots.forEach((dot, idx) => {
    const isAct = idx === activeIdx;
    dot.classList.toggle('is-active', isAct);
    dot.setAttribute('aria-pressed', isAct ? 'true' : 'false');
  });
}

let pagerProgrammaticTarget: number | null = null;
let pagerProgrammaticTimer = 0;

export function scrollGrafikPagerTo(root: ParentNode, idx: number): void {
  const target = Math.max(0, Math.min(2, idx));
  const pager = root.querySelector<HTMLElement>('#g-pager');
  updateGrafikDotsDom(root, target);
  if (!pager) return;
  pager.dataset.page = String(target);

  const w = pager.clientWidth;
  if (w <= 0) return;

  if (isReducedMotion() || typeof pager.scrollTo !== 'function') {
    pager.scrollLeft = target * w;
    return;
  }

  pagerProgrammaticTarget = target;
  window.clearTimeout(pagerProgrammaticTimer);
  pagerProgrammaticTimer = window.setTimeout(() => {
    pagerProgrammaticTarget = null;
  }, 500);
  pager.scrollTo({ left: target * w, behavior: 'smooth' });
}

export function syncGrafikPager(
  appRoot: HTMLElement,
  initialPage: number,
  onPageChange: (idx: number) => void
): void {
  const pager = appRoot.querySelector<HTMLElement>('#g-pager');
  if (!pager) return;
  const page = Math.max(0, Math.min(2, initialPage));
  pagerProgrammaticTarget = null;
  window.clearTimeout(pagerProgrammaticTimer);
  pager.dataset.page = String(page);
  updateGrafikDotsDom(appRoot, page);

  if (page > 0 && pager.clientWidth > 0) {
    const prevBehavior = pager.style.scrollBehavior;
    pager.style.scrollBehavior = 'auto';
    pager.scrollLeft = page * pager.clientWidth;
    pager.style.scrollBehavior = prevBehavior;
  }

  let rafId = 0;
  let lastReported = page;
  pager.addEventListener(
    'scroll',
    () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const w = pager.clientWidth;
        if (w <= 0) return;
        if (pagerProgrammaticTarget !== null) {
          const targetLeft = pagerProgrammaticTarget * w;
          if (Math.abs(pager.scrollLeft - targetLeft) <= 2) {
            lastReported = pagerProgrammaticTarget;
            pagerProgrammaticTarget = null;
            window.clearTimeout(pagerProgrammaticTimer);
          }
          return;
        }
        const next = Math.max(0, Math.min(2, Math.round(pager.scrollLeft / w)));
        if (next !== lastReported) {
          lastReported = next;
          pager.dataset.page = String(next);
          updateGrafikDotsDom(appRoot, next);
          onPageChange(next);
        }
      });
    },
    { passive: true }
  );
}

function getIndicatorRectForTab(
  barIn: HTMLElement,
  tab: TabId
): { x: number; y: number; w: number; h: number } | null {
  const nb = barIn.querySelector<HTMLElement>(`.nb[data-v="${tab}"]`);
  if (!nb || nb.offsetWidth <= 0) return null;
  const w = Math.min(54, Math.max(44, Math.round(nb.offsetWidth - 14)));
  const h = 30;
  const x = Math.round((nb.offsetLeft + nb.offsetWidth / 2 - w / 2) * 10) / 10;
  const y = Math.round((nb.offsetTop + 4) * 10) / 10;
  return { x, y, w, h };
}

function getPlusCenterRect(
  barIn: HTMLElement,
  w: number,
  h: number
): { x: number; y: number } | null {
  const plusBtn = barIn.querySelector<HTMLElement>('.nb[data-v="tambah"]');
  if (!plusBtn || plusBtn.offsetWidth <= 0) return null;
  return {
    x: Math.round((plusBtn.offsetLeft + plusBtn.offsetWidth / 2 - w / 2) * 10) / 10,
    y: Math.round((plusBtn.offsetTop + plusBtn.offsetHeight / 2 - h / 2) * 10) / 10,
  };
}

function positionIndicatorToTab(
  navRoot: HTMLElement,
  tab: TabId,
  animate: boolean
): void {
  const barIn = navRoot.querySelector<HTMLElement>('.bar-in');
  const ind = navRoot.querySelector<HTMLElement>('.nav-indicator');
  if (!barIn || !ind) return;
  const target = tab === 'tambah' ? 'riwayat' : tab;
  const rect = getIndicatorRectForTab(barIn, target);
  if (!rect) return;
  const prevRect = lastNavIndRect;
  lastNavIndRect = rect;

  if (!animate || !prevRect || isReducedMotion()) {
    ind.classList.add('no-trans');
    ind.style.width = `${rect.w}px`;
    ind.style.height = `${rect.h}px`;
    ind.style.transform = `translate3d(${rect.x}px, ${rect.y}px, 0) scale(1)`;
    ind.style.opacity = '1';
    void ind.offsetWidth;
    ind.classList.remove('no-trans');
    return;
  }

  ind.classList.add('no-trans');
  ind.style.width = `${prevRect.w}px`;
  ind.style.height = `${prevRect.h}px`;
  ind.style.transform = `translate3d(${prevRect.x}px, ${prevRect.y}px, 0) scale(1)`;
  ind.style.opacity = '1';
  void ind.offsetWidth;
  ind.classList.remove('no-trans');

  window.requestAnimationFrame(() => {
    ind.style.width = `${rect.w}px`;
    ind.style.height = `${rect.h}px`;
    ind.style.transform = `translate3d(${rect.x}px, ${rect.y}px, 0) scale(1)`;
    ind.style.opacity = '1';
  });
}

export function mountPersistentNav(navRoot: HTMLElement, UI: UiState): void {
  mountedNavRoot = navRoot;
  navRoot.innerHTML = renderNavHtml(UI, true);
  const hidden = shouldHideNav(UI);
  lastNavHidden = hidden;
  lastNavTab = UI.tab;
  latestNavUiTab = UI.tab;
  latestNavHidden = hidden;
  if (!hidden) {
    window.requestAnimationFrame(() => {
      if (mountedNavRoot && !latestNavHidden) {
        positionIndicatorToTab(mountedNavRoot, UI.tab, false);
      }
    });
  }
}

export function syncPersistentNav(navRoot: HTMLElement, UI: UiState): void {
  mountedNavRoot = navRoot;
  let bar = navRoot.querySelector<HTMLElement>('nav.bar');
  if (!bar) {
    mountPersistentNav(navRoot, UI);
    return;
  }

  const hidden = shouldHideNav(UI);
  const prevHidden = lastNavHidden;
  const prevTab = lastNavTab;
  lastNavHidden = hidden;
  lastNavTab = UI.tab;
  latestNavUiTab = UI.tab;
  latestNavHidden = hidden;

  // Perbarui aria-current tanpa menghancurkan DOM navbar
  bar.querySelectorAll<HTMLElement>('.nb[data-act="tab"]').forEach((btn) => {
    const v = btn.dataset.v as TabId | undefined;
    if (v && v === UI.tab && v !== 'tambah') {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });

  const barIn = bar.querySelector<HTMLElement>('.bar-in');
  const ind = bar.querySelector<HTMLElement>('.nav-indicator');
  if (!barIn || !ind) return;

  if (isReducedMotion()) {
    window.clearTimeout(hideNavTimer);
    bar.classList.remove('is-morphing');
    bar.classList.toggle('is-nav-hidden', hidden);
    if (!hidden) {
      positionIndicatorToTab(navRoot, UI.tab, false);
    }
    return;
  }

  if (!prevHidden && hidden) {
    // Keluar menuju Tambah / Form Rencana: indikator mengecil ke tombol + sambil + membesar & berputar 180°
    window.clearTimeout(hideNavTimer);
    const curW = parseFloat(ind.style.width || '52') || 52;
    const curH = parseFloat(ind.style.height || '30') || 30;
    const plusCenter = getPlusCenterRect(barIn, curW, curH);
    if (plusCenter) {
      ind.style.transform = `translate3d(${plusCenter.x}px, ${plusCenter.y}px, 0) scale(0.3)`;
      ind.style.opacity = '0';
    }
    bar.classList.add('is-morphing');
    hideNavTimer = window.setTimeout(() => {
      if (latestNavHidden && bar) {
        bar.classList.add('is-nav-hidden');
        bar.classList.remove('is-morphing');
      }
    }, 240);
    return;
  }

  if (prevHidden && !hidden) {
    // Kembali dari Tambah / Form Rencana: tampilkan navbar & keluarkan indikator dari pusat +
    window.clearTimeout(hideNavTimer);
    bar.classList.remove('is-nav-hidden', 'is-morphing');
    const targetRect = getIndicatorRectForTab(barIn, UI.tab === 'tambah' ? 'riwayat' : UI.tab);
    const plusCenter = targetRect
      ? getPlusCenterRect(barIn, targetRect.w, targetRect.h)
      : null;

    if (targetRect && plusCenter) {
      ind.classList.add('no-trans');
      ind.style.width = `${targetRect.w}px`;
      ind.style.height = `${targetRect.h}px`;
      ind.style.transform = `translate3d(${plusCenter.x}px, ${plusCenter.y}px, 0) scale(0.3)`;
      ind.style.opacity = '0';
      void ind.offsetWidth;
      ind.classList.remove('no-trans');
      window.requestAnimationFrame(() => {
        if (!latestNavHidden) {
          positionIndicatorToTab(navRoot, UI.tab, true);
        }
      });
    } else {
      positionIndicatorToTab(navRoot, UI.tab, false);
    }
    return;
  }

  if (!hidden) {
    bar.classList.remove('is-nav-hidden', 'is-morphing');
    if (prevHidden === hidden && prevTab === UI.tab) {
      return;
    }
    const tabChanged = prevTab !== null && prevTab !== UI.tab;
    positionIndicatorToTab(navRoot, UI.tab, tabChanged);
  }
}

export function applySelectionBounce(root: ParentNode): void {
  if (!pendingSelection || isReducedMotion()) {
    pendingSelection = null;
    return;
  }
  const p = pendingSelection;
  let selector = '';
  if (p.act === 'calpick' || p.act === 'pm-pick-day' || p.act === 'dp-day') {
    if (p.d) selector = `[data-act="${p.act}"][data-d="${CSS.escape(p.d)}"]`;
  } else if (p.act === 'add-cat-pick') {
    if (p.id) selector = `[data-act="add-cat-pick"][data-id="${CSS.escape(p.id)}"]`;
  } else if (p.act === 'pm-pick-month') {
    if (p.m !== undefined) selector = `[data-act="pm-pick-month"][data-m="${CSS.escape(p.m)}"]`;
  } else if (p.act === 'pm-pick-year') {
    if (p.y !== undefined) selector = `[data-act="pm-pick-year"][data-y="${CSS.escape(p.y)}"]`;
  } else if (p.v !== undefined) {
    selector = `[data-act="${p.act}"][data-v="${CSS.escape(p.v)}"]`;
  }

  if (!selector) return;
  const target = root.querySelector<HTMLElement>(selector);
  if (!target) return;

  pendingSelection = null;
  target.classList.remove('clay-select-bounce');
  void target.offsetWidth;
  target.classList.add('clay-select-bounce');
  window.setTimeout(() => target.classList.remove('clay-select-bounce'), 480);
}

export function onPageRendered(
  appRoot: HTMLElement,
  opts: { tabChanged: boolean; repTabChanged: boolean; direction: number }
): void {
  applySelectionBounce(appRoot);

  if ((!opts.tabChanged && !opts.repTabChanged) || isReducedMotion()) return;

  const pageEl = appRoot.firstElementChild as HTMLElement | null;
  if (pageEl && typeof pageEl.animate === 'function') {
    activePageAnim?.cancel();
    const dx = opts.direction >= 0 ? 30 : -30;
    activePageAnim = pageEl.animate(
      [
        { transform: `translateX(${dx}px)`, opacity: 0 },
        { transform: 'translateX(0)', opacity: 1 },
      ],
      {
        duration: 340,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      }
    );
    activePageAnim.onfinish = () => {
      activePageAnim = null;
    };
  }

  // Rule 6: Stagger masuk pada perpindahan tab saja
  const catTiles = appRoot.querySelectorAll<HTMLElement>('.add-cat-cell');
  if (catTiles.length > 0 && typeof catTiles[0].animate === 'function') {
    const limit = Math.min(catTiles.length, 13);
    for (let i = 0; i < limit; i++) {
      catTiles[i].animate(
        [
          { transform: 'translateY(16px) scale(0.82)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        {
          duration: 500,
          delay: i * 40,
          easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
          fill: 'backwards',
        }
      );
    }
  }

  const listRows = appRoot.querySelectorAll<HTMLElement>(
    '.tx-row-flat, .acct, .plan-card, .leg, .g-cat-row'
  );
  if (listRows.length > 0 && typeof listRows[0].animate === 'function') {
    const limit = Math.min(listRows.length, 6);
    for (let i = 0; i < limit; i++) {
      listRows[i].animate(
        [
          { transform: 'translateY(10px)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        {
          duration: 400,
          delay: i * 40,
          easing: 'ease-out',
          fill: 'backwards',
        }
      );
    }
  }
}

export function onModalRendered(modalRoot: HTMLElement, modal: ModalState | null): void {
  const nextKey = modal ? modal.k : null;
  const isNewModal = Boolean(nextKey && nextKey !== lastModalKey);
  lastModalKey = nextKey;

  if (!modal) {
    pendingSelection = null;
    resetCatManageSegCache();
    resetCatModalSegCache();
    return;
  }

  if (modal.k !== 'cat-manage') resetCatManageSegCache();
  if (modal.k !== 'cat' || modal.id) resetCatModalSegCache();

  if (isNewModal && !isReducedMotion()) {
    const box = modalRoot.querySelector<HTMLElement>('.sheet, .dialog');
    box?.classList.add('is-entering');
  }

  if (modal.k === 'cat-manage') {
    syncCatManageSeg(modalRoot, modal.kind, !isNewModal);
  } else if (modal.k === 'cat' && !modal.id) {
    syncCatModalSeg(modalRoot, modal.kind, !isNewModal);
  }

  applySelectionBounce(modalRoot);
}
