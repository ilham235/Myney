import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Keyboard } from '@capacitor/keyboard';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import {
  applyValidatedBackup,
  pickAndValidateBackupFile,
  saveBackupViaSaf,
  shareBackupFile,
} from '../data/backupService.ts';
import { onDataChanged } from '../data/events.ts';
import { preloadIconsUsedByApp } from '../data/iconRegistry.ts';
import {
  pickCompressedImage,
  pickRawImageDataUrl,
  saveCategoryIconFile,
  saveImageFile,
  triggerHapticTap,
  warmImageUrl,
} from '../data/imageStore.ts';
import { bootstrapDatabase } from '../data/migration.ts';
import { AppQueries } from '../data/queries.ts';
import {
  PlanRepo,
  AccountRepo,
  AppDataRepo,
  BudgetRepo,
  CategoryRepo,
  SettingsRepo,
  TransactionRepo,
  TransferRepo,
  readIntroHintCache,
  syncIntroHintCache,
  type AddDefaultsSetting,
} from '../data/repositories.ts';
import {
  checkNotificationPermission,
  registerNotificationTapHandler,
  requestNotificationPermission,
  rescheduleAllPlanReminders,
} from '../data/planReminders.ts';
import {
  appendComma,
  appendDigit,
  appendOperator,
  appendTripleZero,
  backspaceExpression,
  clearExpression,
  collapseExpressionToResult,
  computeAmountFontSizePx,
  estimateExpressionWidthPx,
  evaluateExpression,
  formatExpressionDisplay,
  formatNumberId,
} from '../logic/calculator.ts';
import {
  getToday,
  isValidYmd,
  monthStart,
  pad,
  parseDate,
  rangeOf,
  shiftAnchor,
  ymd,
} from '../logic/date.ts';
import { blankState, createSampleData } from '../logic/defaults.ts';
import { DEFAULT_CAT_BG_BY_ID, ICON_BG_PALETTE } from '../logic/emojiMigration.ts';
import { esc, uid } from '../logic/format.ts';
import { validateDepositAction } from '../logic/plans.ts';
import type {
  Account,
  AccountGroup,
  AddTabType,
  AppState,
  Category,
  ChartRange,
  HistoryFilter,
  IconSetPrefix,
  IntroMode,
  ModalState,
  Plan,
  PlanFilter,
  PlanFormState,
  PlanItem,
  PlanRecurUnit,
  PlanStatus,
  PlanType,
  ReportTab,
  TabId,
  ThemeMode,
  Transaction,
  TransactionForm,
  Transfer,
  TxType,
  UiState,
} from '../types/models.ts';
import { hydrateDeferredIcons, renderCategoryIcon } from './categoryIcon.ts';
import {
  exportCropped128DataUrl,
  mountIconCropper,
  mountIconPicker,
  scheduleIconSearch,
  updateIconPickerSelectionVisual,
} from './iconPicker.ts';
import { I } from './icons.ts';
import {
  prefersReducedMotionNow,
  resolveIntroPlaybackVariant,
} from './intro/intro.config.ts';
import { buildIntroMarkup } from './intro/introArtwork.ts';
import { playIntroSequence } from './intro/introPlayer.ts';
import {
  isIntroPreviewRoute,
  mountIntroPreviewStudio,
} from './intro/introPreview.ts';
import {
  applySelectionBounce,
  bindClayAnimations,
  computeTabDirection,
  mountPersistentNav,
  onModalRendered,
  onPageRendered,
  resetAddTabCache,
  resetGrafikIndicatorCache,
  resetGrafikTypeCache,
  resetReportSegCache,
  resetThemeSegCache,
  scrollGrafikPagerTo,
  setEcoMode,
  syncAddTabs,
  syncGrafikPager,
  syncGrafikPeriodTabs,
  syncGrafikTypeSeg,
  syncPersistentNav,
  syncReportSeg,
  syncThemeSeg,
} from './animations.ts';
import {
  addBody,
  grafikChartBody,
  histBody,
  renderModalHtml,
  renderPageHtml,
  reportSubpage,
  type ViewSnapshot,
} from './views.ts';
import {
  TOUR_STEPS,
  positionTourSpotlight,
  renderTourMarkup,
} from './roomTour.ts';

const DRAFT_SESSION_KEY = 'myney.add_draft.v1';

const BUSY_ACTIONS = new Set([
  'add-save',
  'tx-delete',
  'ask-wipe',
  'wipe',
  'cat-save',
  'cat-del',
  'acct-save',
  'acct-del',
  'plan-save',
  'plan-del',
  'backup-export',
  'backup-import',
]);
let actionBusy = false;

function createInitialUi(): UiState {
  const today = getToday();
  const todayS = ymd(today);
  const ms = monthStart(today);
  return {
    tab: 'riwayat',
    prevTab: 'riwayat',
    filter: 'bulanan',
    anchor: new Date(today),
    from: ymd(ms),
    to: todayS,
    search: '',
    searchOpen: false,
    calOpen: false,
    calMonth: ms,
    gType: 'out',
    gRange: 'bulanan',
    gAnchor: new Date(today),
    gFrom: ymd(ms),
    gTo: todayS,
    gPage: 0,
    gMenuOpen: false,
    form: null,
    noteEditing: false,
    repTab: 'analisis',
    repMonth: ms,
    manage: false,
    modal: null,
    planFilter: 'semua',
    planSubView: null,
  };
}

const UI: UiState = createInitialUi();
let currentSnap: ViewSnapshot | null = null;
let addDefaultsCache: AddDefaultsSetting = {};
let addEditBaseline = '';
let planFormBaseline = '';
let depositPadReturnModal: Extract<ModalState, { k: 'plan-deposit' }> | null = null;
let notifBannerDismissedSession = false;
void notifBannerDismissedSession;
let tourStep: number | null = null;
let $tourRoot: HTMLElement | null = null;

function ensureTourRoot(): HTMLElement {
  if (!$tourRoot) {
    $tourRoot = document.createElement('div');
    $tourRoot.id = 'tour-root';
    document.body.appendChild($tourRoot);
  }
  return $tourRoot;
}

function closeRoomTour(returnToRiwayatIfTambah = false): void {
  tourStep = null;
  if ($tourRoot) $tourRoot.innerHTML = '';
  if (returnToRiwayatIfTambah && UI.tab === 'tambah') {
    go('riwayat');
  }
}

async function goToTourStep(step: number): Promise<void> {
  const root = ensureTourRoot();
  tourStep = step;
  if (step <= 0) {
    root.innerHTML = renderTourMarkup(0);
    return;
  }
  const idx = Math.max(1, Math.min(TOUR_STEPS.length, step));
  tourStep = idx;
  const def = TOUR_STEPS[idx - 1];
  const needNav = UI.tab !== def.tab || (def.repTab && UI.repTab !== def.repTab);
  if (def.repTab) UI.repTab = def.repTab;
  if (needNav) {
    if (UI.tab !== def.tab) {
      if (def.tab === 'tambah') {
        UI.prevTab = UI.tab;
        UI.form = createAddDraft(currentSnap?.cats || [], currentSnap?.accts || [], addDefaultsCache);
        addEditBaseline = '';
      } else {
        if (UI.tab === 'tambah') dismissAddKeyboard(true);
        UI.form = null;
      }
      UI.tab = def.tab;
    }
    UI.searchOpen = false;
    UI.gMenuOpen = false;
    UI.modal = null;
    if ($navRoot) syncPersistentNav($navRoot, UI);
    await refreshAndRender(false);
  }
  if (tourStep !== idx) return;
  root.innerHTML = renderTourMarkup(idx);
  window.requestAnimationFrame(() => {
    if (tourStep === idx && $tourRoot) {
      positionTourSpotlight($tourRoot, idx);
    }
  });
}
let renderToken = 0;
let searchQueryToken = 0;
let suppressNextBackClick = false;
let lastViewportHeight = typeof window !== 'undefined' ? window.innerHeight : 0;
let baselineWindowHeight = typeof window !== 'undefined' ? window.innerHeight : 0;
let reportedKeyboardHeightPx = 0;
let noteFocusGuardUntil = 0;
let lastNoteFocusAt = 0;
let noteEditingRafId: number | null = null;
let keyboardListenersAttached = false;
let measureCanvasCtx: CanvasRenderingContext2D | null = null;

let $app: HTMLElement;
let $navRoot: HTMLElement;
let $modal: HTMLElement;
let $toast: HTMLElement;
let $introRoot: HTMLElement;
let renderedTab: TabId | null = null;
let renderedRepTab: ReportTab | null = null;
let toastT: number | undefined;
let introPlayedThisLaunch = false;

function toast(msg: string): void {
  $toast.innerHTML = `<div class="toast">${esc(msg)}</div>`;
  window.clearTimeout(toastT);
  toastT = window.setTimeout(() => {
    $toast.innerHTML = '';
  }, 2400);
}

function haptic(): void {
  triggerHapticTap(currentSnap?.hapticEnabled !== false);
}

function persistAddDraft(): void {
  try {
    if (UI.tab === 'tambah' && UI.form) {
      sessionStorage.setItem(DRAFT_SESSION_KEY, JSON.stringify(UI.form));
    } else {
      sessionStorage.removeItem(DRAFT_SESSION_KEY);
    }
  } catch {
    // Abaikan kuota sessionStorage jika gambar besar
  }
}

function clearAddDraft(): void {
  try {
    sessionStorage.removeItem(DRAFT_SESSION_KEY);
  } catch {
    // ignore
  }
}

function restoreAddDraft(): TransactionForm | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_SESSION_KEY);
    if (!raw) return null;
    const f = JSON.parse(raw) as Partial<TransactionForm>;
    if (!f || (f.mode !== 'out' && f.mode !== 'in' && f.mode !== 'transfer')) {
      return null;
    }
    const todayS = ymd(getToday());
    return {
      id: typeof f.id === 'string' ? f.id : undefined,
      editingOrigin: f.editingOrigin,
      mode: f.mode,
      cat: typeof f.cat === 'string' ? f.cat : '',
      fromAcct: typeof f.fromAcct === 'string' ? f.fromAcct : '',
      toAcct: typeof f.toAcct === 'string' ? f.toAcct : '',
      acct: typeof f.acct === 'string' ? f.acct : '',
      expr: typeof f.expr === 'string' && f.expr ? f.expr : '0',
      note: typeof f.note === 'string' ? f.note : '',
      img: typeof f.img === 'string' ? f.img : '',
      pendingImgDataUrl:
        typeof f.pendingImgDataUrl === 'string' ? f.pendingImgDataUrl : undefined,
      imgRemoved: Boolean(f.imgRemoved),
      date: typeof f.date === 'string' ? f.date : todayS,
      initialDate: typeof f.initialDate === 'string' ? f.initialDate : todayS,
      created_at: typeof f.created_at === 'number' ? f.created_at : undefined,
      plan_id: typeof f.plan_id === 'string' ? f.plan_id : null,
      plan_item_id: typeof f.plan_item_id === 'string' ? f.plan_item_id : null,
      planReturnAction: f.planReturnAction ?? null,
    };
  } catch {
    return null;
  }
}

function formBaselineSignature(f: TransactionForm): string {
  return JSON.stringify({
    mode: f.mode,
    cat: f.cat,
    fromAcct: f.fromAcct,
    toAcct: f.toAcct,
    acct: f.acct,
    expr: f.expr,
    note: f.note.trim(),
    img: f.img,
    pending: Boolean(f.pendingImgDataUrl),
    imgRemoved: Boolean(f.imgRemoved),
    date: f.date,
  });
}

function isAddFormDirty(): boolean {
  const f = UI.form;
  if (!f) return false;
  if (f.id || f.planReturnAction) {
    return formBaselineSignature(f) !== addEditBaseline;
  }
  return (
    f.expr !== '0' ||
    f.note.trim() !== '' ||
    Boolean(f.pendingImgDataUrl) ||
    f.date !== f.initialDate
  );
}

function createPlanDraft(accts: Account[]): PlanFormState {
  const todayS = ymd(getToday());
  const firstAset = accts.find((a) => a.group === 'aset')?.id || '';
  return {
    id: null,
    type: 'target',
    name: '',
    icon_type: 'iconify',
    icon_value: 'mdi:flag-outline',
    icon_bg: ICON_BG_PALETTE[0],
    target_amount: 0,
    auto_target: true,
    deadline: '',
    account_id: firstAset,
    category_id: '',
    recur_every: 1,
    recur_unit: 'bulan',
    next_due: todayS,
    remind_days_before: 3,
    note: '',
    items: [],
  };
}

function planFormSignature(d: PlanFormState): string {
  return JSON.stringify({
    type: d.type,
    name: d.name.trim(),
    icon_type: d.icon_type,
    icon_value: d.icon_value,
    icon_bg: d.icon_bg,
    pending: Boolean(d.pendingIconDataUrl),
    target_amount: d.target_amount,
    auto_target: d.auto_target,
    deadline: d.deadline,
    account_id: d.account_id,
    category_id: d.category_id,
    recur_every: d.recur_every,
    recur_unit: d.recur_unit,
    next_due: d.next_due,
    remind_days_before: d.remind_days_before,
    note: d.note.trim(),
    items: d.items.map((it) => ({
      name: it.name.trim(),
      est_price: it.est_price,
      qty: it.qty,
    })),
  });
}

function isPlanFormDirty(): boolean {
  if (UI.planSubView?.k !== 'form') return false;
  return planFormSignature(UI.planSubView.draft) !== planFormBaseline;
}

function requestCancelPlanForm(): void {
  if (UI.planSubView?.k !== 'form') return;
  if (isPlanFormDirty()) {
    UI.modal = { k: 'discard-confirm', target: 'plan' };
    renderModalOnly();
    return;
  }
  const editId = UI.planSubView.draft.id;
  UI.planSubView = editId ? { k: 'detail', id: editId } : null;
  void refreshAndRender(false);
}

async function openPlanDetail(_planId: string): Promise<void> {
  UI.tab = 'laporan';
  UI.repTab = 'analisis';
  UI.planSubView = null;
  UI.modal = null;
  UI.form = null;
  clearAddDraft();
  await refreshAndRender(false);
  window.scrollTo(0, 0);
}

function openPlanTransactionInTambah(opts: {
  cats: Category[];
  accts: Account[];
  amount: number;
  categoryId: string | null;
  accountId: string;
  note: string;
  planId: string;
  planItemId: string | null;
  action: 'beli' | 'item' | 'perawatan';
  planName: string;
}): void {
  const todayS = ymd(getToday());
  const defaultOutCat =
    opts.categoryId && opts.cats.some((c) => c.id === opts.categoryId && c.kind === 'out')
      ? opts.categoryId
      : resolveDefaultCat(opts.cats, 'out', addDefaultsCache) ||
      opts.cats.find((c) => c.kind === 'out' && !c.hidden)?.id ||
      '';
  const toAcct = opts.accts.find((a) => a.id !== opts.accountId)?.id || '';
  const form: TransactionForm = {
    mode: 'out',
    cat: defaultOutCat,
    fromAcct: opts.accountId,
    toAcct,
    acct: opts.accountId,
    expr: opts.amount > 0 ? String(Math.round(opts.amount)) : '0',
    note: opts.note.slice(0, 120),
    img: '',
    imgRemoved: false,
    date: todayS,
    initialDate: todayS,
    plan_id: opts.planId,
    plan_item_id: opts.planItemId,
    planReturnAction: {
      planId: opts.planId,
      action: opts.action,
      planName: opts.planName,
    },
  };
  UI.prevTab = 'laporan';
  UI.tab = 'tambah';
  UI.modal = null;
  UI.noteEditing = false;
  UI.form = form;
  addEditBaseline = formBaselineSignature(form);
  persistAddDraft();
  if ($navRoot) {
    syncPersistentNav($navRoot, UI);
  }
  void refreshAndRender(false).then(() => window.scrollTo(0, 0));
}

function updatePlanAmountPadDom(
  m: Extract<ModalState, { k: 'plan-amount-pad' }>
): void {
  const ev = evaluateExpression(m.expr);
  const exprEl = document.getElementById('pap-expr-main');
  if (exprEl) {
    exprEl.textContent = formatExpressionDisplay(m.expr);
  }
  const subEl = document.getElementById('pap-expr-sub');
  if (subEl) {
    if (ev.hasOperator) {
      subEl.textContent = `= ${ev.roundedValue <= 0 ? '0' : formatNumberId(ev.roundedValue)}`;
      subEl.classList.toggle('warn', ev.roundedValue <= 0);
    } else {
      subEl.textContent = '';
      subEl.classList.remove('warn');
    }
  }
  const confirmEl = document.getElementById('pap-confirm');
  if (confirmEl) {
    const needsEval = ev.hasOperator;
    const enabled = needsEval ? true : ev.roundedValue >= 0;
    confirmEl.classList.toggle('is-disabled', !enabled);
    confirmEl.setAttribute('aria-disabled', enabled ? 'false' : 'true');
    confirmEl.setAttribute('aria-label', needsEval ? 'Hitung hasil' : 'Terapkan');
    confirmEl.innerHTML = needsEval
      ? '<span class="np-eq">=</span>'
      : `<span class="np-chk">${I.check}</span>`;
  }
}

function resolveDefaultCat(
  cats: Category[],
  kind: TxType,
  defaults: AddDefaultsSetting
): string {
  const visible = cats.filter((c) => c.kind === kind && !c.hidden);
  const prefId = kind === 'out' ? defaults.lastCatOut : defaults.lastCatIn;
  if (prefId && visible.some((c) => c.id === prefId)) {
    return prefId;
  }
  return '';
}

function createAddDraft(
  _cats: Category[],
  accts: Account[],
  defaults: AddDefaultsSetting
): TransactionForm {
  const todayS = ymd(getToday());
  const defaultAcct =
    (defaults.lastAcctId && accts.some((a) => a.id === defaults.lastAcctId)
      ? defaults.lastAcctId
      : accts[0]?.id) || '';
  const toAcct = accts.find((a) => a.id !== defaultAcct)?.id || '';
  return {
    mode: 'out',
    cat: '',
    fromAcct: defaultAcct,
    toAcct,
    acct: defaultAcct,
    expr: '0',
    note: '',
    img: '',
    imgRemoved: false,
    date: todayS,
    initialDate: todayS,
  };
}

function measureAddAmountTextWidth(text: string, fontSizePx: number): number {
  const exprEl = document.getElementById('add-expr-main');
  if (typeof document !== 'undefined' && exprEl) {
    try {
      if (!measureCanvasCtx) {
        const canvas = document.createElement('canvas');
        measureCanvasCtx = canvas.getContext('2d');
      }
      if (measureCanvasCtx) {
        const cs = window.getComputedStyle(exprEl);
        const family =
          cs.fontFamily || "'Sora', 'Plus Jakarta Sans', system-ui, sans-serif";
        const weight = cs.fontWeight || '700';
        measureCanvasCtx.font = `${weight} ${fontSizePx}px ${family}`;
        const measured = measureCanvasCtx.measureText(text).width;
        if (measured > 0) return measured;
      }
    } catch {
      // fallback ke estimator deterministik
    }
  }
  return estimateExpressionWidthPx(text, fontSizePx);
}

function fitAddAmountFontSize(): void {
  const exprEl = document.getElementById('add-expr-main');
  const wrap = exprEl?.parentElement;
  if (!exprEl || !wrap) return;
  const text = exprEl.textContent || '0';
  const avail = wrap.clientWidth;
  if (!(avail > 0)) return;

  const fit = computeAmountFontSizePx({
    text,
    availableWidthPx: Math.max(1, avail - 2),
    maxFontPx: 28,
    minFontPx: 18,
    stepPx: 1,
    measureWidth: measureAddAmountTextWidth,
  });

  let finalSize = fit.fontSizePx;
  exprEl.style.fontSize = `${finalSize}px`;
  while (finalSize > 18 && exprEl.scrollWidth > wrap.clientWidth) {
    finalSize -= 1;
    exprEl.style.fontSize = `${finalSize}px`;
  }
  const overflows = fit.overflows || exprEl.scrollWidth > wrap.clientWidth;
  exprEl.classList.toggle('is-overflowing', overflows);
}

function updateAddNumpadDom(): void {
  const f = UI.form;
  if (!f) return;
  const ev = evaluateExpression(f.expr);
  const exprEl = document.getElementById('add-expr-main');
  if (exprEl) {
    const formatted = formatExpressionDisplay(f.expr);
    const txtSpan = exprEl.querySelector<HTMLElement>('.add-expr-txt');
    if (txtSpan) {
      txtSpan.textContent = formatted;
    } else {
      exprEl.innerHTML = `<span class="add-expr-txt">${esc(formatted)}</span>`;
    }
    fitAddAmountFontSize();
  }
  const subEl = document.getElementById('add-expr-sub');
  if (subEl) {
    if (ev.hasOperator) {
      subEl.textContent = `= ${ev.roundedValue <= 0 ? '0' : formatNumberId(ev.roundedValue)}`;
      subEl.classList.toggle('warn', ev.roundedValue <= 0);
    } else {
      subEl.textContent = '';
      subEl.classList.remove('warn');
    }
  }
  const confirmEl = document.getElementById('np-confirm');
  if (confirmEl) {
    const cats = currentSnap?.cats || [];
    const accts = currentSnap?.accts || [];
    const targetValid =
      f.mode === 'transfer'
        ? Boolean(
          f.fromAcct &&
          f.toAcct &&
          f.fromAcct !== f.toAcct &&
          accts.some((a) => a.id === f.fromAcct) &&
          accts.some((a) => a.id === f.toAcct)
        )
        : Boolean(
          f.cat &&
          f.acct &&
          cats.some((c) => c.id === f.cat && c.kind === f.mode) &&
          accts.some((a) => a.id === f.acct)
        );
    const needsEval = ev.hasOperator;
    const enabled = needsEval ? true : ev.isPositive && targetValid;
    confirmEl.classList.toggle('is-disabled', !enabled);
    confirmEl.setAttribute('aria-disabled', enabled ? 'false' : 'true');
    confirmEl.setAttribute('aria-label', needsEval ? 'Hitung hasil' : 'Simpan');
    confirmEl.innerHTML = needsEval
      ? '<span class="np-eq">=</span>'
      : `<span class="np-chk">${I.check}</span>`;
  }
  persistAddDraft();
}

function updateKeyboardOffset(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const dock = document.querySelector<HTMLElement>('.add-dock');
  if (UI.tab !== 'tambah' || !dock) {
    document.documentElement.style.setProperty('--kb-offset', '0px');
    return;
  }
  const vv = window.visualViewport;
  const vvOverlap = vv
    ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
    : 0;
  const layoutShrunk = Math.max(0, baselineWindowHeight - window.innerHeight);
  const uncompensatedPluginKb = Math.max(0, reportedKeyboardHeightPx - layoutShrunk);
  const effectiveOffset =
    reportedKeyboardHeightPx > 0 || vvOverlap > 0
      ? Math.max(vvOverlap, uncompensatedPluginKb)
      : 0;
  document.documentElement.style.setProperty(
    '--kb-offset',
    `${Math.round(effectiveOffset)}px`
  );
}

function setNoteEditingState(active: boolean): void {
  if (UI.noteEditing === active) return;
  UI.noteEditing = active;
  const dock = document.querySelector('.add-dock');
  if (dock) {
    dock.classList.toggle('note-editing', active);
  }
  updateKeyboardOffset();
}

function syncAddNoteDraftFromDom(): void {
  const noteEl = document.getElementById('add-note') as HTMLInputElement | null;
  if (noteEl && UI.form) {
    const nextVal = noteEl.value.slice(0, 120);
    if (UI.form.note !== nextVal) {
      UI.form.note = nextVal;
      persistAddDraft();
    }
  }
}

function activateAddNoteFocus(): void {
  if (UI.tab !== 'tambah') return;
  const noteEl = document.getElementById('add-note') as HTMLInputElement | null;
  if (!noteEl) return;
  const now = performance.now();
  lastNoteFocusAt = now;
  noteFocusGuardUntil = Math.max(noteFocusGuardUntil, now + 450);

  if (document.activeElement !== noteEl) {
    noteEl.focus({ preventScroll: true });
  }

  if (noteEditingRafId !== null) {
    window.cancelAnimationFrame(noteEditingRafId);
  }
  noteEditingRafId = window.requestAnimationFrame(() => {
    noteEditingRafId = null;
    if (UI.tab === 'tambah' && document.activeElement === noteEl) {
      setNoteEditingState(true);
    }
  });

  if (Capacitor.isNativePlatform()) {
    void Keyboard.show().catch(() => { });
  }
}

function dismissAddKeyboard(restoreNumpad = true): void {
  if (noteEditingRafId !== null) {
    window.cancelAnimationFrame(noteEditingRafId);
    noteEditingRafId = null;
  }
  syncAddNoteDraftFromDom();
  const noteEl = document.getElementById('add-note') as HTMLInputElement | null;
  if (noteEl && document.activeElement === noteEl) {
    noteEl.blur();
  }
  if (restoreNumpad) {
    reportedKeyboardHeightPx = 0;
    setNoteEditingState(false);
    updateKeyboardOffset();
  }
  if (Capacitor.isNativePlatform()) {
    void Keyboard.hide().catch(() => { });
  }
}

function isDarkThemeResolved(theme?: ThemeMode): boolean {
  const th = theme ?? currentSnap?.theme ?? 'auto';
  const isSystemDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  return th === 'dark' || (th === 'auto' && isSystemDark);
}

async function applyTheme(theme?: ThemeMode): Promise<void> {
  const th = theme ?? currentSnap?.theme ?? 'auto';
  const root = document.documentElement;
  if (th === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', th);

  if (Capacitor.isNativePlatform()) {
    const isDark = isDarkThemeResolved(th);
    try {
      await StatusBar.setStyle({
        style: isDark ? Style.Dark : Style.Light,
      });
    } catch {
      // ignore on platforms without StatusBar
    }
  }
}

async function persistLastFilter(): Promise<void> {
  await SettingsRepo.saveLastFilter({
    filter: UI.filter,
    anchor: ymd(UI.anchor),
    from: UI.from,
    to: UI.to,
  });
}

const warmedImagePaths = new Set<string>();

function warmImageOnce(path: string): Promise<string> {
  if (!path || warmedImagePaths.has(path)) return Promise.resolve('');
  warmedImagePaths.add(path);
  return warmImageUrl(path);
}

async function buildSnapshot(): Promise<ViewSnapshot> {
  const today = getToday();
  const needCounts = UI.tab === 'saya';
  const [cats, accts, acctBalances, settings, recentIcons, allTx, allTransfers] =
    await Promise.all([
      CategoryRepo.getAll(),
      AccountRepo.getAll(),
      AppQueries.getAccountBalances(),
      SettingsRepo.getAll(),
      SettingsRepo.getRecentIcons(),
      needCounts ? TransactionRepo.getAll() : Promise.resolve([]),
      needCounts ? TransferRepo.getAll() : Promise.resolve([]),
    ]);

  addDefaultsCache = {
    lastCatOut: settings.last_cat_out || undefined,
    lastCatIn: settings.last_cat_in || undefined,
    lastAcctId: settings.last_acct_id || undefined,
  };

  await Promise.all([
    ...cats
      .filter((c) => c.icon_type === 'image' && Boolean(c.icon_value))
      .map((c) => warmImageOnce(c.icon_value)),
    preloadIconsUsedByApp([
      ...cats.filter((c) => c.icon_type === 'iconify').map((c) => c.icon_value),
    ]),
  ]);

  const themeRaw = settings.theme;
  const theme: ThemeMode =
    themeRaw === 'light' || themeRaw === 'dark' || themeRaw === 'auto'
      ? themeRaw
      : 'auto';

  const introRaw = settings.intro_mode;
  const seenIntro = settings.intro_seen === '1';
  const explicitIntro: IntroMode | null =
    introRaw === 'full' || introRaw === 'short' || introRaw === 'off'
      ? introRaw
      : null;
  const introMode: IntroMode = explicitIntro ?? (seenIntro ? 'short' : 'full');
  syncIntroHintCache(explicitIntro, seenIntro);

  const animMode: 'full' | 'eco' = settings.anim_mode === 'eco' ? 'eco' : 'full';
  setEcoMode(animMode === 'eco');

  const planReminderEnabled = settings.plan_reminder_enabled !== '0';
  const planReminderTime =
    settings.plan_reminder_time && /^\d{2}:\d{2}$/.test(settings.plan_reminder_time)
      ? settings.plan_reminder_time
      : '09:00';

  const snap: ViewSnapshot = {
    profileName: settings.profile_name || 'Pengguna',
    theme,
    introMode,
    animMode,
    hapticEnabled: settings.haptic_enabled !== '0',
    planReminderEnabled,
    planReminderTime,
    sample: settings.is_sample === '1',
    cats,
    accts,
    acctBalances,
    counts: {
      txCount: allTx.length,
      transferCount: allTransfers.length,
      catCount: cats.length,
      acctCount: accts.length,
      imgCount:
        allTx.filter((t) => Boolean(t.image_path)).length +
        allTransfers.filter((tr) => Boolean(tr.image_path)).length,
    },
    histRows: [],
    histTotals: { outTotal: 0, inTotal: 0, saldo: 0 },
    recentIcons,
  };

  if (UI.tab === 'riwayat') {
    const r = rangeOf(UI.filter, UI.anchor, UI.from, UI.to, today);
    const [histRows, histTotals] = await Promise.all([
      AppQueries.getHistoryEntriesInRange(r, UI.search),
      AppQueries.getPeriodTotals(r, UI.search),
    ]);
    snap.histRows = histRows;
    snap.histTotals = histTotals;

    if (UI.calOpen) {
      const ym = `${UI.calMonth.getFullYear()}-${pad(UI.calMonth.getMonth() + 1)}`;
      snap.calMonthTotals = await AppQueries.getDailyTotalsForMonth(ym);
    }
  } else if (UI.tab === 'grafik') {
    const r = rangeOf(UI.gRange, UI.gAnchor, UI.gFrom, UI.gTo, today);
    const breakdown = await AppQueries.getTotalsByCategory(r, UI.gType);
    snap.grafik = { breakdown };
  } else if (UI.tab === 'laporan') {
    if (UI.repTab === 'analisis') {
      const curRange = rangeOf('bulanan', UI.repMonth, undefined, undefined, today);
      const prevMonthDate = new Date(
        UI.repMonth.getFullYear(),
        UI.repMonth.getMonth() - 1,
        1
      );
      const prevRange = rangeOf('bulanan', prevMonthDate, undefined, undefined, today);
      const [
        curTotals,
        prevTotals,
        catBreak,
        sixMonthBuckets,
        budgetStatus,
        budget,
      ] = await Promise.all([
        AppQueries.getPeriodTotals(curRange),
        AppQueries.getPeriodTotals(prevRange),
        AppQueries.getTotalsByCategory(curRange, 'out'),
        AppQueries.getSixMonthStats(UI.repMonth),
        AppQueries.getBudgetUsage(UI.repMonth, today),
        BudgetRepo.get(),
      ]);

      snap.analisis = {
        curInc: curTotals.inTotal,
        curOut: curTotals.outTotal,
        curCount: (await AppQueries.getTransactionsInRange(curRange)).length,
        curDays: new Date(
          UI.repMonth.getFullYear(),
          UI.repMonth.getMonth() + 1,
          0
        ).getDate(),
        prevOut: prevTotals.outTotal,
        topCat: catBreak.rows[0] || null,
        sixMonthBuckets,
        budgetStatus,
        budgetTotal: budget.total,
      };
    } else if (UI.repTab === 'rekening') {
      const [netWorth, balances] = await Promise.all([
        AppQueries.getNetWorthFromDb(),
        Promise.resolve(acctBalances),
      ]);
      snap.rekening = { netWorth, balances };
    }
  } else if (UI.tab === 'tambah' && !UI.form) {
    UI.form = createAddDraft(cats, accts, addDefaultsCache);
    addEditBaseline = '';
    persistAddDraft();
  }

  if (UI.modal?.k === 'tx') {
    snap.modalTx = await AppQueries.getTransactionViewById(UI.modal.id);
    if (snap.modalTx?.image_path) {
      await warmImageUrl(snap.modalTx.image_path);
    }
  } else if (UI.modal?.k === 'transfer') {
    snap.modalTransfer = await AppQueries.getTransferViewById(UI.modal.id);
    if (snap.modalTransfer?.image_path) {
      await warmImageUrl(snap.modalTransfer.image_path);
    }
  }

  return snap;
}

function renderModalOnly(): void {
  if (!currentSnap) return;
  $modal.innerHTML = renderModalHtml(currentSnap, UI.modal, UI);
  hydrateDeferredIcons($modal);
  if (UI.modal?.k === 'icon-picker') {
    mountIconPicker(UI.modal);
  } else if (UI.modal?.k === 'icon-crop') {
    mountIconCropper(UI.modal);
  }
  onModalRendered($modal, UI.modal);
}

async function refreshAndRender(keepScroll = false): Promise<void> {
  const token = ++renderToken;
  const y = window.scrollY;
  const snap = await buildSnapshot();
  if (token !== renderToken) return;
  currentSnap = snap;
  await applyTheme(snap.theme);

  const activeId = (document.activeElement as HTMLElement | null)?.id;
  if (UI.tab === 'riwayat' && UI.searchOpen && activeId === 'q') {
    const hb = document.getElementById('hist-body');
    if (hb) hb.innerHTML = histBody(snap, UI);
    updateHistSummaryDom(snap);
    hydrateDeferredIcons($app);
    return;
  }

  document.body.classList.toggle('is-add-screen', UI.tab === 'tambah');
  const tabChanged = renderedTab !== null && renderedTab !== UI.tab;
  const repTabChanged =
    !tabChanged &&
    renderedTab === 'laporan' &&
    UI.tab === 'laporan' &&
    renderedRepTab !== null &&
    renderedRepTab !== UI.repTab;
  const direction = computeTabDirection(
    renderedTab,
    UI.tab,
    renderedRepTab,
    UI.repTab
  );

  $app.innerHTML = renderPageHtml(snap, UI);
  renderedTab = UI.tab;
  renderedRepTab = UI.repTab;

  if ($navRoot) {
    syncPersistentNav($navRoot, UI);
  }
  renderModalOnly();
  hydrateDeferredIcons($app);
  onPageRendered($app, { tabChanged, repTabChanged, direction });
  if (UI.tab === 'grafik') {
    syncGrafikTypeSeg($app, UI.gType, false);
    syncGrafikPeriodTabs($app, UI.gRange);
    syncGrafikPager($app, UI.gPage ?? 0, (nextIdx) => {
      UI.gPage = nextIdx;
    });
  }
  if (UI.tab === 'laporan') {
    syncReportSeg($app, UI.repTab, false);
  }
  if (UI.tab === 'saya') {
    syncThemeSeg($app, snap.theme === 'dark' ? 'dark' : 'light', false);
  }
  if (UI.tab === 'tambah' && UI.form) {
    syncAddTabs($app, UI.form.mode, false);
    fitAddAmountFontSize();
    updateKeyboardOffset();
  } else {
    document.documentElement.style.setProperty('--kb-offset', '0px');
  }
  if (keepScroll) window.scrollTo(0, y);
}

async function patchGrafikType(): Promise<void> {
  const body = document.getElementById('g-chart-body');
  if (!body || !currentSnap) {
    await refreshAndRender(true);
    return;
  }
  const today = getToday();
  const r = rangeOf(UI.gRange, UI.gAnchor, UI.gFrom, UI.gTo, today);
  const breakdown = await AppQueries.getTotalsByCategory(r, UI.gType);
  currentSnap.grafik = { breakdown };

  document.querySelectorAll<HTMLElement>('.g-type-seg button').forEach((btn) => {
    const active = btn.dataset.v === UI.gType;
    btn.classList.toggle('is-act', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  syncGrafikTypeSeg($app, UI.gType, true);
  body.innerHTML = grafikChartBody(currentSnap, UI);
  hydrateDeferredIcons(body);
  applySelectionBounce(body);
  syncGrafikPager($app, UI.gPage ?? 0, (nextIdx) => {
    UI.gPage = nextIdx;
  });
}

async function patchReportSubpage(): Promise<void> {
  const sub = document.getElementById('rep-subpage');
  if (!sub) {
    await refreshAndRender(false);
    return;
  }
  const snap = await buildSnapshot();
  currentSnap = snap;
  if ($navRoot) syncPersistentNav($navRoot, UI);
  document.querySelectorAll<HTMLElement>('.rep-seg button').forEach((btn) => {
    const active = btn.dataset.v === UI.repTab;
    btn.classList.toggle('is-act', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  syncReportSeg($app, UI.repTab, true);
  sub.innerHTML = reportSubpage(snap, UI);
  renderedRepTab = UI.repTab;
  hydrateDeferredIcons(sub);
  applySelectionBounce(sub);
}

function patchAddBody(preserveMidScroll = false): void {
  const body = document.getElementById('add-body');
  if (!body || !currentSnap || !UI.form) {
    void refreshAndRender(false);
    return;
  }
  const prevScrollTop = preserveMidScroll
    ? body.querySelector<HTMLElement>('.add-mid')?.scrollTop || 0
    : 0;
  document.querySelectorAll<HTMLElement>('.add-tabs button.add-tab').forEach((btn) => {
    const active = btn.dataset.v === UI.form!.mode;
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  syncAddTabs($app, UI.form.mode, true);
  body.innerHTML = addBody(currentSnap, UI);
  if (preserveMidScroll && prevScrollTop > 0) {
    const nextMid = body.querySelector<HTMLElement>('.add-mid');
    if (nextMid) nextMid.scrollTop = prevScrollTop;
  }
  hydrateDeferredIcons(body);
  applySelectionBounce(body);
  fitAddAmountFontSize();
  updateKeyboardOffset();
}

function updateHistSummaryDom(snap: ViewSnapshot): void {
  const vals = document.querySelectorAll<HTMLElement>('.hist-metrics .hm-val');
  if (vals.length === 3) {
    vals[0].textContent = Math.round(snap.histTotals.outTotal).toLocaleString('id-ID');
    vals[1].textContent = Math.round(snap.histTotals.inTotal).toLocaleString('id-ID');
    const s = Math.round(snap.histTotals.saldo);
    vals[2].textContent =
      s < 0 ? '-' + Math.abs(s).toLocaleString('id-ID') : s.toLocaleString('id-ID');
    vals[2].classList.toggle('out', s < 0);
  }
}

function go(tab: TabId): void {
  if (tab === 'tambah' && UI.tab !== 'tambah') {
    UI.prevTab = UI.tab;
    if (typeof window !== 'undefined' && reportedKeyboardHeightPx === 0) {
      baselineWindowHeight = window.innerHeight;
    }
  }
  if (tab !== 'tambah' && UI.tab === 'tambah') {
    dismissAddKeyboard(true);
  }
  UI.tab = tab;
  UI.searchOpen = false;
  UI.search = '';
  UI.gMenuOpen = false;
  UI.modal = null;
  UI.noteEditing = false;
  if (tab !== 'grafik') {
    resetGrafikIndicatorCache();
    resetGrafikTypeCache();
  }
  if (tab !== 'laporan') {
    resetReportSegCache();
  }
  if (tab !== 'saya') {
    resetThemeSegCache();
  }
  if (tab !== 'tambah') {
    resetAddTabCache();
  }

  if (tab === 'tambah') {
    const cats = currentSnap?.cats || [];
    const accts = currentSnap?.accts || [];
    UI.form = createAddDraft(cats, accts, addDefaultsCache);
    addEditBaseline = '';
    persistAddDraft();
  } else {
    UI.form = null;
    clearAddDraft();
  }

  if ($navRoot) {
    syncPersistentNav($navRoot, UI);
  }
  void refreshAndRender(false).then(() => window.scrollTo(0, 0));
}

function requestCancelAdd(): void {
  dismissAddKeyboard(true);
  if (isAddFormDirty()) {
    UI.modal = { k: 'discard-confirm' };
    renderModalOnly();
    return;
  }
  clearAddDraft();
  UI.form = null;
  go(UI.prevTab || 'riwayat');
}

function setPath(path: string, val: unknown): void {
  const p = path.split('.');
  const roots: Record<string, unknown> = {
    form: UI.form,
    modal: UI.modal,
    ui: UI,
  };
  let obj = roots[p[0]] as Record<string, unknown> | null | undefined;
  if (!obj) return;
  for (let i = 1; i < p.length - 1; i++) {
    if (obj[p[i]] == null) obj[p[i]] = {};
    obj = obj[p[i]] as Record<string, unknown>;
  }
  obj[p[p.length - 1]] = val;
}

async function openPeriodModal(): Promise<void> {
  const anchorStr = ymd(UI.anchor);
  UI.modal = {
    k: 'period',
    mode: UI.filter,
    viewYear: UI.anchor.getFullYear(),
    calMonth: `${UI.anchor.getFullYear()}-${pad(UI.anchor.getMonth() + 1)}`,
    selectedDate: anchorStr,
    from: UI.from,
    to: UI.to,
  };
  renderModalOnly();
}

async function handleAction(a: string, d: DOMStringMap): Promise<void> {
  const m = UI.modal;
  const cats = currentSnap?.cats || [];
  const accts = currentSnap?.accts || [];

  switch (a) {
    case 'tab':
      go(d.v as TabId);
      break;
    case 'menu':
      UI.modal = { k: 'menu' };
      renderModalOnly();
      break;
    case 'menu-go':
      if (d.v) go(d.v as TabId);
      break;
    case 'period-open':
      await openPeriodModal();
      break;
    case 'pm-mode':
      if (m && m.k === 'period' && d.v) {
        m.mode = d.v as HistoryFilter;
        renderModalOnly();
      }
      break;
    case 'pm-year':
    case 'pm-decade':
      if (m && m.k === 'period') {
        m.viewYear += Number(d.dir || 0);
        renderModalOnly();
      }
      break;
    case 'pm-calnav':
      if (m && m.k === 'period') {
        const [y, mo] = m.calMonth.split('-').map(Number);
        const dt = new Date(y, mo - 1 + Number(d.dir || 0), 1);
        m.calMonth = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}`;
        renderModalOnly();
      }
      break;
    case 'pm-pick-month':
      if (m && m.k === 'period') {
        const monthIdx = Number(d.m || 0);
        UI.filter = 'bulanan';
        UI.anchor = new Date(m.viewYear, monthIdx, 1);
        UI.modal = null;
        await persistLastFilter();
        await refreshAndRender(true);
      }
      break;
    case 'pm-pick-year':
      if (m && m.k === 'period') {
        const yearVal = Number(d.y || new Date().getFullYear());
        UI.filter = 'tahunan';
        UI.anchor = new Date(yearVal, 0, 1);
        UI.modal = null;
        await persistLastFilter();
        await refreshAndRender(true);
      }
      break;
    case 'pm-pick-day':
      if (m && m.k === 'period' && d.d) {
        UI.filter = m.mode === 'mingguan' ? 'mingguan' : 'harian';
        UI.anchor = parseDate(d.d);
        UI.modal = null;
        await persistLastFilter();
        await refreshAndRender(true);
      }
      break;
    case 'pm-apply-range':
      if (m && m.k === 'period') {
        UI.filter = 'periode';
        UI.from = m.from;
        UI.to = m.to;
        UI.modal = null;
        await persistLastFilter();
        await refreshAndRender(true);
      }
      break;
    case 'shift':
      if (UI.filter === 'periode') break;
      UI.anchor = shiftAnchor(UI.filter, UI.anchor, Number(d.dir || 0));
      await persistLastFilter();
      await refreshAndRender(true);
      break;
    case 'search':
      UI.searchOpen = !UI.searchOpen;
      if (!UI.searchOpen) UI.search = '';
      await refreshAndRender(true);
      if (UI.searchOpen) {
        setTimeout(() => {
          document.getElementById('q')?.focus();
        }, 0);
      }
      break;
    case 'cal':
      UI.calOpen = !UI.calOpen;
      if (UI.calOpen) UI.calMonth = monthStart(UI.anchor);
      await refreshAndRender(true);
      break;
    case 'calnav':
      UI.calMonth = new Date(
        UI.calMonth.getFullYear(),
        UI.calMonth.getMonth() + Number(d.dir || 0),
        1
      );
      await refreshAndRender(true);
      break;
    case 'calpick':
      UI.filter = 'harian';
      if (d.d) UI.anchor = parseDate(d.d);
      UI.calOpen = false;
      await persistLastFilter();
      await refreshAndRender(true);
      break;
    case 'tx': {
      const id = d.id;
      if (!id) break;
      UI.modal = { k: 'tx', id, confirm: false };
      if (currentSnap) {
        currentSnap.modalTx = await AppQueries.getTransactionViewById(id);
        if (currentSnap.modalTx?.image_path) {
          await warmImageUrl(currentSnap.modalTx.image_path);
        }
      }
      renderModalOnly();
      break;
    }
    case 'tr': {
      const id = d.id;
      if (!id) break;
      UI.modal = { k: 'transfer', id, confirm: false };
      if (currentSnap) {
        currentSnap.modalTransfer = await AppQueries.getTransferViewById(id);
        if (currentSnap.modalTransfer?.image_path) {
          await warmImageUrl(currentSnap.modalTransfer.image_path);
        }
      }
      renderModalOnly();
      break;
    }
    case 'close':
      UI.modal = null;
      renderModalOnly();
      break;
    case 'g-type':
      UI.gType = d.v as TxType;
      UI.gMenuOpen = false;
      await patchGrafikType();
      break;
    case 'g-menu-toggle':
      UI.gMenuOpen = !UI.gMenuOpen;
      await refreshAndRender(true);
      break;
    case 'g-range-menu': {
      const nextRange = (d.v as ChartRange) || 'bulanan';
      const today = getToday();
      UI.gRange = nextRange;
      UI.gAnchor = new Date(today);
      UI.gFrom = ymd(monthStart(today));
      UI.gTo = ymd(today);
      UI.gMenuOpen = false;
      await refreshAndRender(true);
      break;
    }
    case 'g-period-pick':
      if (d.d) UI.gAnchor = parseDate(d.d);
      UI.gMenuOpen = false;
      await refreshAndRender(true);
      break;
    case 'g-page': {
      const idx = Math.max(0, Math.min(2, Number(d.v || 0)));
      UI.gPage = idx;
      scrollGrafikPagerTo($app, idx);
      break;
    }

    /* ---------- Halaman Tambah / Ubah baru ---------- */
    case 'add-cancel':
      requestCancelAdd();
      break;
    case 'add-discard':
      UI.modal = null;
      clearAddDraft();
      UI.form = null;
      go(UI.prevTab || 'riwayat');
      break;
    case 'add-tab': {
      if (!UI.form || !d.v) break;
      const nextMode = d.v as AddTabType;
      if (UI.form.mode === nextMode) break;
      if (UI.form.planReturnAction && nextMode !== 'out') {
        toast('Realisasi rencana dicatat sebagai pengeluaran');
        break;
      }
      if (UI.form.id) {
        if (UI.form.editingOrigin === 'transfer' && nextMode !== 'transfer') {
          toast('Transfer tidak dapat diubah menjadi transaksi biasa');
          break;
        }
        if (UI.form.editingOrigin === 'tx' && nextMode === 'transfer') {
          toast('Transaksi tidak dapat diubah menjadi transfer');
          break;
        }
      }
      UI.form.mode = nextMode;
      if (nextMode === 'transfer') {
        if (!UI.form.fromAcct) UI.form.fromAcct = accts[0]?.id || '';
        if (!UI.form.toAcct || UI.form.toAcct === UI.form.fromAcct) {
          UI.form.toAcct = accts.find((a) => a.id !== UI.form!.fromAcct)?.id || '';
        }
        UI.form.transferPadOpen = false;
      } else {
        const curMatches = cats.some(
          (c) => c.id === UI.form!.cat && c.kind === nextMode && !c.hidden
        );
        if (!curMatches) {
          UI.form.cat = '';
        }
      }
      persistAddDraft();
      patchAddBody();
      break;
    }
    case 'add-amt-toggle-pad': {
      if (!UI.form || UI.form.mode !== 'transfer') break;
      dismissAddKeyboard(true);
      UI.form.transferPadOpen = !UI.form.transferPadOpen;
      persistAddDraft();
      patchAddBody(true);
      break;
    }
    case 'add-cat-pick': {
      if (!UI.form || !d.id) break;
      const picked = cats.find((c) => c.id === d.id && c.kind === UI.form!.mode);
      if (!picked) break;
      haptic();
      if (UI.form.cat === picked.id) {
        dismissAddKeyboard(true);
        UI.form.cat = '';
      } else {
        UI.form.cat = picked.id;
      }
      persistAddDraft();
      patchAddBody(true);
      break;
    }
    case 'add-cat-manage': {
      dismissAddKeyboard(true);
      const kind: TxType = UI.form?.mode === 'in' ? 'in' : 'out';
      UI.modal = { k: 'cat-manage', kind };
      renderModalOnly();
      break;
    }
    case 'cm-kind':
      if (m && m.k === 'cat-manage' && d.v) {
        m.kind = d.v as TxType;
        renderModalOnly();
      }
      break;
    case 'cm-add':
      if (m && m.k === 'cat-manage') {
        UI.modal = {
          k: 'cat',
          id: null,
          name: '',
          kind: m.kind,
          icon_type: 'iconify',
          icon_value: 'mdi:tag-outline',
          icon_bg: ICON_BG_PALETTE[0],
          returnToCatManage: true,
        };
        renderModalOnly();
      }
      break;
    case 'cm-edit': {
      if (!m || m.k !== 'cat-manage' || !d.id) break;
      const c = cats.find((x) => x.id === d.id);
      if (!c) break;
      UI.modal = {
        k: 'cat',
        id: c.id,
        name: c.name,
        kind: c.kind,
        icon_type: c.icon_type,
        icon_value: c.icon_value,
        icon_bg: c.icon_bg,
        hidden: c.hidden,
        returnToCatManage: true,
      };
      renderModalOnly();
      break;
    }
    case 'cm-toggle-hide': {
      if (!m || m.k !== 'cat-manage' || !d.id) break;
      const c = cats.find((x) => x.id === d.id);
      if (!c) break;
      const nextHidden = !c.hidden;
      await CategoryRepo.setHidden(c.id, nextHidden);
      if (nextHidden && UI.form?.cat === c.id) {
        UI.form.cat = '';
        persistAddDraft();
      }
      await refreshAndRender(true);
      toast(nextHidden ? `"${c.name}" disembunyikan` : `"${c.name}" ditampilkan`);
      break;
    }
    case 'cat-back-or-close':
      if (m && m.k === 'cat' && m.returnToCatManage) {
        UI.modal = { k: 'cat-manage', kind: m.kind };
        renderModalOnly();
      } else {
        UI.modal = null;
        renderModalOnly();
      }
      break;
    case 'add-pick-acct':
      dismissAddKeyboard(true);
      if (UI.form) {
        UI.modal = { k: 'acct-pick', target: 'acct', selectedId: UI.form.acct };
        renderModalOnly();
      }
      break;
    case 'add-pick-from':
      dismissAddKeyboard(true);
      if (UI.form) {
        UI.modal = { k: 'acct-pick', target: 'from', selectedId: UI.form.fromAcct };
        renderModalOnly();
      }
      break;
    case 'add-pick-to':
      dismissAddKeyboard(true);
      if (UI.form) {
        UI.modal = { k: 'acct-pick', target: 'to', selectedId: UI.form.toAcct };
        renderModalOnly();
      }
      break;
    case 'ap-select': {
      if (!m || m.k !== 'acct-pick' || !d.id) break;
      if (m.target === 'plan') {
        const picked = accts.find((a) => a.id === d.id);
        if (!picked || picked.group !== 'aset') {
          toast('Hanya rekening aset yang dapat dipakai untuk rencana');
          break;
        }
        if (UI.planSubView?.k === 'form') {
          UI.planSubView.draft.account_id = picked.id;
        }
        UI.modal = null;
        await refreshAndRender(true);
        break;
      }
      if (!UI.form) break;
      if (m.target === 'acct') {
        UI.form.acct = d.id;
      } else if (m.target === 'from') {
        if (d.id === UI.form.toAcct) {
          UI.form.toAcct = UI.form.fromAcct;
        }
        UI.form.fromAcct = d.id;
      } else {
        if (d.id === UI.form.fromAcct) {
          UI.form.fromAcct = UI.form.toAcct;
        }
        UI.form.toAcct = d.id;
      }
      UI.modal = null;
      persistAddDraft();
      await refreshAndRender(true);
      break;
    }
    case 'add-swap-accts':
      if (UI.form && accts.length >= 2) {
        haptic();
        const tmp = UI.form.fromAcct;
        UI.form.fromAcct = UI.form.toAcct;
        UI.form.toAcct = tmp;
        persistAddDraft();
        await refreshAndRender(true);
      }
      break;
    case 'add-date-open': {
      dismissAddKeyboard(true);
      if (!UI.form) break;
      const cur = parseDate(UI.form.date);
      UI.modal = {
        k: 'date-pick',
        selectedDate: ymd(cur),
        viewYear: cur.getFullYear(),
        viewMonth: cur.getMonth(),
        ymOpen: false,
      };
      renderModalOnly();
      break;
    }
    case 'dp-toggle-ym':
      if (m && m.k === 'date-pick') {
        m.ymOpen = !m.ymOpen;
        renderModalOnly();
      }
      break;
    case 'dp-month':
      if (m && m.k === 'date-pick') {
        const next = new Date(m.viewYear, m.viewMonth + Number(d.dir || 0), 1);
        m.viewYear = next.getFullYear();
        m.viewMonth = next.getMonth();
        renderModalOnly();
      }
      break;
    case 'dp-year':
      if (m && m.k === 'date-pick') {
        m.viewYear += Number(d.dir || 0);
        renderModalOnly();
      }
      break;
    case 'dp-set-month':
      if (m && m.k === 'date-pick' && d.m !== undefined) {
        m.viewMonth = Number(d.m);
        m.ymOpen = false;
        renderModalOnly();
      }
      break;
    case 'dp-day':
      if (m && m.k === 'date-pick' && d.d) {
        m.selectedDate = d.d;
        renderModalOnly();
      }
      break;
    case 'dp-confirm':
      if (m && m.k === 'date-pick') {
        if (m.returnTo === 'plan-deadline' && UI.planSubView?.k === 'form') {
          UI.planSubView.draft.deadline = m.selectedDate;
          UI.modal = null;
          await refreshAndRender(true);
        } else if (m.returnTo === 'plan-due' && UI.planSubView?.k === 'form') {
          UI.planSubView.draft.next_due = m.selectedDate;
          UI.modal = null;
          await refreshAndRender(true);
        } else if (m.returnTo === 'plan-deposit' && depositPadReturnModal) {
          depositPadReturnModal.date = m.selectedDate;
          UI.modal = depositPadReturnModal;
          depositPadReturnModal = null;
          renderModalOnly();
        } else if (UI.form) {
          UI.form.date = m.selectedDate;
          UI.modal = null;
          persistAddDraft();
          await refreshAndRender(true);
        }
      }
      break;
    case 'add-photo-pick':
      dismissAddKeyboard(true);
      if (UI.form) {
        UI.modal = { k: 'photo-pick' };
        renderModalOnly();
      }
      break;
    case 'add-photo-gallery':
    case 'add-photo-camera': {
      if (!UI.form) break;
      const source = a === 'add-photo-camera' ? 'camera' : 'gallery';
      try {
        const dataUrl = await pickCompressedImage(source, 1280, 0.75);
        UI.modal = null;
        if (dataUrl && UI.form) {
          UI.form.pendingImgDataUrl = dataUrl;
          UI.form.imgRemoved = false;
          persistAddDraft();
        }
        await refreshAndRender(true);
      } catch (err: unknown) {
        UI.modal = null;
        renderModalOnly();
        toast(err instanceof Error ? err.message : 'Gambar tidak bisa diambil');
      }
      break;
    }
    case 'add-photo-del':
      if (UI.form) {
        UI.form.pendingImgDataUrl = undefined;
        UI.form.imgRemoved = true;
        if (UI.modal?.k === 'photo-pick') UI.modal = null;
        persistAddDraft();
        await refreshAndRender(true);
      }
      break;
    case 'np-digit':
      if (UI.form && d.v) {
        haptic();
        UI.form.expr = appendDigit(UI.form.expr, d.v);
        updateAddNumpadDom();
      }
      break;
    case 'np-000':
      if (UI.form) {
        haptic();
        UI.form.expr = appendTripleZero(UI.form.expr);
        updateAddNumpadDom();
      }
      break;
    case 'np-comma':
      if (UI.form) {
        haptic();
        UI.form.expr = appendComma(UI.form.expr);
        updateAddNumpadDom();
      }
      break;
    case 'np-op':
      if (UI.form && (d.v === '+' || d.v === '-')) {
        haptic();
        UI.form.expr = appendOperator(UI.form.expr, d.v);
        updateAddNumpadDom();
      }
      break;
    case 'np-back':
      if (suppressNextBackClick) {
        suppressNextBackClick = false;
        break;
      }
      if (UI.form) {
        haptic();
        UI.form.expr = backspaceExpression(UI.form.expr);
        updateAddNumpadDom();
      }
      break;
    case 'np-confirm': {
      const f = UI.form;
      if (!f) break;
      const ev = evaluateExpression(f.expr);
      if (ev.hasOperator) {
        haptic();
        const collapsed = collapseExpressionToResult(f.expr);
        f.expr = collapsed;
        updateAddNumpadDom();
        if (collapsed === '0') {
          toast('Hasil perhitungan harus lebih dari 0');
        }
        break;
      }
      if (!ev.isPositive) {
        toast('Isi jumlah lebih dari 0');
        break;
      }

      if (f.mode === 'transfer') {
        if (!f.fromAcct || !f.toAcct || f.fromAcct === f.toAcct) {
          toast('Pilih rekening asal dan tujuan yang berbeda');
          break;
        }
        const prev = f.id ? await TransferRepo.getById(f.id) : null;
        const prevImg = prev?.image_path || '';
        let finalImgPath = f.imgRemoved ? '' : prevImg;
        if (f.pendingImgDataUrl) {
          finalImgPath = await saveImageFile(f.pendingImgDataUrl);
        }
        const now = Date.now();
        const rec: Transfer = {
          id: f.id || uid(),
          date: f.date,
          amount: ev.roundedValue,
          from_account_id: f.fromAcct,
          to_account_id: f.toAcct,
          note: (f.note || '').trim(),
          image_path: finalImgPath,
          created_at: f.created_at ?? prev?.created_at ?? now,
          updated_at: now,
        };
        await TransferRepo.upsert(rec, prevImg);
        await SettingsRepo.saveAddDefaults({ lastAcctId: f.fromAcct });
        haptic();
        toast('Tersimpan');
        clearAddDraft();
        UI.form = null;
        UI.filter = 'bulanan';
        UI.anchor = parseDate(rec.date);
        await persistLastFilter();
        go('riwayat');
        break;
      }

      // Pengeluaran atau Pemasukan
      const cat = cats.find((c) => c.id === f.cat && c.kind === f.mode);
      if (!cat) {
        toast('Pilih kategori terlebih dahulu');
        break;
      }
      if (!f.acct || !accts.some((x) => x.id === f.acct)) {
        toast('Pilih rekening terlebih dahulu');
        break;
      }

      const prevTx = f.id ? await TransactionRepo.getById(f.id) : null;
      const prevImgPath = prevTx?.image_path || '';
      let finalImgPath = f.imgRemoved ? '' : prevImgPath;
      if (f.pendingImgDataUrl) {
        finalImgPath = await saveImageFile(f.pendingImgDataUrl);
      }

      const now = Date.now();
      const rec: Transaction = {
        id: f.id || uid(),
        date: f.date,
        kind: cat.kind,
        amount: ev.roundedValue,
        category_id: cat.id,
        account_id: f.acct,
        note: (f.note || '').trim(),
        image_path: finalImgPath,
        plan_id: f.plan_id ?? prevTx?.plan_id ?? null,
        plan_item_id: f.plan_item_id ?? prevTx?.plan_item_id ?? null,
        created_at: f.created_at ?? prevTx?.created_at ?? now,
        updated_at: now,
      };

      if (f.planReturnAction && rec.plan_id) {
        const planId = f.planReturnAction.planId;
        await PlanRepo.recordPlanTransaction(rec, {
          previousImgPath: prevImgPath,
          action: f.planReturnAction.action,
        });
        await SettingsRepo.saveAddDefaults({
          lastCatOut: cat.kind === 'out' ? cat.id : undefined,
          lastCatIn: cat.kind === 'in' ? cat.id : undefined,
          lastAcctId: f.acct,
        });
        await rescheduleAllPlanReminders();
        haptic();
        toast('Tersimpan');
        await openPlanDetail(planId);
        break;
      }

      await TransactionRepo.upsert(rec, prevImgPath);
      await SettingsRepo.saveAddDefaults({
        lastCatOut: cat.kind === 'out' ? cat.id : undefined,
        lastCatIn: cat.kind === 'in' ? cat.id : undefined,
        lastAcctId: f.acct,
      });

      haptic();
      toast('Tersimpan');
      clearAddDraft();
      UI.form = null;
      UI.filter = 'bulanan';
      UI.anchor = parseDate(rec.date);
      await persistLastFilter();
      go('riwayat');
      break;
    }

    /* ---------- Edit Kategori & Ikon Picker ---------- */
    case 'cat-mtype':
      if (m && m.k === 'cat') {
        m.kind = d.v as TxType;
        renderModalOnly();
      }
      break;
    case 'cat-open-icon-picker':
      if (m && m.k === 'cat') {
        UI.modal = {
          k: 'icon-picker',
          returnTo: 'cat',
          catSnapshot: {
            id: m.id,
            name: m.name,
            kind: m.kind,
            icon_type: m.icon_type,
            icon_value: m.icon_value,
            icon_bg: m.icon_bg,
            hidden: m.hidden,
            pendingIconDataUrl: m.pendingIconDataUrl,
            returnToCatManage: m.returnToCatManage,
          },
          activeSet: 'all',
          activeGroup: null,
          query: '',
          emojiInput: m.icon_type === 'emoji' ? m.icon_value : '',
          selectedType: m.icon_type,
          selectedValue: m.icon_value,
          selectedBg: m.icon_bg || ICON_BG_PALETTE[0],
          pendingCustomDataUrl: m.pendingIconDataUrl,
        };
        renderModalOnly();
      }
      break;
    case 'ip-cancel':
      if (m && m.k === 'icon-picker') {
        if (m.returnTo === 'plan') {
          UI.modal = null;
          renderModalOnly();
          break;
        }
        const s = m.catSnapshot;
        if (s) {
          UI.modal = {
            k: 'cat',
            id: s.id,
            name: s.name,
            kind: s.kind,
            icon_type: s.icon_type,
            icon_value: s.icon_value,
            icon_bg: s.icon_bg,
            hidden: s.hidden,
            pendingIconDataUrl: s.pendingIconDataUrl,
            returnToCatManage: s.returnToCatManage,
          };
          renderModalOnly();
        }
      }
      break;
    case 'ip-bg':
      if (m && m.k === 'icon-picker' && d.v) {
        m.selectedBg = d.v;
        const previewSlot = document.querySelector('.ip-preview-row .cat-ico');
        if (previewSlot) {
          previewSlot.outerHTML = renderCategoryIcon({
            icon_type: m.selectedType,
            icon_value: m.selectedValue,
            icon_bg: m.selectedBg,
            pendingDataUrl: m.pendingCustomDataUrl,
            sizePx: 54,
            preserveBg: true,
          });
        }
        document.querySelectorAll<HTMLElement>('.swatches .swatch').forEach((el) => {
          el.setAttribute('aria-pressed', el.dataset.v === d.v ? 'true' : 'false');
        });
      }
      break;
    case 'ip-set':
      if (m && m.k === 'icon-picker' && d.v) {
        m.activeSet = d.v as 'all' | IconSetPrefix;
        renderModalOnly();
      }
      break;
    case 'ip-group':
      if (m && m.k === 'icon-picker' && d.v !== undefined) {
        const bit = Number(d.v);
        m.activeGroup = m.activeGroup === bit ? null : bit;
        renderModalOnly();
      }
      break;
    case 'ip-pick':
      if (m && m.k === 'icon-picker' && d.v) {
        m.selectedType = 'iconify';
        m.selectedValue = d.v;
        m.pendingCustomDataUrl = undefined;
        updateIconPickerSelectionVisual(d.v);
        const previewSlot = document.querySelector('.ip-preview-row .cat-ico');
        if (previewSlot) {
          previewSlot.outerHTML = renderCategoryIcon({
            icon_type: m.selectedType,
            icon_value: m.selectedValue,
            icon_bg: m.selectedBg,
            sizePx: 54,
            preserveBg: true,
          });
          hydrateDeferredIcons(document.querySelector('.ip-preview-row')!);
        }
      }
      break;
    case 'ip-pick-recent':
      if (m && m.k === 'icon-picker' && d.val && d.type) {
        m.selectedType = d.type as 'iconify' | 'emoji';
        m.selectedValue = d.val;
        m.pendingCustomDataUrl = undefined;
        renderModalOnly();
      }
      break;
    case 'ip-use-emoji':
      if (m && m.k === 'icon-picker') {
        const inputEl = document.getElementById('ip-emoji') as HTMLInputElement | null;
        const val = (inputEl?.value ?? m.emojiInput).trim();
        if (!val) {
          toast('Ketik emoji terlebih dahulu');
          break;
        }
        m.emojiInput = val;
        m.selectedType = 'emoji';
        m.selectedValue = val;
        m.pendingCustomDataUrl = undefined;
        renderModalOnly();
      }
      break;
    case 'ip-custom-gallery':
    case 'ip-custom-camera':
      if (m && m.k === 'icon-picker') {
        const source = a === 'ip-custom-camera' ? 'camera' : 'gallery';
        try {
          const dataUrl = await pickRawImageDataUrl(source);
          if (dataUrl) {
            UI.modal = {
              k: 'icon-crop',
              returnModal: m,
              sourceDataUrl: dataUrl,
            };
            renderModalOnly();
          }
        } catch (err: unknown) {
          toast(err instanceof Error ? err.message : 'Gambar tidak dapat dipilih');
        }
      }
      break;
    case 'crop-cancel':
      if (m && m.k === 'icon-crop') {
        UI.modal = m.returnModal;
        renderModalOnly();
      }
      break;
    case 'crop-apply':
      if (m && m.k === 'icon-crop') {
        const cropped = exportCropped128DataUrl();
        if (!cropped) {
          toast('Gambar belum siap dipotong');
          break;
        }
        const picker = m.returnModal;
        picker.selectedType = 'image';
        picker.selectedValue = '';
        picker.pendingCustomDataUrl = cropped;
        UI.modal = picker;
        renderModalOnly();
      }
      break;
    case 'ip-apply':
      if (m && m.k === 'icon-picker') {
        if (m.selectedType !== 'image' && m.selectedValue) {
          await SettingsRepo.pushRecentIcon({
            icon_type: m.selectedType,
            icon_value: m.selectedValue,
          });
        }
        if (m.returnTo === 'plan') {
          if (UI.planSubView?.k === 'form') {
            UI.planSubView.draft.icon_type = m.selectedType;
            UI.planSubView.draft.icon_value = m.selectedValue;
            UI.planSubView.draft.icon_bg = m.selectedBg;
            UI.planSubView.draft.pendingIconDataUrl = m.pendingCustomDataUrl;
          }
          UI.modal = null;
          await refreshAndRender(true);
          break;
        }
        const s = m.catSnapshot;
        if (s) {
          UI.modal = {
            k: 'cat',
            id: s.id,
            name: s.name,
            kind: s.kind,
            icon_type: m.selectedType,
            icon_value: m.selectedValue,
            icon_bg: m.selectedBg,
            hidden: s.hidden,
            pendingIconDataUrl: m.pendingCustomDataUrl,
            returnToCatManage: s.returnToCatManage,
          };
          renderModalOnly();
        }
      }
      break;
    case 'pickicon':
      if (m && m.k === 'acct' && d.v) {
        m.icon_type = 'emoji';
        m.icon_value = d.v;
        renderModalOnly();
      }
      break;
    case 'cat-save': {
      if (!m || m.k !== 'cat') break;
      const nm = (m.name || '').trim();
      if (!nm) {
        toast('Isi nama kategori');
        break;
      }
      const edited = Boolean(m.id);
      let finalIconType = m.icon_type;
      let finalIconVal = m.icon_value;

      if (m.icon_type === 'image' && m.pendingIconDataUrl) {
        finalIconType = 'image';
        finalIconVal = await saveCategoryIconFile(m.pendingIconDataUrl);
      }

      if (m.id) {
        const existing = await CategoryRepo.getById(m.id);
        if (existing) {
          await CategoryRepo.upsert({
            ...existing,
            name: nm,
            icon_type: finalIconType,
            icon_value: finalIconVal,
            icon_bg: m.icon_bg || DEFAULT_CAT_BG_BY_ID[existing.id] || '#3f7a68',
          });
        }
      } else {
        const newId = uid();
        await CategoryRepo.upsert(
          {
            id: newId,
            name: nm,
            kind: m.kind,
            icon_type: finalIconType,
            icon_value: finalIconVal,
            icon_bg: m.icon_bg || '#3f7a68',
            hidden: false,
          },
          cats.length
        );
        if (UI.form && UI.form.mode === m.kind) {
          UI.form.cat = newId;
          persistAddDraft();
        }
      }

      UI.modal = m.returnToCatManage ? { k: 'cat-manage', kind: m.kind } : null;
      toast(edited ? 'Kategori diperbarui' : 'Kategori ditambahkan');
      await refreshAndRender(true);
      break;
    }
    case 'cat-del': {
      if (!m || m.k !== 'cat' || !m.id) break;
      if (!m.confirm) {
        m.confirm = true;
        renderModalOnly();
        break;
      }
      await CategoryRepo.delete(m.id);
      if (UI.form?.cat === m.id) {
        UI.form.cat = '';
        persistAddDraft();
      }
      UI.modal = m.returnToCatManage ? { k: 'cat-manage', kind: m.kind } : null;
      toast('Kategori dihapus · transaksi lama menjadi Tanpa kategori');
      await refreshAndRender(true);
      break;
    }

    /* ---------- Edit & Hapus dari Detail Riwayat ---------- */
    case 'tx-edit': {
      if (!m || m.k !== 'tx') break;
      const t = await TransactionRepo.getById(m.id);
      if (!t) break;
      if (t.image_path) await warmImageUrl(t.image_path);
      UI.prevTab = UI.tab;
      const form: TransactionForm = {
        id: t.id,
        editingOrigin: 'tx',
        mode: t.kind,
        cat: t.category_id || '',
        fromAcct: t.account_id,
        toAcct: accts.find((a) => a.id !== t.account_id)?.id || '',
        acct: t.account_id,
        expr: String(t.amount),
        note: t.note,
        img: t.image_path,
        imgRemoved: false,
        date: t.date,
        initialDate: t.date,
        created_at: t.created_at,
        plan_id: t.plan_id ?? null,
        plan_item_id: t.plan_item_id ?? null,
      };
      UI.form = form;
      addEditBaseline = formBaselineSignature(form);
      persistAddDraft();
      UI.tab = 'tambah';
      UI.modal = null;
      UI.noteEditing = false;
      await refreshAndRender(false);
      window.scrollTo(0, 0);
      break;
    }
    case 'tx-del': {
      if (!m || m.k !== 'tx') break;
      if (!m.confirm) {
        m.confirm = true;
        renderModalOnly();
        break;
      }
      await TransactionRepo.delete(m.id);
      UI.modal = null;
      toast('Transaksi dihapus');
      await refreshAndRender(true);
      break;
    }
    case 'tr-edit': {
      if (!m || m.k !== 'transfer') break;
      const tr = await TransferRepo.getById(m.id);
      if (!tr) break;
      if (tr.image_path) await warmImageUrl(tr.image_path);
      UI.prevTab = UI.tab;
      const form: TransactionForm = {
        id: tr.id,
        editingOrigin: 'transfer',
        mode: 'transfer',
        cat: '',
        fromAcct: tr.from_account_id,
        toAcct: tr.to_account_id,
        acct: tr.from_account_id,
        expr: String(tr.amount),
        note: tr.note,
        img: tr.image_path,
        imgRemoved: false,
        date: tr.date,
        initialDate: tr.date,
        created_at: tr.created_at,
      };
      UI.form = form;
      addEditBaseline = formBaselineSignature(form);
      persistAddDraft();
      UI.tab = 'tambah';
      UI.modal = null;
      UI.noteEditing = false;
      await refreshAndRender(false);
      window.scrollTo(0, 0);
      break;
    }
    case 'tr-del': {
      if (!m || m.k !== 'transfer') break;
      if (!m.confirm) {
        m.confirm = true;
        renderModalOnly();
        break;
      }
      await TransferRepo.delete(m.id);
      UI.modal = null;
      toast('Transfer dihapus');
      await refreshAndRender(true);
      break;
    }

    /* ---------- Laporan, Anggaran, Rekening, Rencana, Saya ---------- */
    case 'rep-tab':
      UI.repTab = d.v === 'rekening' ? 'rekening' : 'analisis';
      UI.planSubView = null;
      if (UI.tab === 'laporan' && document.getElementById('rep-subpage')) {
        await patchReportSubpage();
      } else {
        await refreshAndRender(false);
      }
      break;
    case 'rep-shift':
      UI.repMonth = new Date(
        UI.repMonth.getFullYear(),
        UI.repMonth.getMonth() + Number(d.dir || 0),
        1
      );
      await refreshAndRender(true);
      break;
    case 'budget': {
      const budget = await BudgetRepo.get();
      UI.modal = {
        k: 'budget',
        total: budget.total || 0,
        by: { ...(budget.by || {}) },
      };
      renderModalOnly();
      break;
    }
    case 'budget-save': {
      if (!m || m.k !== 'budget') break;
      const by: Record<string, number> = {};
      for (const id of Object.keys(m.by)) {
        if (m.by[id] > 0) by[id] = m.by[id];
      }
      await BudgetRepo.save({ total: m.total || 0, by });
      UI.modal = null;
      toast('Anggaran disimpan');
      await refreshAndRender(true);
      break;
    }
    case 'acct-manage':
      UI.manage = !UI.manage;
      await refreshAndRender(true);
      break;
    case 'acct-new':
      UI.modal = {
        k: 'acct',
        id: null,
        name: '',
        group: 'aset',
        icon_type: 'emoji',
        icon_value: '🏦',
        init: 0,
      };
      renderModalOnly();
      break;
    case 'acct-edit': {
      const a1 = d.id ? await AccountRepo.getById(d.id) : null;
      if (!a1) break;
      const txCount = await AccountRepo.countTransactions(a1.id);
      const otherId = accts.find((x) => x.id !== a1.id)?.id;
      UI.modal = {
        k: 'acct',
        id: a1.id,
        name: a1.name,
        group: a1.group,
        icon_type: a1.icon_type,
        icon_value: a1.icon_value,
        init: a1.init || 0,
        txCount,
        transferToId: otherId,
      };
      renderModalOnly();
      break;
    }
    case 'acct-group':
      if (m && m.k === 'acct') {
        m.group = d.v as AccountGroup;
        renderModalOnly();
      }
      break;
    case 'acct-save': {
      if (!m || m.k !== 'acct') break;
      const n2 = (m.name || '').trim();
      if (!n2) {
        toast('Isi nama rekening');
        break;
      }
      const was = Boolean(m.id);
      if (m.id) {
        const existing = await AccountRepo.getById(m.id);
        if (existing) {
          await AccountRepo.upsert({
            ...existing,
            name: n2,
            group: m.group,
            icon_type: m.icon_type || 'emoji',
            icon_value: m.icon_value || '🏦',
            init: m.init || 0,
          });
        }
      } else {
        await AccountRepo.upsert(
          {
            id: uid(),
            name: n2,
            group: m.group,
            icon_type: m.icon_type || 'emoji',
            icon_value: m.icon_value || '🏦',
            init: m.init || 0,
          },
          accts.length
        );
      }
      UI.modal = null;
      toast(was ? 'Rekening diperbarui' : 'Rekening ditambahkan');
      await refreshAndRender(true);
      break;
    }
    case 'acct-del': {
      if (!m || m.k !== 'acct' || !m.id) break;
      const cnt = await AccountRepo.countTransactions(m.id);
      m.txCount = cnt;
      if (cnt > 0) {
        m.confirm = true;
        if (!m.transferToId) {
          m.transferToId = accts.find((x) => x.id !== m.id)?.id;
        }
        renderModalOnly();
        toast(`Rekening masih dipakai ${cnt} catatan`);
        break;
      }
      if (!m.confirm) {
        m.confirm = true;
        renderModalOnly();
        break;
      }
      try {
        await AccountRepo.delete(m.id);
        UI.modal = null;
        toast('Rekening dihapus');
        await refreshAndRender(true);
      } catch (err: unknown) {
        toast(err instanceof Error ? err.message : 'Rekening tidak bisa dihapus');
      }
      break;
    }
    case 'acct-reassign-del': {
      if (!m || m.k !== 'acct' || !m.id) break;
      const targetId =
        m.transferToId || accts.find((x) => x.id !== m.id)?.id || '';
      if (!targetId) {
        toast('Pilih rekening tujuan');
        break;
      }
      try {
        await AccountRepo.reassignAndDelete(m.id, targetId);
        UI.modal = null;
        toast('Catatan dipindahkan & rekening dihapus');
        await refreshAndRender(true);
      } catch (err: unknown) {
        toast(
          err instanceof Error ? err.message : 'Gagal memindahkan catatan'
        );
      }
      break;
    }
    case 'theme': {
      const nextTheme: ThemeMode = d.v === 'dark' ? 'dark' : 'light';
      document.querySelectorAll<HTMLElement>('.theme-seg button').forEach((btn) => {
        const active = btn.dataset.v === nextTheme;
        btn.classList.toggle('is-act', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      syncThemeSeg($app, nextTheme, true);
      await SettingsRepo.saveTheme(nextTheme);
      await applyTheme(nextTheme);
      break;
    }
    case 'intro-mode':
      await SettingsRepo.setIntroMode(d.v as IntroMode);
      await refreshAndRender(true);
      break;
    case 'anim-mode': {
      const nextAnim: 'full' | 'eco' = d.v === 'eco' ? 'eco' : 'full';
      await SettingsRepo.set('anim_mode', nextAnim);
      if (currentSnap) currentSnap.animMode = nextAnim;
      setEcoMode(nextAnim === 'eco');
      document.querySelectorAll<HTMLElement>('[data-act="anim-mode"]').forEach((btn) => {
        const active = btn.dataset.v === nextAnim;
        btn.classList.toggle('is-act', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      break;
    }
    case 'toggle-haptic': {
      const next = !(currentSnap?.hapticEnabled !== false);
      await SettingsRepo.setHapticEnabled(next);
      if (next) triggerHapticTap(true);
      await refreshAndRender(true);
      break;
    }
    case 'open-tutorial':
      await goToTourStep(1);
      break;
    case 'tut-next':
      if (tourStep !== null) {
        if (tourStep === 0) {
          await SettingsRepo.set('tutorial_seen', '1');
        }
        await goToTourStep(Math.min(TOUR_STEPS.length, tourStep + 1));
      }
      break;
    case 'tut-prev':
      if (tourStep !== null) {
        await goToTourStep(Math.max(1, tourStep - 1));
      }
      break;
    case 'tut-exit':
      await SettingsRepo.set('tutorial_seen', '1');
      closeRoomTour(true);
      break;
    case 'backup':
      UI.modal = { k: 'backup' };
      renderModalOnly();
      break;
    case 'backup-save':
      try {
        const state: AppState = await AppDataRepo.loadState();
        const outcome = await saveBackupViaSaf(state);
        if (outcome === 'saved') {
          UI.modal = null;
          renderModalOnly();
          toast('File cadangan .json tersimpan');
        }
      } catch (err: unknown) {
        toast(err instanceof Error ? err.message : 'Gagal menyimpan cadangan');
      }
      break;
    case 'backup-share':
      try {
        const state: AppState = await AppDataRepo.loadState();
        await shareBackupFile(state);
        UI.modal = null;
        renderModalOnly();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '';
        if (!/cancel/i.test(msg)) {
          toast(msg || 'Gagal membagikan file cadangan');
        }
      }
      break;
    case 'restore':
      UI.modal = { k: 'restore', parsed: null };
      renderModalOnly();
      break;
    case 'restore-pick': {
      if (!m || m.k !== 'restore') break;
      try {
        const picked = await pickAndValidateBackupFile();
        if (picked.status === 'cancelled') break;
        if (picked.status === 'invalid') {
          m.parsed = null;
          m.error = picked.error;
          renderModalOnly();
          break;
        }
        m.error = undefined;
        m.parsed = picked.result;
        renderModalOnly();
      } catch (err: unknown) {
        m.parsed = null;
        m.error = err instanceof Error ? err.message : 'Gagal membaca file cadangan';
        renderModalOnly();
      }
      break;
    }
    case 'restore-apply': {
      if (!m || m.k !== 'restore' || !m.parsed) break;
      try {
        await applyValidatedBackup(m.parsed);
        await rescheduleAllPlanReminders();
        UI.modal = null;
        UI.planSubView = null;
        toast('Data dipulihkan');
        go('riwayat');
      } catch (err: unknown) {
        toast(err instanceof Error ? err.message : 'Gagal memulihkan cadangan');
      }
      break;
    }
    case 'ask-wipe':
      UI.modal = {
        k: 'confirm',
        title: 'Hapus semua data?',
        text: 'Semua transaksi, transfer, rencana, kategori, dan rekening akan dikosongkan. Tindakan ini tidak bisa dibatalkan.',
        ok: 'wipe',
        label: 'Hapus semua',
      };
      renderModalOnly();
      break;
    case 'ask-sample':
      UI.modal = {
        k: 'confirm',
        title: 'Muat data contoh?',
        text: 'Data saat ini akan diganti dengan contoh transaksi untuk mencoba aplikasi.',
        ok: 'sample-load',
        label: 'Muat contoh',
      };
      renderModalOnly();
      break;
    case 'wipe':
      await AppDataRepo.replaceAll(blankState(), { clearImages: true });
      await rescheduleAllPlanReminders();
      UI.modal = null;
      UI.planSubView = null;
      toast('Data dihapus');
      go('riwayat');
      break;
    case 'sample-load':
      await AppDataRepo.replaceAll(createSampleData(), { clearImages: true });
      await rescheduleAllPlanReminders();
      UI.modal = null;
      UI.planSubView = null;
      toast('Data contoh dimuat');
      go('riwayat');
      break;

    /* ---------- Fitur Rencana ---------- */
    case 'plan-filter':
      if (d.v) {
        UI.planFilter = d.v as PlanFilter;
        await refreshAndRender(false);
      }
      break;
    case 'plan-new': {
      const hasAset = accts.some((x) => x.group === 'aset');
      if (!hasAset) {
        toast('Tambahkan rekening aset terlebih dahulu di tab Rekening');
        break;
      }
      const draft = createPlanDraft(accts);
      UI.planSubView = { k: 'form', draft };
      planFormBaseline = planFormSignature(draft);
      await refreshAndRender(false);
      window.scrollTo(0, 0);
      break;
    }
    case 'plan-open':
      if (d.id) {
        await openPlanDetail(d.id);
      }
      break;
    case 'tx-open-plan':
      if (d.id) {
        await openPlanDetail(d.id);
      }
      break;
    case 'plan-back':
      UI.planSubView = null;
      await refreshAndRender(false);
      window.scrollTo(0, 0);
      break;
    case 'plan-edit': {
      const planId = d.id || (UI.planSubView?.k === 'detail' ? UI.planSubView.id : '');
      if (!planId) break;
      const [plan, items] = await Promise.all([
        PlanRepo.getById(planId),
        PlanRepo.getItems(planId),
      ]);
      if (!plan) break;
      if (plan.icon_type === 'image' && plan.icon_value) {
        await warmImageUrl(plan.icon_value);
      }
      const draft: PlanFormState = {
        id: plan.id,
        type: plan.type,
        name: plan.name,
        icon_type: plan.icon_type,
        icon_value: plan.icon_value,
        icon_bg: plan.icon_bg,
        target_amount: plan.target_amount,
        auto_target: plan.auto_target !== false,
        deadline: plan.deadline || '',
        account_id: plan.account_id,
        category_id: plan.category_id || '',
        recur_every: plan.recur_every ?? 1,
        recur_unit: plan.recur_unit ?? 'bulan',
        next_due: plan.next_due || ymd(getToday()),
        remind_days_before: plan.remind_days_before,
        note: plan.note,
        items: items.map((it) => ({
          id: it.id,
          name: it.name,
          est_price: it.est_price,
          qty: it.qty,
          transaction_id: it.transaction_id,
        })),
      };
      UI.planSubView = { k: 'form', draft };
      planFormBaseline = planFormSignature(draft);
      await refreshAndRender(false);
      window.scrollTo(0, 0);
      break;
    }
    case 'plan-form-cancel':
      requestCancelPlanForm();
      break;
    case 'plan-form-discard':
      if (UI.planSubView?.k === 'form') {
        const editId = UI.planSubView.draft.id;
        UI.modal = null;
        UI.planSubView = editId ? { k: 'detail', id: editId } : null;
        await refreshAndRender(false);
      } else {
        UI.modal = null;
        renderModalOnly();
      }
      break;
    case 'pf-type':
      if (
        UI.planSubView?.k === 'form' &&
        !UI.planSubView.draft.id &&
        (d.v === 'target' || d.v === 'perawatan')
      ) {
        const draft = UI.planSubView.draft;
        draft.type = d.v as PlanType;
        if (d.v === 'perawatan' && draft.icon_value === 'mdi:flag-outline') {
          draft.icon_value = 'mdi:wrench-outline';
        } else if (d.v === 'target' && draft.icon_value === 'mdi:wrench-outline') {
          draft.icon_value = 'mdi:flag-outline';
        }
        await refreshAndRender(true);
      }
      break;
    case 'pf-open-icon':
      if (UI.planSubView?.k === 'form') {
        const draft = UI.planSubView.draft;
        UI.modal = {
          k: 'icon-picker',
          returnTo: 'plan',
          activeSet: 'all',
          activeGroup: null,
          query: '',
          emojiInput: draft.icon_type === 'emoji' ? draft.icon_value : '',
          selectedType: draft.icon_type,
          selectedValue: draft.icon_value,
          selectedBg: draft.icon_bg || ICON_BG_PALETTE[0],
          pendingCustomDataUrl: draft.pendingIconDataUrl,
        };
        renderModalOnly();
      }
      break;
    case 'pf-pick-acct':
      if (UI.planSubView?.k === 'form') {
        UI.modal = {
          k: 'acct-pick',
          target: 'plan',
          selectedId: UI.planSubView.draft.account_id,
          filterGroup: 'aset',
          showAvailable: true,
        };
        renderModalOnly();
      }
      break;
    case 'pf-toggle-auto':
      if (UI.planSubView?.k === 'form') {
        UI.planSubView.draft.auto_target = !UI.planSubView.draft.auto_target;
        await refreshAndRender(true);
      }
      break;
    case 'pf-pick-deadline':
      if (UI.planSubView?.k === 'form') {
        const cur = parseDate(UI.planSubView.draft.deadline || ymd(getToday()));
        UI.modal = {
          k: 'date-pick',
          returnTo: 'plan-deadline',
          selectedDate: ymd(cur),
          viewYear: cur.getFullYear(),
          viewMonth: cur.getMonth(),
          ymOpen: false,
        };
        renderModalOnly();
      }
      break;
    case 'pf-clear-deadline':
      if (UI.planSubView?.k === 'form') {
        UI.planSubView.draft.deadline = '';
        await refreshAndRender(true);
      }
      break;
    case 'pf-item-add':
      if (UI.planSubView?.k === 'form') {
        UI.planSubView.draft.items.push({
          id: uid(),
          name: '',
          est_price: 0,
          qty: 1,
          transaction_id: null,
        });
        await refreshAndRender(true);
      }
      break;
    case 'pf-item-del':
      if (UI.planSubView?.k === 'form' && d.idx !== undefined) {
        const idx = Number(d.idx);
        const item = UI.planSubView.draft.items[idx];
        if (item && !item.transaction_id) {
          UI.planSubView.draft.items.splice(idx, 1);
          await refreshAndRender(true);
        }
      }
      break;
    case 'pf-item-qty':
      if (UI.planSubView?.k === 'form' && d.idx !== undefined) {
        const idx = Number(d.idx);
        const item = UI.planSubView.draft.items[idx];
        if (item) {
          item.qty = Math.max(1, Math.min(999, item.qty + Number(d.dir || 0)));
          await refreshAndRender(true);
        }
      }
      break;
    case 'pf-recur-step':
      if (UI.planSubView?.k === 'form') {
        const draft = UI.planSubView.draft;
        draft.recur_every = Math.max(
          1,
          Math.min(365, draft.recur_every + Number(d.dir || 0))
        );
        await refreshAndRender(true);
      }
      break;
    case 'pf-recur-unit':
      if (UI.planSubView?.k === 'form' && d.v) {
        UI.planSubView.draft.recur_unit = d.v as PlanRecurUnit;
        await refreshAndRender(true);
      }
      break;
    case 'pf-pick-due':
      if (UI.planSubView?.k === 'form') {
        const cur = parseDate(UI.planSubView.draft.next_due || ymd(getToday()));
        UI.modal = {
          k: 'date-pick',
          returnTo: 'plan-due',
          selectedDate: ymd(cur),
          viewYear: cur.getFullYear(),
          viewMonth: cur.getMonth(),
          ymOpen: false,
        };
        renderModalOnly();
      }
      break;
    case 'pf-remind':
      if (UI.planSubView?.k === 'form' && d.v !== undefined) {
        UI.planSubView.draft.remind_days_before = Number(d.v);
        await refreshAndRender(true);
      }
      break;
    case 'plan-form-save': {
      if (UI.planSubView?.k !== 'form') break;
      const draft = UI.planSubView.draft;
      const nameEl = document.getElementById('pf-name') as HTMLInputElement | null;
      if (nameEl) draft.name = nameEl.value.slice(0, 48);
      const catEl = document.getElementById('pf-cat') as HTMLSelectElement | null;
      if (catEl) draft.category_id = catEl.value;
      const noteEl = document.getElementById('pf-note') as HTMLInputElement | null;
      if (noteEl) draft.note = noteEl.value.slice(0, 120);
      document.querySelectorAll<HTMLInputElement>('[data-pf-item-name]').forEach((el) => {
        const idx = Number(el.dataset.pfItemName);
        if (draft.items[idx]) draft.items[idx].name = el.value.slice(0, 40);
      });

      const cleanName = draft.name.trim();
      if (!cleanName) {
        toast('Isi nama rencana terlebih dahulu');
        break;
      }
      const acctObj = accts.find((x) => x.id === draft.account_id);
      if (!acctObj || acctObj.group !== 'aset') {
        toast('Pilih rekening aset sebagai sumber dana');
        break;
      }

      if (draft.type === 'target') {
        const blankItem = draft.items.find((it) => !it.name.trim());
        if (blankItem) {
          toast('Isi nama semua komponen atau hapus baris kosong');
          break;
        }
        const itemsSum = draft.items.reduce(
          (acc, it) =>
            acc + Math.max(0, Math.round(it.est_price || 0)) * Math.max(1, Math.round(it.qty || 1)),
          0
        );
        const effTarget =
          draft.items.length > 0 && draft.auto_target
            ? itemsSum
            : Math.round(draft.target_amount || 0);
        if (effTarget <= 0) {
          toast(
            draft.items.length > 0 && draft.auto_target
              ? 'Total harga komponen harus lebih dari Rp 0'
              : 'Isi target dana lebih dari Rp 0'
          );
          break;
        }
      } else {
        if (!isValidYmd(draft.next_due)) {
          toast('Pilih tanggal jatuh tempo yang valid');
          break;
        }
      }

      let finalIconType = draft.icon_type;
      let finalIconVal = draft.icon_value;
      if (draft.icon_type === 'image' && draft.pendingIconDataUrl) {
        finalIconType = 'image';
        finalIconVal = await saveCategoryIconFile(draft.pendingIconDataUrl);
      }

      const existing = draft.id ? await PlanRepo.getById(draft.id) : null;
      const now = Date.now();
      const planId = draft.id || uid();
      const computedTarget =
        draft.type === 'target' && draft.items.length > 0 && draft.auto_target
          ? draft.items.reduce(
            (acc, it) =>
              acc +
              Math.max(0, Math.round(it.est_price || 0)) * Math.max(1, Math.round(it.qty || 1)),
            0
          )
          : Math.max(0, Math.round(draft.target_amount || 0));

      const planRecord: Plan = {
        id: planId,
        type: draft.type,
        name: cleanName,
        icon_type: finalIconType,
        icon_value: finalIconVal,
        icon_bg: draft.icon_bg || ICON_BG_PALETTE[0],
        target_amount: computedTarget,
        auto_target: draft.type === 'target' ? draft.auto_target : false,
        deadline: draft.type === 'target' && draft.deadline ? draft.deadline : null,
        account_id: draft.account_id,
        category_id: draft.category_id || null,
        recur_every: draft.type === 'perawatan' ? Math.max(1, draft.recur_every) : null,
        recur_unit: draft.type === 'perawatan' ? draft.recur_unit : null,
        next_due: draft.type === 'perawatan' ? draft.next_due : null,
        remind_days_before: draft.type === 'perawatan' ? draft.remind_days_before : -1,
        note: draft.note.trim(),
        status: existing?.status || 'aktif',
        created_at: existing?.created_at || now,
        updated_at: now,
      };

      const itemRecords: PlanItem[] | undefined =
        draft.type === 'target'
          ? draft.items.map((it, idx) => ({
            id: it.id,
            plan_id: planId,
            name: it.name.trim(),
            est_price: Math.max(0, Math.round(it.est_price || 0)),
            qty: Math.max(1, Math.round(it.qty || 1)),
            sort_order: idx,
            transaction_id: it.transaction_id,
          }))
          : undefined;

      try {
        await PlanRepo.upsertPlan(planRecord, itemRecords);
        await rescheduleAllPlanReminders();

        let showRationale = false;
        if (planRecord.type === 'perawatan' && planRecord.remind_days_before >= 0) {
          const [asked, perm] = await Promise.all([
            SettingsRepo.getNotifPermissionAsked(),
            checkNotificationPermission(),
          ]);
          if (!asked && perm === 'prompt') {
            showRationale = true;
          }
        }

        UI.planSubView = { k: 'detail', id: planId };
        toast(draft.id ? 'Rencana diperbarui' : 'Rencana ditambahkan');
        await refreshAndRender(false);
        if (showRationale) {
          UI.modal = { k: 'notif-rationale', planId };
          renderModalOnly();
        }
        window.scrollTo(0, 0);
      } catch (err: unknown) {
        toast(err instanceof Error ? err.message : 'Gagal menyimpan rencana');
      }
      break;
    }
    case 'plan-ask-del': {
      const planId = d.id || (UI.planSubView?.k === 'detail' ? UI.planSubView.id : '');
      if (!planId) break;
      const p = await PlanRepo.getById(planId);
      if (!p) break;
      UI.modal = { k: 'plan-del-confirm', planId: p.id, planName: p.name };
      renderModalOnly();
      break;
    }
    case 'plan-del-confirm':
      if (m && m.k === 'plan-del-confirm') {
        await PlanRepo.deletePlan(m.planId);
        await rescheduleAllPlanReminders();
        UI.modal = null;
        UI.planSubView = null;
        toast('Rencana dihapus');
        await refreshAndRender(false);
      }
      break;
    case 'plan-toggle-status':
      if (UI.planSubView?.k === 'detail' && d.status) {
        const nextStatus = d.status as PlanStatus;
        await PlanRepo.setStatus(UI.planSubView.id, nextStatus);
        await rescheduleAllPlanReminders();
        toast(
          nextStatus === 'aktif'
            ? 'Rencana diaktifkan kembali'
            : nextStatus === 'arsip'
              ? 'Rencana diarsipkan'
              : 'Rencana ditandai selesai'
        );
        await refreshAndRender(true);
      }
      break;
    case 'plan-deposit-open': {
      const detail = currentSnap?.planDetail;
      if (!detail || (d.kind !== 'setor' && d.kind !== 'tarik')) break;
      depositPadReturnModal = null;
      UI.modal = {
        k: 'plan-deposit',
        planId: detail.summary.plan.id,
        planName: detail.summary.plan.name,
        kind: d.kind,
        amount: 0,
        date: ymd(getToday()),
        note: '',
        terkumpul: detail.summary.terkumpul,
        targetEfektif: detail.summary.targetEfektif,
        accountAvailable: detail.accountAvailable,
      };
      renderModalOnly();
      break;
    }
    case 'pd-pick-date':
      if (m && m.k === 'plan-deposit') {
        depositPadReturnModal = m;
        const cur = parseDate(m.date);
        UI.modal = {
          k: 'date-pick',
          returnTo: 'plan-deposit',
          selectedDate: ymd(cur),
          viewYear: cur.getFullYear(),
          viewMonth: cur.getMonth(),
          ymOpen: false,
        };
        renderModalOnly();
      }
      break;
    case 'pd-cancel-warn':
      if (m && m.k === 'plan-deposit') {
        m.confirmOverAlloc = false;
        m.overAllocMessage = undefined;
        renderModalOnly();
      }
      break;
    case 'pd-save':
    case 'pd-save-force':
      if (m && m.k === 'plan-deposit') {
        const noteInput = document.getElementById('pd-note') as HTMLInputElement | null;
        if (noteInput) m.note = noteInput.value.slice(0, 100);
        const validation = validateDepositAction({
          kind: m.kind,
          amount: m.amount,
          terkumpul: m.terkumpul,
          targetEfektif: m.targetEfektif,
          accountAvailable: m.accountAvailable,
        });
        if (!validation.ok) {
          m.error = validation.error;
          m.confirmOverAlloc = false;
          renderModalOnly();
          break;
        }
        if (validation.needsConfirm && a !== 'pd-save-force') {
          m.error = undefined;
          m.confirmOverAlloc = true;
          m.overAllocMessage = validation.warnMessage;
          renderModalOnly();
          break;
        }
        try {
          await PlanRepo.addDeposit({
            id: uid(),
            plan_id: m.planId,
            date: m.date,
            kind: m.kind,
            amount: Math.round(m.amount),
            note: m.note.trim(),
            created_at: Date.now(),
          });
          UI.modal = null;
          depositPadReturnModal = null;
          haptic();
          toast(m.kind === 'setor' ? 'Dana disisihkan' : 'Dana ditarik');
          await refreshAndRender(true);
        } catch (err: unknown) {
          m.error = err instanceof Error ? err.message : 'Gagal menyimpan alokasi';
          renderModalOnly();
        }
      }
      break;
    case 'plan-deposit-del':
      if (d.id) {
        await PlanRepo.deleteDeposit(d.id);
        toast('Catatan alokasi dihapus');
        await refreshAndRender(true);
      }
      break;
    case 'plan-amt-pad': {
      const kind = d.kind;
      if (kind === 'plan-target' && UI.planSubView?.k === 'form') {
        const draft = UI.planSubView.draft;
        UI.modal = {
          k: 'plan-amount-pad',
          target: { kind: 'plan-target' },
          title: draft.type === 'perawatan' ? 'Perkiraan biaya (Rp)' : 'Target dana (Rp)',
          expr: draft.target_amount > 0 ? String(draft.target_amount) : '0',
        };
        renderModalOnly();
      } else if (kind === 'plan-item' && UI.planSubView?.k === 'form' && d.idx !== undefined) {
        const idx = Number(d.idx);
        const item = UI.planSubView.draft.items[idx];
        if (!item) break;
        UI.modal = {
          k: 'plan-amount-pad',
          target: { kind: 'plan-item', index: idx },
          title: item.name.trim() ? `Harga: ${item.name}` : 'Harga komponen (Rp)',
          expr: item.est_price > 0 ? String(item.est_price) : '0',
        };
        renderModalOnly();
      } else if (kind === 'plan-deposit' && m && m.k === 'plan-deposit') {
        depositPadReturnModal = m;
        UI.modal = {
          k: 'plan-amount-pad',
          target: { kind: 'plan-deposit' },
          title: m.kind === 'setor' ? 'Jumlah sisihkan (Rp)' : 'Jumlah tarik (Rp)',
          expr: m.amount > 0 ? String(m.amount) : '0',
        };
        renderModalOnly();
      }
      break;
    }
    case 'pap-digit':
      if (m && m.k === 'plan-amount-pad' && d.v) {
        haptic();
        m.expr = appendDigit(m.expr, d.v);
        updatePlanAmountPadDom(m);
      }
      break;
    case 'pap-000':
      if (m && m.k === 'plan-amount-pad') {
        haptic();
        m.expr = appendTripleZero(m.expr);
        updatePlanAmountPadDom(m);
      }
      break;
    case 'pap-comma':
      if (m && m.k === 'plan-amount-pad') {
        haptic();
        m.expr = appendComma(m.expr);
        updatePlanAmountPadDom(m);
      }
      break;
    case 'pap-op':
      if (m && m.k === 'plan-amount-pad' && (d.v === '+' || d.v === '-')) {
        haptic();
        m.expr = appendOperator(m.expr, d.v);
        updatePlanAmountPadDom(m);
      }
      break;
    case 'pap-clear':
      if (m && m.k === 'plan-amount-pad') {
        haptic();
        m.expr = clearExpression();
        updatePlanAmountPadDom(m);
      }
      break;
    case 'pap-back':
      if (m && m.k === 'plan-amount-pad') {
        haptic();
        m.expr = backspaceExpression(m.expr);
        updatePlanAmountPadDom(m);
      }
      break;
    case 'pap-cancel':
      if (m && m.k === 'plan-amount-pad') {
        if (m.target.kind === 'plan-deposit' && depositPadReturnModal) {
          UI.modal = depositPadReturnModal;
          depositPadReturnModal = null;
          renderModalOnly();
        } else {
          UI.modal = null;
          renderModalOnly();
        }
      }
      break;
    case 'pap-confirm':
      if (m && m.k === 'plan-amount-pad') {
        const ev = evaluateExpression(m.expr);
        if (ev.hasOperator) {
          haptic();
          m.expr = collapseExpressionToResult(m.expr);
          updatePlanAmountPadDom(m);
          break;
        }
        const val = Math.max(0, Math.round(ev.roundedValue));
        if (m.target.kind === 'plan-target' && UI.planSubView?.k === 'form') {
          UI.planSubView.draft.target_amount = val;
          UI.modal = null;
          await refreshAndRender(true);
        } else if (m.target.kind === 'plan-item' && UI.planSubView?.k === 'form') {
          const item = UI.planSubView.draft.items[m.target.index];
          if (item) item.est_price = val;
          UI.modal = null;
          await refreshAndRender(true);
        } else if (m.target.kind === 'plan-deposit' && depositPadReturnModal) {
          depositPadReturnModal.amount = val;
          depositPadReturnModal.error = undefined;
          depositPadReturnModal.confirmOverAlloc = false;
          UI.modal = depositPadReturnModal;
          depositPadReturnModal = null;
          renderModalOnly();
        } else {
          UI.modal = null;
          renderModalOnly();
        }
      }
      break;
    case 'plan-buy': {
      const detail = currentSnap?.planDetail;
      if (!detail) break;
      const p = detail.summary.plan;
      const amount =
        detail.summary.targetEfektif > 0
          ? detail.summary.targetEfektif
          : detail.summary.terkumpul;
      openPlanTransactionInTambah({
        cats,
        accts,
        amount,
        categoryId: p.category_id,
        accountId: p.account_id,
        note: p.name,
        planId: p.id,
        planItemId: null,
        action: 'beli',
        planName: p.name,
      });
      break;
    }
    case 'plan-buy-item': {
      const detail = currentSnap?.planDetail;
      if (!detail || !d.id) break;
      const p = detail.summary.plan;
      const item = detail.items.find((it) => it.id === d.id);
      if (!item || item.purchased) break;
      openPlanTransactionInTambah({
        cats,
        accts,
        amount: item.est_price * item.qty,
        categoryId: p.category_id,
        accountId: p.account_id,
        note: `${p.name}: ${item.name}`,
        planId: p.id,
        planItemId: item.id,
        action: 'item',
        planName: p.name,
      });
      break;
    }
    case 'plan-complete-maint': {
      const detail = currentSnap?.planDetail;
      if (!detail) break;
      const p = detail.summary.plan;
      openPlanTransactionInTambah({
        cats,
        accts,
        amount: p.target_amount,
        categoryId: p.category_id,
        accountId: p.account_id,
        note: p.name,
        planId: p.id,
        planItemId: null,
        action: 'perawatan',
        planName: p.name,
      });
      break;
    }
    case 'notif-rationale-skip':
      await SettingsRepo.setNotifPermissionAsked(true);
      UI.modal = null;
      renderModalOnly();
      break;
    case 'notif-rationale-allow': {
      const granted = await requestNotificationPermission();
      UI.modal = null;
      toast(granted ? 'Pengingat diaktifkan' : 'Izin notifikasi ditolak sistem');
      await refreshAndRender(true);
      break;
    }
    case 'notif-banner-dismiss':
      notifBannerDismissedSession = true;
      await refreshAndRender(true);
      break;
    case 'toggle-plan-reminder': {
      const next = !(currentSnap?.planReminderEnabled !== false);
      await SettingsRepo.setPlanReminderEnabled(next);
      if (next) {
        const perm = await checkNotificationPermission();
        if (perm === 'prompt') {
          await requestNotificationPermission();
        }
      }
      await rescheduleAllPlanReminders();
      await refreshAndRender(true);
      break;
    }
    case 'open-reminder-time': {
      const cur = currentSnap?.planReminderTime || '09:00';
      const [hh, mm] = cur.split(':').map(Number);
      UI.modal = {
        k: 'reminder-time',
        hour: Number.isFinite(hh) ? hh : 9,
        minute: Number.isFinite(mm) ? mm : 0,
      };
      renderModalOnly();
      break;
    }
    case 'rt-hour':
      if (m && m.k === 'reminder-time') {
        m.hour = (m.hour + Number(d.dir || 0) + 24) % 24;
        renderModalOnly();
      }
      break;
    case 'rt-min':
      if (m && m.k === 'reminder-time') {
        m.minute = (m.minute + Number(d.dir || 0) + 60) % 60;
        renderModalOnly();
      }
      break;
    case 'rt-save':
      if (m && m.k === 'reminder-time') {
        const val = `${pad(m.hour)}:${pad(m.minute)}`;
        await SettingsRepo.setPlanReminderTime(val);
        await rescheduleAllPlanReminders();
        UI.modal = null;
        toast(`Jam pengingat diubah ke ${val}`);
        await refreshAndRender(true);
      }
      break;
  }
}

function handleModalBack(): void {
  const m = UI.modal;
  if (!m) return;
  if (m.k === 'icon-crop') {
    UI.modal = m.returnModal;
    renderModalOnly();
    return;
  }
  if (m.k === 'icon-picker') {
    if (m.returnTo === 'plan') {
      UI.modal = null;
      renderModalOnly();
      return;
    }
    const s = m.catSnapshot;
    if (s) {
      UI.modal = {
        k: 'cat',
        id: s.id,
        name: s.name,
        kind: s.kind,
        icon_type: s.icon_type,
        icon_value: s.icon_value,
        icon_bg: s.icon_bg,
        hidden: s.hidden,
        pendingIconDataUrl: s.pendingIconDataUrl,
        returnToCatManage: s.returnToCatManage,
      };
      renderModalOnly();
      return;
    }
  }
  if (m.k === 'plan-amount-pad' && m.target.kind === 'plan-deposit' && depositPadReturnModal) {
    UI.modal = depositPadReturnModal;
    depositPadReturnModal = null;
    renderModalOnly();
    return;
  }
  if (m.k === 'date-pick' && m.returnTo === 'plan-deposit' && depositPadReturnModal) {
    UI.modal = depositPadReturnModal;
    depositPadReturnModal = null;
    renderModalOnly();
    return;
  }
  if (m.k === 'cat' && m.returnToCatManage) {
    UI.modal = { k: 'cat-manage', kind: m.kind };
    renderModalOnly();
    return;
  }
  if (m.k === 'plan-deposit') {
    depositPadReturnModal = null;
  }
  UI.modal = null;
  renderModalOnly();
}

function setupBackNavigation(): void {
  if (!Capacitor.isNativePlatform()) return;

  App.addListener('backButton', () => {
    if (UI.modal) {
      handleModalBack();
      return;
    }
    if (UI.tab === 'tambah') {
      if (UI.noteEditing || document.activeElement?.id === 'add-note') {
        dismissAddKeyboard(true);
        return;
      }
      requestCancelAdd();
      return;
    }
    if (UI.tab === 'laporan' && UI.planSubView) {
      if (UI.planSubView.k === 'form') {
        requestCancelPlanForm();
        return;
      }
      UI.planSubView = null;
      void refreshAndRender(false);
      return;
    }
    if (UI.tab === 'grafik' && UI.gMenuOpen) {
      UI.gMenuOpen = false;
      void refreshAndRender(true);
      return;
    }
    if (UI.tab === 'riwayat' && (UI.searchOpen || UI.calOpen)) {
      UI.searchOpen = false;
      UI.search = '';
      UI.calOpen = false;
      void refreshAndRender(true);
      return;
    }
    if (UI.tab !== 'riwayat') {
      go('riwayat');
      return;
    }
    App.exitApp();
  });
}

function setupSwipeGesture(): void {
  let startX = 0;
  let startY = 0;
  let tracking = false;

  document.addEventListener(
    'touchstart',
    (e) => {
      if (UI.tab !== 'riwayat' || UI.modal || UI.filter === 'periode') {
        tracking = false;
        return;
      }
      const target = e.target as HTMLElement | null;
      if (!target || !target.closest('#hist-body')) {
        tracking = false;
        return;
      }
      const t = e.touches[0];
      startX = t.clientX;
      startY = t.clientY;
      tracking = true;
    },
    { passive: true }
  );

  document.addEventListener(
    'touchend',
    (e) => {
      if (!tracking) return;
      tracking = false;
      const t = e.changedTouches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.6) {
        const dir = dx < 0 ? 1 : -1;
        UI.anchor = shiftAnchor(UI.filter, UI.anchor, dir);
        void persistLastFilter().then(() => refreshAndRender(true));
      }
    },
    { passive: true }
  );
}

function setupAddInteractions(): void {
  // Tekan tahan pada tombol hapus mundur (⌫) untuk mengosongkan angka
  let backHoldTimer: number | undefined;
  let dragRow: HTMLElement | null = null;
  let dragList: HTMLElement | null = null;

  document.addEventListener('pointerdown', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    const noteRow = target.closest('.add-note-row');
    if (
      noteRow &&
      UI.tab === 'tambah' &&
      !target.closest('.add-cam-btn') &&
      !target.closest('.add-note-thumb-wrap')
    ) {
      noteFocusGuardUntil = Math.max(noteFocusGuardUntil, performance.now() + 500);
    }

    const backBtn = target.closest('#np-back');
    if (backBtn && UI.tab === 'tambah' && UI.form) {
      window.clearTimeout(backHoldTimer);
      suppressNextBackClick = false;
      backHoldTimer = window.setTimeout(() => {
        if (!UI.form) return;
        suppressNextBackClick = true;
        haptic();
        UI.form.expr = clearExpression();
        updateAddNumpadDom();
      }, 450);
    }

    const handle = target.closest<HTMLElement>('[data-drag-cat]');
    if (handle && UI.modal?.k === 'cat-manage') {
      const row = handle.closest<HTMLElement>('.cm-row');
      const list = document.getElementById('cm-list');
      if (row && list) {
        e.preventDefault();
        dragRow = row;
        dragList = list;
        row.classList.add('is-dragging');
        handle.setPointerCapture?.(e.pointerId);
      }
    }
  });

  document.addEventListener('pointermove', (e) => {
    if (!dragRow || !dragList) return;
    const rows = Array.from(dragList.querySelectorAll<HTMLElement>('.cm-row'));
    for (const r of rows) {
      if (r === dragRow) continue;
      const rect = r.getBoundingClientRect();
      const mid = rect.top + rect.height / 2;
      if (e.clientY < mid && dragRow.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_PRECEDING) {
        dragList.insertBefore(dragRow, r);
        break;
      } else if (
        e.clientY > mid &&
        dragRow.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING
      ) {
        dragList.insertBefore(dragRow, r.nextSibling);
        break;
      }
    }
  });

  const endPointer = () => {
    window.clearTimeout(backHoldTimer);
    if (dragRow && dragList && UI.modal?.k === 'cat-manage') {
      dragRow.classList.remove('is-dragging');
      const kind = UI.modal.kind;
      const reorderedKindIds = Array.from(
        dragList.querySelectorAll<HTMLElement>('.cm-row')
      )
        .map((r) => r.dataset.catId || '')
        .filter(Boolean);
      dragRow = null;
      dragList = null;

      if (reorderedKindIds.length > 0 && currentSnap) {
        const otherIds = currentSnap.cats
          .filter((c) => c.kind !== kind)
          .map((c) => c.id);
        const fullIds =
          kind === 'out'
            ? [...reorderedKindIds, ...otherIds]
            : [...otherIds, ...reorderedKindIds];
        void CategoryRepo.reorder(fullIds).then(() => refreshAndRender(true));
      }
    } else {
      dragRow = null;
      dragList = null;
    }
  };

  document.addEventListener('pointerup', endPointer);
  document.addEventListener('pointercancel', endPointer);

  // Tampilan saat mengetik catatan vs numpad (tanpa lompat DOM sebelum click selesai)
  document.addEventListener('focusin', (e) => {
    const el = e.target as HTMLElement | null;
    if (el?.id === 'add-note' && UI.tab === 'tambah') {
      activateAddNoteFocus();
    }
  });

  document.addEventListener('focusout', (e) => {
    const el = e.target as HTMLElement | null;
    if (el?.id === 'add-note') {
      syncAddNoteDraftFromDom();
      window.setTimeout(() => {
        if (performance.now() < noteFocusGuardUntil) return;
        if (document.activeElement?.id !== 'add-note') {
          reportedKeyboardHeightPx = 0;
          setNoteEditingState(false);
          updateKeyboardOffset();
        }
      }, 110);
    }
  });

  // Saat ukuran viewport/keyboard berubah (Capacitor Keyboard plugin + visualViewport)
  const vv = window.visualViewport;
  if (vv) {
    lastViewportHeight = vv.height;
    const handleVvChange = () => {
      updateKeyboardOffset();
      const h = vv.height;
      if (
        UI.tab === 'tambah' &&
        UI.noteEditing &&
        h > lastViewportHeight + 100 &&
        performance.now() - lastNoteFocusAt > 300
      ) {
        if (document.activeElement?.id === 'add-note') {
          (document.activeElement as HTMLElement).blur();
        }
        setNoteEditingState(false);
      }
      lastViewportHeight = h;
    };
    vv.addEventListener('resize', handleVvChange);
    vv.addEventListener('scroll', handleVvChange);
  }

  window.addEventListener('resize', () => {
    if (reportedKeyboardHeightPx === 0 && !UI.noteEditing) {
      baselineWindowHeight = window.innerHeight;
    }
    updateKeyboardOffset();
    if (UI.tab === 'tambah') {
      fitAddAmountFontSize();
    }
  });

  if (Capacitor.isNativePlatform() && !keyboardListenersAttached) {
    keyboardListenersAttached = true;
    void Keyboard.addListener('keyboardWillShow', (info) => {
      reportedKeyboardHeightPx = info.keyboardHeight || 0;
      if (UI.tab === 'tambah' && document.activeElement?.id === 'add-note') {
        setNoteEditingState(true);
      }
      updateKeyboardOffset();
    }).catch(() => { });

    void Keyboard.addListener('keyboardDidShow', (info) => {
      reportedKeyboardHeightPx = info.keyboardHeight || 0;
      if (UI.tab === 'tambah' && document.activeElement?.id === 'add-note') {
        setNoteEditingState(true);
      }
      updateKeyboardOffset();
    }).catch(() => { });

    void Keyboard.addListener('keyboardWillHide', () => {
      reportedKeyboardHeightPx = 0;
      updateKeyboardOffset();
    }).catch(() => { });

    void Keyboard.addListener('keyboardDidHide', () => {
      reportedKeyboardHeightPx = 0;
      updateKeyboardOffset();
      if (UI.tab === 'tambah' && performance.now() - lastNoteFocusAt > 300) {
        if (document.activeElement?.id === 'add-note') {
          (document.activeElement as HTMLElement).blur();
        }
        setNoteEditingState(false);
      }
    }).catch(() => { });

    void App.addListener('appStateChange', ({ isActive }) => {
      if (isActive && UI.tab === 'tambah') {
        updateKeyboardOffset();
        fitAddAmountFontSize();
      }
    }).catch(() => { });
  }
}

function setupEventListeners(): void {
  setupSwipeGesture();
  setupAddInteractions();

  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    // Ketuk pada baris catatan -> fokus input catatan & buka keyboard sistem
    if (
      UI.tab === 'tambah' &&
      target.closest('.add-note-row') &&
      !target.closest('.add-cam-btn') &&
      !target.closest('.add-note-thumb-wrap')
    ) {
      activateAddNoteFocus();
      return;
    }

    // Ketuk area luar input catatan (termasuk angka jumlah) saat mengetik -> tutup keyboard & kembalikan numpad
    if (
      UI.tab === 'tambah' &&
      (UI.noteEditing || document.activeElement?.id === 'add-note') &&
      performance.now() >= noteFocusGuardUntil &&
      !target.closest('.add-note-row')
    ) {
      dismissAddKeyboard(true);
    }

    if (UI.tab === 'grafik' && UI.gMenuOpen && !target.closest('.g-cal-wrap')) {
      UI.gMenuOpen = false;
      const actElOutside = target.closest<HTMLElement>('[data-act]');
      const actName = actElOutside?.dataset.act;
      if (
        !actElOutside ||
        (actName !== 'tab' &&
          actName !== 'g-type' &&
          actName !== 'g-period-pick')
      ) {
        void refreshAndRender(true);
        return;
      }
    }

    const sc = target.closest('[data-scrim]');
    if (sc && target === sc) {
      handleModalBack();
      return;
    }
    const el = target.closest<HTMLElement>('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    if (act) {
      if (actionBusy && BUSY_ACTIONS.has(act)) return;
      if (!el.classList.contains('nb')) {
        el.classList.add('is-pressed');
        window.setTimeout(() => el.classList.remove('is-pressed'), 120);
      }
      const isBusyAct = BUSY_ACTIONS.has(act);
      if (isBusyAct) {
        actionBusy = true;
        el.setAttribute('aria-busy', 'true');
      }
      queueMicrotask(async () => {
        try {
          await handleAction(act, el.dataset);
        } finally {
          if (isBusyAct) {
            actionBusy = false;
            el.removeAttribute('aria-busy');
          }
        }
      });
    }
  });

  document.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement | null;
    if (!el) return;

    if (el.id === 'add-note' && UI.form) {
      UI.form.note = el.value.slice(0, 120);
      persistAddDraft();
      return;
    }

    if (el.id === 'q') {
      UI.search = el.value;
      const tok = ++searchQueryToken;
      const r = rangeOf(UI.filter, UI.anchor, UI.from, UI.to, getToday());
      void Promise.all([
        AppQueries.getHistoryEntriesInRange(r, UI.search),
        AppQueries.getPeriodTotals(r, UI.search),
      ]).then(([histRows, histTotals]) => {
        if (tok !== searchQueryToken || !currentSnap) return;
        currentSnap.histRows = histRows;
        currentSnap.histTotals = histTotals;
        const hb = document.getElementById('hist-body');
        if (hb) hb.innerHTML = histBody(currentSnap, UI);
        updateHistSummaryDom(currentSnap);
        hydrateDeferredIcons($app);
      });
      return;
    }

    if (el.id === 'ip-q' && UI.modal?.k === 'icon-picker') {
      UI.modal.query = el.value;
      scheduleIconSearch(UI.modal);
      return;
    }

    if (el.id === 'ip-emoji' && UI.modal?.k === 'icon-picker') {
      UI.modal.emojiInput = el.value;
      return;
    }

    if (UI.planSubView?.k === 'form') {
      const pfField = el.dataset?.pfField;
      if (pfField === 'name') {
        UI.planSubView.draft.name = el.value.slice(0, 48);
        return;
      }
      if (pfField === 'note') {
        UI.planSubView.draft.note = el.value.slice(0, 120);
        return;
      }
      const itemIdx = el.dataset?.pfItemName;
      if (itemIdx !== undefined) {
        const idx = Number(itemIdx);
        if (UI.planSubView.draft.items[idx]) {
          UI.planSubView.draft.items[idx].name = el.value.slice(0, 40);
        }
        return;
      }
    }

    const b = el.dataset?.bind;
    if (!b || el.dataset.rerender !== undefined) return;
    let v: string | number = el.value;
    if (el.dataset.money !== undefined) {
      const n = parseInt(String(v).replace(/\D/g, ''), 10) || 0;
      v = n;
      el.value = n ? n.toLocaleString('id-ID') : '';
    }
    setPath(b, v);
    if (b === 'profile.name') {
      void SettingsRepo.saveProfileName(String(v || 'Pengguna'));
    }
  });

  document.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement | null;
    if (!el) return;
    if (UI.planSubView?.k === 'form' && el.dataset?.pfField === 'category_id') {
      UI.planSubView.draft.category_id = el.value;
      return;
    }
    if (el.dataset?.bind && el.dataset.rerender !== undefined) {
      setPath(el.dataset.bind, el.value);
      void refreshAndRender(true);
    } else if (el.dataset?.bind) {
      setPath(el.dataset.bind, el.value);
    }
    if (el.id === 'p-name') {
      void refreshAndRender(true);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && UI.tab === 'grafik' && UI.gMenuOpen) {
      UI.gMenuOpen = false;
      void refreshAndRender(true);
      return;
    }
    if (e.key === 'Escape' && UI.modal) {
      handleModalBack();
      return;
    }
    if (
      e.key === 'Enter' &&
      (document.activeElement as HTMLElement | null)?.id === 'add-note'
    ) {
      e.preventDefault();
      dismissAddKeyboard(true);
    }
  });

  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', () => {
      if ((currentSnap?.theme || 'auto') === 'auto') void applyTheme('auto');
    });
  }
}

async function hideNativeSplash(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await SplashScreen.hide({ fadeOutDuration: 0 });
  } catch {
    // ignore
  }
}

function waitFirstFrameOrTimeout(timeoutMs = 120): Promise<void> {
  return new Promise<void>((resolve) => {
    let settled = false;
    let rafId = 0;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (rafId) window.cancelAnimationFrame(rafId);
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    if (typeof window.requestAnimationFrame === 'function') {
      rafId = window.requestAnimationFrame(() => finish());
    }
  });
}

function renderStartupFallback(message: string): void {
  if (!$app || currentSnap) return;
  $app.innerHTML = `<div class="app"><div class="card pad" style="margin:24px 16px"><div class="hd">Gagal memuat data</div><p class="mt-8">${esc(message)}</p><button class="btn primary mt-12" type="button" onclick="location.reload()">Coba muat ulang</button></div></div>`;
}

export async function bootstrapApp(): Promise<void> {
  $app = document.getElementById('app')!;
  $navRoot = document.getElementById('nav-root')!;
  $modal = document.getElementById('modal')!;
  $toast = document.getElementById('toast')!;
  $introRoot = document.getElementById('intro-root')!;

  bindClayAnimations();
  mountPersistentNav($navRoot, UI);
  setupEventListeners();
  setupBackNavigation();
  registerNotificationTapHandler((planId) => {
    void openPlanDetail(planId);
  });

  onDataChanged((scope) => {
    if (scope === 'settings' && UI.modal) return;
    if (scope === 'settings' && document.activeElement?.id === 'p-name') return;
  });

  // Rute pratinjau tersembunyi (/intro-preview)
  if (isIntroPreviewRoute()) {
    try {
      await bootstrapDatabase();
      await refreshAndRender(false);
    } catch (err) {
      console.error('Bootstrap preview error:', err);
    } finally {
      await hideNativeSplash();
    }
    if (Capacitor.isNativePlatform()) {
      try {
        await StatusBar.setStyle({ style: Style.Dark });
      } catch {
        // ignore
      }
    }
    const unmountPreview = mountIntroPreviewStudio($introRoot, {
      isDarkTheme: isDarkThemeResolved(),
      onExitPreview: () => {
        unmountPreview();
        try {
          window.history.replaceState(null, '', '/');
        } catch {
          window.location.hash = '';
        }
        void applyTheme();
      },
    });
    return;
  }

  // Cek peluncuran dingin vs pemulihan draf layar Tambah
  const savedDraft = restoreAddDraft();
  const hint = readIntroHintCache();
  const introVariant =
    introPlayedThisLaunch || savedDraft
      ? 'off'
      : resolveIntroPlaybackVariant({
        explicitMode: hint.mode,
        introSeen: hint.seen,
        prefersReducedMotion: prefersReducedMotionNow(),
      });
  introPlayedThisLaunch = true;

  let startupErrorMessage: string | null = null;

  // Muat SQLite, filter terakhir, dan snapshot awal secara paralel di belakang intro
  const dataReadyPromise = (async () => {
    try {
      await bootstrapDatabase();

      const lastFilter = await SettingsRepo.getLastFilter();
      if (lastFilter) {
        UI.filter = lastFilter.filter;
        UI.anchor = parseDate(lastFilter.anchor);
        UI.from = lastFilter.from;
        UI.to = lastFilter.to;
      }

      if (savedDraft) {
        UI.tab = 'tambah';
        UI.form = savedDraft;
        if (savedDraft.id || savedDraft.planReturnAction) {
          addEditBaseline = formBaselineSignature(savedDraft);
        }
      }

      await refreshAndRender(false);
      void rescheduleAllPlanReminders();
      if (introVariant !== 'off') {
        await SettingsRepo.markIntroSeen();
      }
    } catch (err) {
      console.error('Gagal bootstrap database/UI:', err);
      startupErrorMessage =
        err instanceof Error ? err.message : 'Kesalahan memuat penyimpanan lokal';
      renderStartupFallback(startupErrorMessage);
    }
  })();

  if (introVariant === 'off') {
    try {
      await Promise.race([
        dataReadyPromise,
        new Promise<void>((resolve) => window.setTimeout(resolve, 6000)),
      ]);
    } finally {
      await hideNativeSplash();
    }
    if (startupErrorMessage) {
      toast('Gagal memuat database lokal.');
    } else if (!savedDraft) {
      const s = await SettingsRepo.getAll();
      if (s.tutorial_seen !== '1' && !UI.modal) {
        await goToTourStep(0);
      }
    }
    return;
  }

  // Siapkan lapisan intro secepat mungkin sebelum splash native disembunyikan
  $app.classList.add('is-behind-intro');
  $navRoot.classList.add('is-behind-intro');
  $introRoot.innerHTML = buildIntroMarkup();
  const stageEl = $introRoot.querySelector<HTMLElement>('[data-intro-stage]')!;
  if (introVariant === 'short') stageEl.classList.add('is-short');
  if (introVariant === 'reduced') stageEl.classList.add('is-reduced');

  if (Capacitor.isNativePlatform()) {
    try {
      await StatusBar.setStyle({ style: Style.Dark });
    } catch {
      // ignore
    }
  }

  // Tunggu maksimal 1 frame atau 120ms lalu tutup splash native agar tidak deadlock pada OnPreDrawListener
  await waitFirstFrameOrTimeout(120);
  await hideNativeSplash();

  const introBaseDurationMs =
    introVariant === 'full' ? 4200 : introVariant === 'short' ? 2000 : 900;

  await new Promise<void>((resolve) => {
    let settled = false;
    let guardTimer = 0;
    const done = () => {
      if (settled) return;
      settled = true;
      if (guardTimer) window.clearTimeout(guardTimer);
      $app.classList.remove('is-behind-intro');
      $navRoot.classList.remove('is-behind-intro');
      controller.destroy();
      $introRoot.innerHTML = '';
      void applyTheme();
      if (startupErrorMessage) {
        toast('Gagal memuat database lokal.');
      }
      resolve();
    };

    guardTimer = window.setTimeout(done, introBaseDurationMs + 4500);

    const controller = playIntroSequence({
      stageEl,
      variant: introVariant,
      targetAppEl: $app,
      dataReadyPromise,
      isDarkTheme: isDarkThemeResolved(),
      allowTapToSkip: true,
      onClaspSnap: () => {
        triggerHapticTap(currentSnap?.hapticEnabled !== false);
      },
      onComplete: done,
    });
  });

  if (!startupErrorMessage && !savedDraft) {
    const s = await SettingsRepo.getAll();
    if (s.tutorial_seen !== '1' && !UI.modal) {
      await goToTourStep(0);
    }
  }
}
