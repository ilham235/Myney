import { getCachedImageUrl } from '../data/imageStore.ts';
import {
  evaluateExpression,
  formatExpressionDisplay,
  formatNumberId,
} from '../logic/calculator.ts';
import {
  MONTHS,
  MS,
  countDaysInclusive,
  dayHeaderParts,
  dialogDateTitle,
  fullDate,
  getGrafikPeriodTabs,
  getToday,
  monthStart,
  numpadDateLabel,
  pad,
  periodBoxLabel,
  rangeOf,
  ymd,
} from '../logic/date.ts';
import {
  FALLBACK_CATEGORY,
  type BudgetStatus,
  type CategoryBreakdownRow,
  type ChartBucket,
  type NetWorthSummary,
} from '../logic/finance.ts';
import { cap, cmp, esc, numFmt, numSigned, rp, rps } from '../logic/format.ts';
import type {
  Account,
  AccountWithBalance,
  Category,
  ChartRange,
  HistoryEntry,
  HistoryFilter,
  IconSpec,
  IntroMode,
  ModalState,
  PlanDetailView,
  PlanSummaryView,
  ReportTab,
  TabId,
  ThemeMode,
  TransactionViewRow,
  TransferViewRow,
  TxType,
  UiState,
} from '../types/models.ts';
import { renderCategoryIcon } from './categoryIcon.ts';
import { barSvg, donutSvg } from './charts.ts';
import { renderIconCropSheet, renderIconPickerSheet } from './iconPicker.ts';
import { AICONS, I } from './icons.ts';

export interface ViewSnapshot {
  profileName: string;
  theme: ThemeMode;
  introMode: IntroMode;
  animMode?: 'full' | 'eco';
  hapticEnabled: boolean;
  sample: boolean;
  cats: Category[];
  accts: Account[];
  acctBalances: AccountWithBalance[];
  counts: {
    txCount: number;
    transferCount: number;
    catCount: number;
    acctCount: number;
    imgCount: number;
  };
  histRows: HistoryEntry[];
  histTotals: { outTotal: number; inTotal: number; saldo: number };
  calMonthTotals?: {
    byDay: Record<string, { in: number; out: number }>;
    totalIn: number;
    totalOut: number;
  };
  grafik?: {
    breakdown: {
      total: number;
      rows: CategoryBreakdownRow[];
      count: number;
      maxTx?: number;
    };
    buckets?: { buckets: ChartBucket[]; count: number; total: number };
  };
  analisis?: {
    curInc: number;
    curOut: number;
    curCount: number;
    curDays: number;
    prevOut: number;
    topCat: CategoryBreakdownRow | null;
    sixMonthBuckets: ChartBucket[];
    budgetStatus: BudgetStatus;
    budgetTotal: number;
  };
  rekening?: {
    netWorth: NetWorthSummary;
    balances: AccountWithBalance[];
  };
  modalTx?: TransactionViewRow | null;
  modalTransfer?: TransferViewRow | null;
  modalBudget?: { total: number; by: Record<string, number> };
  recentIcons: IconSpec[];
  planSummaries?: PlanSummaryView[];
  planDetail?: PlanDetailView | null;
  planReminderEnabled?: boolean;
  planReminderTime?: string;
  notifPermissionDenied?: boolean;
  notifBannerDismissed?: boolean;
}

function segBtn(
  act: string,
  val: string,
  label: string,
  cur: string
): string {
  return `<button data-act="${act}" data-v="${val}" aria-pressed="${cur === val}">${label}</button>`;
}

function txCategoryVisual(t: TransactionViewRow): {
  name: string;
  icon_type: 'iconify' | 'image' | 'emoji';
  icon_value: string;
  icon_bg: string;
} {
  if (t.category_id && t.category_name) {
    return {
      name: t.category_name,
      icon_type: t.category_icon_type || 'iconify',
      icon_value: t.category_icon_value || 'mdi:tag-outline',
      icon_bg: t.category_icon_bg || 'var(--accent)',
    };
  }
  return {
    name: FALLBACK_CATEGORY.name,
    icon_type: FALLBACK_CATEGORY.icon_type,
    icon_value: FALLBACK_CATEGORY.icon_value,
    icon_bg: 'var(--accent)',
  };
}

/* Views: Riwayat */
function topHist(UI: UiState, snap: ViewSnapshot): string {
  const today = getToday();
  const box = periodBoxLabel(UI.filter, UI.anchor, UI.from, UI.to, today);
  const { outTotal, inTotal, saldo } = snap.histTotals;

  const headerRow = UI.searchOpen
    ? `<div class="top-row"><div class="search">${I.search}<input id="q" type="search" placeholder="Cari catatan, kategori, atau jumlah" value="${esc(UI.search)}" autocomplete="off" aria-label="Cari transaksi"></div><button class="icon-btn" data-act="search" aria-label="Tutup pencarian">${I.x}</button></div>`
    : `<div class="top-row top-hist-bar"><button class="icon-btn ghost" data-act="menu" aria-label="Buka menu">${I.menu}</button><h1 class="title top-center">Riwayat</h1><div class="acts"><button class="icon-btn ghost" data-act="search" aria-label="Cari">${I.search}</button><button class="icon-btn ghost" data-act="cal" aria-pressed="${UI.calOpen}" aria-label="Kalender">${I.cal}</button></div></div>`;

  const sumRow = `
    <div class="hist-sum-bar">
      <button type="button" class="period-box" data-act="period-open" aria-label="Pilih periode ${esc(box.top)} ${esc(box.bottom)}">
        <span class="pb-top">${esc(box.top)}</span>
        <span class="pb-bot"><span>${esc(box.bottom)}</span><span class="pb-caret" aria-hidden="true">▾</span></span>
      </button>
      <div class="hist-metrics">
        <div class="hm">
          <span class="lab">Pengeluaran</span>
          <b class="hm-val out">${numFmt(outTotal)}</b>
        </div>
        <div class="hm">
          <span class="lab">Pemasukan</span>
          <b class="hm-val in">${numFmt(inTotal)}</b>
        </div>
        <div class="hm">
          <span class="lab">Saldo</span>
          <b class="hm-val ${saldo < 0 ? 'out' : ''}">${numSigned(saldo)}</b>
        </div>
      </div>
    </div>
  `;

  return `<div class="top top-sticky-hist">${headerRow}${sumRow}</div>`;
}

function vCal(snap: ViewSnapshot, UI: UiState): string {
  const today = getToday();
  const todayS = ymd(today);
  const m = UI.calMonth;
  const y = m.getFullYear();
  const mo = m.getMonth();
  const first = new Date(y, mo, 1);
  const n = new Date(y, mo + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const pre = `${y}-${pad(mo + 1)}`;
  const map = snap.calMonthTotals?.byDay || {};
  const ti = snap.calMonthTotals?.totalIn || 0;
  const to = snap.calMonthTotals?.totalOut || 0;

  let h = `<div class="card cal"><div class="cal-head"><button class="icon-btn sm" data-act="calnav" data-dir="-1" aria-label="Bulan sebelumnya">${I.l}</button><b>${MONTHS[mo]} ${y}</b><button class="icon-btn sm" data-act="calnav" data-dir="1" aria-label="Bulan berikutnya">${I.r}</button></div><div class="cal-grid">`;
  for (const x of ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']) {
    h += `<div class="cal-dow">${x}</div>`;
  }
  for (let i = 0; i < lead; i++) h += '<div></div>';
  for (let d = 1; d <= n; d++) {
    const key = `${pre}-${pad(d)}`;
    const v = map[key];
    const sel = UI.filter === 'harian' && ymd(UI.anchor) === key;
    h += `<button class="cal-cell${key === todayS ? ' today' : ''}${sel ? ' sel' : ''}" data-act="calpick" data-d="${key}" aria-label="${d} ${MONTHS[mo]}"><span>${d}</span>${v && v.in ? `<small class="in">+${cmp(v.in)}</small>` : ''}${v && v.out ? `<small class="out">-${cmp(v.out)}</small>` : ''}</button>`;
  }
  return `${h}</div><div class="cal-foot"><span class="in">Pemasukan ${rp(ti)}</span><span class="out">Pengeluaran ${rp(to)}</span></div></div>`;
}

function txRowFlat(t: TransactionViewRow): string {
  const cat = txCategoryVisual(t);
  const iconHtml = renderCategoryIcon({
    icon_type: cat.icon_type,
    icon_value: cat.icon_value,
    icon_bg: cat.icon_bg,
    sizePx: 40,
  });
  const subParts = [t.note, t.account_name].filter(Boolean).join(' · ');
  const planChip =
    t.plan_id && t.plan_name
      ? `<small class="tx-plan-chip">Rencana: ${esc(t.plan_name)}</small>`
      : '';
  const amtText = t.kind === 'out' ? `-${numFmt(t.amount)}` : numFmt(t.amount);
  return `<button class="tx-row-flat" data-act="tx" data-id="${esc(t.id)}">${iconHtml}<span class="t"><b>${esc(cat.name)}</b>${subParts ? `<span>${esc(subParts)}</span>` : ''}${planChip}</span><span class="amt ${t.kind}">${amtText}</span></button>`;
}

function transferRowFlat(tr: TransferViewRow): string {
  const fromName = tr.from_account_name || 'Rekening';
  const toName = tr.to_account_name || 'Rekening';
  const title = `Transfer: ${fromName} ke ${toName}`;
  const iconHtml = `<span class="cat-ico tr-ico" style="width:40px;height:40px" aria-hidden="true">${I.swap}</span>`;
  return `<button class="tx-row-flat" data-act="tr" data-id="${esc(tr.id)}">${iconHtml}<span class="t"><b>${esc(title)}</b>${tr.note ? `<span>${esc(tr.note)}</span>` : ''}</span><span class="amt neutral">${numFmt(tr.amount)}</span></button>`;
}

export function histBody(snap: ViewSnapshot, UI: UiState): string {
  const today = getToday();
  const r = rangeOf(UI.filter, UI.anchor, UI.from, UI.to, today);
  let h = '';

  if (UI.calOpen) h += vCal(snap, UI);

  if (UI.filter !== 'periode') {
    h += `<div class="hist-shift-strip"><button type="button" class="shift-mini" data-act="shift" data-dir="-1" aria-label="Periode sebelumnya">${I.l}</button><span class="shift-label">${esc(r.label)}</span><button type="button" class="shift-mini" data-act="shift" data-dir="1" aria-label="Periode berikutnya">${I.r}</button></div>`;
  } else {
    h += `<div class="hist-shift-strip"><button type="button" class="shift-mini-btn" data-act="period-open">${esc(r.label)}</button></div>`;
  }

  if (snap.sample) {
    h += '<div class="note"><span>Kamu melihat data contoh.</span><button class="link" data-act="ask-wipe">Hapus data contoh</button></div>';
  }

  const list = snap.histRows;
  if (!list.length) {
    h += `<div class="empty"><b>${UI.search ? 'Tidak ada hasil' : 'Belum ada transaksi'}</b>${UI.search ? 'Coba kata kunci lain.' : 'Ketuk tombol + untuk mencatat pengeluaran, pemasukan, atau transfer.'}</div>`;
    return h;
  }

  let cur: string | null = null;
  let grp: HistoryEntry[] = [];
  const flush = () => {
    if (!grp.length || !cur) return;
    let po = 0;
    let pi = 0;
    for (const item of grp) {
      if (item.entryKind === 'tx') {
        if (item.kind === 'out') po += item.amount;
        else pi += item.amount;
      }
    }
    const { dateLabel, weekday } = dayHeaderParts(cur);
    const rightParts: string[] = [];
    if (po > 0) rightParts.push(`<span>Pengeluaran: ${numFmt(po)}</span>`);
    if (pi > 0) rightParts.push(`<span>Pemasukan: ${numFmt(pi)}</span>`);

    h += `<section class="day-flat"><div class="day-h-flat"><span class="day-l"><span>${esc(dateLabel)}</span><span class="day-w">${esc(weekday)}</span></span><span class="day-r">${rightParts.join('')}</span></div><div class="day-rows">${grp
      .map((item) =>
        item.entryKind === 'tx' ? txRowFlat(item) : transferRowFlat(item)
      )
      .join('')}</div></section>`;
  };

  for (const t of list) {
    if (t.date !== cur) {
      flush();
      cur = t.date;
      grp = [];
    }
    grp.push(t);
  }
  flush();
  return h;
}

function vRiwayat(snap: ViewSnapshot, UI: UiState): string {
  return `${topHist(UI, snap)}<div id="hist-body" class="hist-swipe-zone">${histBody(snap, UI)}</div>`;
}

let lastDonutKey = '';
let lastDonutSvg = '';

function getMemoizedDonutSvg(
  rows: CategoryBreakdownRow[],
  total: number
): string {
  const key = `${total}|${rows.map((r) => `${r.c.id}:${r.v}`).join(',')}`;
  if (key !== lastDonutKey) {
    lastDonutSvg = donutSvg(rows, total);
    lastDonutKey = key;
  }
  return lastDonutSvg;
}

/* Views: Grafik */
function vGrafik(snap: ViewSnapshot, UI: UiState): string {
  const today = getToday();
  const type: TxType = UI.gType;

  const menuOpen = Boolean(UI.gMenuOpen);
  const menuItems: Array<{ v: ChartRange; label: string }> = [
    { v: 'mingguan', label: 'Pekan' },
    { v: 'bulanan', label: 'Bulan' },
    { v: 'tahunan', label: 'Tahun' },
    { v: 'periode', label: 'Periode' },
  ];

  const menuHtml = menuOpen
    ? `<div class="g-period-menu" id="g-period-menu" role="menu" aria-label="Pilih jenis periode">${menuItems
      .map((opt) => {
        const active = UI.gRange === opt.v;
        return `<button type="button" class="g-menu-item${active ? ' is-active' : ''}" role="menuitemradio" aria-checked="${active}" data-act="g-range-menu" data-v="${opt.v}"><span>${opt.label}</span><span class="g-menu-chk" aria-hidden="true">${active ? I.check : ''}</span></button>`;
      })
      .join('')}</div>`
    : '';

  let secondRowHtml = '';
  if (UI.gRange === 'periode') {
    secondRowHtml = `<div class="g-range-row"><label class="field"><span class="fl">Dari</span><input type="date" data-bind="ui.gFrom" data-rerender value="${esc(UI.gFrom)}" aria-label="Tanggal mulai"></label><label class="field"><span class="fl">Sampai</span><input type="date" data-bind="ui.gTo" data-rerender value="${esc(UI.gTo)}" aria-label="Tanggal selesai"></label></div>`;
  } else {
    const tabs = getGrafikPeriodTabs(UI.gRange, UI.gAnchor, today);
    secondRowHtml = `<div class="g-ptabs" id="g-ptabs" role="tablist" aria-label="Pilih periode"><span class="g-ptab-ind" aria-hidden="true"></span>${tabs
      .map(
        (t) =>
          `<button type="button" class="g-ptab${t.active ? ' is-active' : ''}" role="tab" aria-selected="${t.active}" data-act="g-period-pick" data-d="${t.anchorYmd}">${esc(t.label)}</button>`
      )
      .join('')}</div>`;
  }

  let h = `<div class="grafik-page"><h1 class="sr-only">Grafik</h1><div class="top grafik-top"><div class="g-top-row"><div class="seg g-type-seg" role="group" aria-label="Jenis transaksi"><span class="g-type-ind" aria-hidden="true"></span>${segBtn('g-type', 'out', 'Pengeluaran', type)}${segBtn('g-type', 'in', 'Pemasukan', type)}</div><div class="g-cal-wrap"><button type="button" class="icon-btn g-cal-btn" data-act="g-menu-toggle" aria-label="Pilih jenis periode" aria-haspopup="menu" aria-expanded="${menuOpen}" aria-controls="g-period-menu" aria-pressed="${menuOpen}">${I.cal}</button>${menuHtml}</div></div>${secondRowHtml}</div><div id="g-chart-body">${grafikChartBody(snap, UI)}</div></div>`;
  return h;
}

export function grafikChartBody(snap: ViewSnapshot, UI: UiState): string {
  const today = getToday();
  const r = rangeOf(UI.gRange, UI.gAnchor, UI.gFrom, UI.gTo, today);
  const type: TxType = UI.gType;
  const gData = snap.grafik;
  const total = gData?.breakdown.total || 0;
  const rows = gData?.breakdown.rows || [];
  const count = gData?.breakdown.count || 0;
  const maxTx =
    gData?.breakdown.maxTx && gData.breakdown.maxTx > 0
      ? gData.breakdown.maxTx
      : rows[0]?.v || 0;

  if (!total) {
    return `<div class="card empty g-empty"><b>Belum ada data</b><p>Tidak ada ${type === 'out' ? 'pengeluaran' : 'pemasukan'} pada periode ini.</p></div>`;
  }

  const pageIndex = Math.max(0, Math.min(2, UI.gPage ?? 0));
  const totalLabel =
    type === 'out' ? 'Total pengeluaran' : 'Total pemasukan';
  const sharedDonutSvg = getMemoizedDonutSvg(rows, total);
  const days = countDaysInclusive(r.s, r.e);
  const avgDay = total / days;
  const avgTx = count > 0 ? total / count : 0;

  const page1Legend = rows
    .map(
      (x, i) =>
        `<div class="g-leg-row"><span class="g-leg-dot" style="background:var(--c${(i % 8) + 1})" aria-hidden="true"></span><span class="g-leg-name">${esc(x.c.name)}</span><span class="g-leg-val">${x.percent.toFixed(1).replace('.', ',')}%</span></div>`
    )
    .join('');

  const page2Legend = rows
    .map(
      (x, i) =>
        `<div class="g-leg-row"><span class="g-leg-dot" style="background:var(--c${(i % 8) + 1})" aria-hidden="true"></span><span class="g-leg-name">${esc(x.c.name)}</span><span class="g-leg-val g-leg-amt">${rp(x.v)}</span></div>`
    )
    .join('');

  const dotLabels = [
    'Halaman 1: Per kategori',
    'Halaman 2: Nominal per kategori',
    'Halaman 3: Total & rata-rata',
  ];

  let h = '';
  h += `<section class="card g-chart-card" aria-label="Kartu grafik">
    <div class="g-pager" id="g-pager" role="region" aria-label="Halaman ringkasan grafik" data-page="${pageIndex}">
      <div class="g-page" data-page-idx="0">
        <div class="g-page-title">PER KATEGORI</div>
        <div class="g-split">
          <div class="donut g-donut">${sharedDonutSvg}<div class="donut-c"><span>${totalLabel}</span><b class="${type}">${rp(total)}</b></div></div>
          <div class="g-legend">${page1Legend}</div>
        </div>
      </div>
      <div class="g-page" data-page-idx="1">
        <div class="g-page-title">NOMINAL PER KATEGORI</div>
        <div class="g-split">
          <div class="donut g-donut">${sharedDonutSvg}<div class="donut-c"><span>${totalLabel}</span><b class="${type}">${rp(total)}</b></div></div>
          <div class="g-legend">${page2Legend}</div>
        </div>
      </div>
      <div class="g-page" data-page-idx="2">
        <div class="g-page-title">TOTAL & RATA-RATA</div>
        <div class="g-stats-grid">
          <div class="g-stat-hero"><span class="g-stat-lbl">${totalLabel}</span><b class="g-stat-big">${rp(total)}</b></div>
          <div class="g-stat-box"><span class="g-stat-lbl">Rata-rata/hari</span><b class="g-stat-val">${rp(avgDay)}</b></div>
          <div class="g-stat-box"><span class="g-stat-lbl">Rata-rata/transaksi</span><b class="g-stat-val">${rp(avgTx)}</b></div>
          <div class="g-stat-box"><span class="g-stat-lbl">Jumlah transaksi</span><b class="g-stat-val">${numFmt(count)}</b></div>
          <div class="g-stat-box"><span class="g-stat-lbl">Transaksi terbesar</span><b class="g-stat-val">${rp(maxTx)}</b></div>
        </div>
      </div>
    </div>
    <div class="g-dots" role="group" aria-label="Indikator halaman grafik">${dotLabels
      .map(
        (lbl, idx) =>
          `<button type="button" class="g-dot${pageIndex === idx ? ' is-active' : ''}" data-act="g-page" data-v="${idx}" aria-label="${lbl}" aria-pressed="${pageIndex === idx}"><span class="g-dot-pill" aria-hidden="true"></span></button>`
      )
      .join('')}</div>
  </section>`;

  h += `<section class="card g-cat-card" aria-label="Daftar kategori">${rows
    .map(
      (x, i) =>
        `<div class="g-cat-row">${renderCategoryIcon({
          icon_type: x.c.icon_type,
          icon_value: x.c.icon_value,
          icon_bg: x.c.icon_bg,
          sizePx: 44,
        })}<div class="g-cat-main"><div class="g-cat-head"><span class="g-cat-name">${esc(x.c.name)}</span><b class="g-cat-amt">${rp(x.v)}</b></div><div class="g-cat-meter"><div class="g-cat-bar" aria-hidden="true"><i style="width:${x.percent.toFixed(1)}%;background:var(--c${(i % 8) + 1})"></i></div><span class="g-cat-pct">${x.percent.toFixed(1).replace('.', ',')}%</span></div></div></div>`
    )
    .join('')}</section>`;

  return h;
}

/* Views: Tambah / Ubah */
function vTambah(snap: ViewSnapshot, UI: UiState): string {
  const f = UI.form;
  if (!f) return '';

  const topBar = `
    <header class="add-top">
      <button type="button" class="add-cancel" data-act="add-cancel">Batalkan</button>
      <h1 class="add-title">${f.id ? 'Ubah' : 'Tambahkan'}</h1>
      <span class="add-top-spacer" aria-hidden="true"></span>
    </header>
  `;

  const tabDisabledTransfer = f.id && f.editingOrigin === 'tx' ? ' data-edit-locked="1"' : '';
  const tabDisabledTx = f.id && f.editingOrigin === 'transfer' ? ' data-edit-locked="1"' : '';

  const tabs = `
    <div class="add-tabs" role="tablist" aria-label="Jenis pencatatan">
      <span class="add-tab-ind" aria-hidden="true"></span>
      <button type="button" class="add-tab" data-act="add-tab" data-v="out" aria-pressed="${f.mode === 'out'}"${tabDisabledTx}>Pengeluaran</button>
      <button type="button" class="add-tab" data-act="add-tab" data-v="in" aria-pressed="${f.mode === 'in'}"${tabDisabledTx}>Pemasukan</button>
      <button type="button" class="add-tab" data-act="add-tab" data-v="transfer" aria-pressed="${f.mode === 'transfer'}"${tabDisabledTransfer}>Transfer</button>
    </div>
  `;

  return `<div class="add-screen">${topBar}${tabs}<div id="add-body" class="add-body">${addBody(snap, UI)}</div></div>`;
}

export function addBody(snap: ViewSnapshot, UI: UiState): string {
  const f = UI.form;
  if (!f) return '';
  const today = getToday();
  const ev = evaluateExpression(f.expr);
  const exprText = formatExpressionDisplay(f.expr);

  const visibleCats =
    f.mode === 'transfer'
      ? []
      : snap.cats.filter((c) => c.kind === f.mode && !c.hidden);

  const selectedCat =
    f.mode === 'transfer'
      ? null
      : visibleCats.find((c) => c.id === f.cat) ||
      snap.cats.find((c) => c.id === f.cat && c.kind === f.mode) ||
      null;

  const selectedAcct = snap.accts.find((a) => a.id === f.acct) || snap.accts[0] || null;
  const fromAcct = snap.accts.find((a) => a.id === f.fromAcct) || null;
  const toAcct = snap.accts.find((a) => a.id === f.toAcct) || null;

  const balMap = new Map(snap.acctBalances.map((b) => [b.account.id, b.balance]));

  const isTargetValid =
    f.mode === 'transfer'
      ? Boolean(fromAcct && toAcct && fromAcct.id !== toAcct.id)
      : Boolean(selectedCat && selectedAcct);

  const needsEval = ev.hasOperator;
  const canConfirm = needsEval
    ? true // Tekan pertama kali menghitung ekspresi (=)
    : ev.isPositive && isTargetValid;

  const previewSrc =
    f.pendingImgDataUrl || (!f.imgRemoved && f.img ? getCachedImageUrl(f.img) : '');

  let midArea = '';
  if (f.mode === 'transfer') {
    const fromBal = fromAcct ? balMap.get(fromAcct.id) : undefined;
    const toBal = toAcct ? balMap.get(toAcct.id) : undefined;
    midArea = `
      <div class="add-mid">
        <div class="add-tr-cards">
          <button type="button" class="add-tr-card" data-act="add-pick-from" aria-label="Pilih rekening asal">
            <span class="add-tr-lbl">Dari rekening</span>
            <span class="add-tr-val">
              <span class="add-tr-ico" aria-hidden="true">${esc(fromAcct?.icon_value || '🏦')}</span>
              <span class="add-tr-meta">
                <b>${esc(fromAcct?.name || 'Pilih rekening')}</b>
                ${fromBal !== undefined ? `<small>Saldo: ${rp(fromBal)}</small>` : ''}
              </span>
              <span class="add-tr-chev" aria-hidden="true">${I.down}</span>
            </span>
          </button>

          <div class="add-swap-wrap">
            <button type="button" class="add-swap-btn" data-act="add-swap-accts" aria-label="Tukar rekening asal dan tujuan"${snap.accts.length < 2 ? ' disabled' : ''}>
              ${I.swap}
            </button>
          </div>

          <button type="button" class="add-tr-card" data-act="add-pick-to" aria-label="Pilih rekening tujuan">
            <span class="add-tr-lbl">Ke rekening</span>
            <span class="add-tr-val">
              <span class="add-tr-ico" aria-hidden="true">${esc(toAcct?.icon_value || '🏦')}</span>
              <span class="add-tr-meta">
                <b>${esc(toAcct?.name || 'Pilih rekening')}</b>
                ${toBal !== undefined ? `<small>Saldo: ${rp(toBal)}</small>` : ''}
              </span>
              <span class="add-tr-chev" aria-hidden="true">${I.down}</span>
            </span>
          </button>

          ${snap.accts.length < 2
        ? '<div class="add-tr-warn">Tambahkan minimal 2 rekening di menu Laporan → Rekening untuk melakukan transfer.</div>'
        : ''
      }
        </div>
      </div>
    `;
  } else {
    const tiles = visibleCats
      .map((c) => {
        const isSel = selectedCat?.id === c.id;
        return `<button type="button" class="add-cat-cell" data-act="add-cat-pick" data-id="${esc(c.id)}" aria-pressed="${isSel}">
          ${renderCategoryIcon({
          icon_type: c.icon_type,
          icon_value: c.icon_value,
          icon_bg: isSel ? 'var(--accent)' : 'var(--add-cat-idle)',
          sizePx: 48,
          className: isSel ? 'cat-add-sel' : 'cat-add-idle',
        })}
          <span class="add-cat-nm">${esc(c.name)}</span>
        </button>`;
      })
      .join('');

    const settingsTile = `<button type="button" class="add-cat-cell add-cat-settings" data-act="add-cat-manage" aria-label="Pengaturan kategori">
      <span class="cat-ico cat-add-idle cat-add-settings-ico" style="width:48px;height:48px" aria-hidden="true">${I.plus}</span>
      <span class="add-cat-nm">Atur</span>
    </button>`;

    midArea = `
      <div class="add-mid">
        ${visibleCats.length === 0
        ? '<div class="add-cat-empty">Semua kategori disembunyikan. Ketuk <b>Atur</b> untuk menampilkan atau menambah kategori.</div>'
        : ''
      }
        <div class="add-cat-grid">${tiles}${settingsTile}</div>
      </div>
    `;
  }

  const leftAccountControl =
    f.mode === 'transfer'
      ? `<span class="add-acct-pill" aria-label="Transfer antar rekening">${I.swap}<span>${esc(fromAcct?.name || '?')} → ${esc(toAcct?.name || '?')}</span></span>`
      : `<button type="button" class="add-acct-btn" data-act="add-pick-acct" aria-label="Pilih rekening ${esc(selectedAcct?.name || '')}" title="${esc(selectedAcct?.name || 'Pilih rekening')}">
          <span class="add-acct-emoji" aria-hidden="true">${esc(selectedAcct?.icon_value || '🏦')}</span>
          <span class="add-acct-nm">${esc(selectedAcct?.name || 'Rekening')}</span>
        </button>`;

  const subtotalText = ev.hasOperator
    ? `= ${ev.roundedValue <= 0 ? '0' : formatNumberId(ev.roundedValue)}`
    : '';

  const dateBtnText = numpadDateLabel(f.date, today);

  const confirmBtnContent = needsEval
    ? '<span class="np-eq">=</span>'
    : `<span class="np-chk">${I.check}</span>`;

  const padCollapsed = f.mode === 'transfer' && !f.transferPadOpen;

  const dock = `
    <div class="add-dock${UI.noteEditing ? ' note-editing' : ''}${padCollapsed ? ' numpad-collapsed' : ''}">
      <div class="add-amt-row"${f.mode === 'transfer' ? ' data-act="add-amt-toggle-pad" role="button" tabindex="0" aria-label="Atur nominal transfer"' : ''}>
        ${leftAccountControl}
        <div class="add-expr-wrap" aria-live="polite">
          <div id="add-expr-main" class="add-expr-main" role="textbox" aria-readonly="true" aria-label="Jumlah"><span class="add-expr-txt">${esc(exprText)}</span></div>
          ${subtotalText ? `<div id="add-expr-sub" class="add-expr-sub${ev.roundedValue <= 0 ? ' warn' : ''}">${esc(subtotalText)}</div>` : '<div id="add-expr-sub" class="add-expr-sub"></div>'}
        </div>
      </div>

      <div class="add-note-row">
        <label class="add-note-lbl" for="add-note">Catatan :</label>
        <input id="add-note" class="add-note-inp" type="text" enterkeyhint="done" maxlength="120" value="${esc(f.note)}" placeholder="Masukkan catatan..." autocomplete="off">
        ${previewSrc
      ? `<div class="add-note-thumb-wrap"><button type="button" class="add-note-thumb" data-act="add-photo-pick" aria-label="Ganti foto"><img src="${esc(previewSrc)}" alt="Foto lampiran"></button><button type="button" class="add-note-thumb-del" data-act="add-photo-del" aria-label="Hapus foto">${I.x}</button></div>`
      : ''
    }
        <button type="button" class="add-cam-btn" data-act="add-photo-pick" aria-label="Lampirkan foto">${I.cam}</button>
      </div>

      <div class="add-numpad" role="group" aria-label="Numpad kalkulator">
        <button type="button" class="np-key" data-act="np-digit" data-v="7">7</button>
        <button type="button" class="np-key" data-act="np-digit" data-v="8">8</button>
        <button type="button" class="np-key" data-act="np-digit" data-v="9">9</button>
        <button type="button" class="np-key np-date" data-act="add-date-open" aria-label="Pilih tanggal ${esc(dateBtnText)}">${I.cal}<span>${esc(dateBtnText)}</span></button>

        <button type="button" class="np-key" data-act="np-digit" data-v="4">4</button>
        <button type="button" class="np-key" data-act="np-digit" data-v="5">5</button>
        <button type="button" class="np-key" data-act="np-digit" data-v="6">6</button>
        <button type="button" class="np-key np-op" data-act="np-op" data-v="+" aria-label="Tambah">+</button>

        <button type="button" class="np-key" data-act="np-digit" data-v="1">1</button>
        <button type="button" class="np-key" data-act="np-digit" data-v="2">2</button>
        <button type="button" class="np-key" data-act="np-digit" data-v="3">3</button>
        <div class="np-split">
          <button type="button" class="np-key np-op" data-act="np-comma" aria-label="Koma desimal">,</button>
          <button type="button" class="np-key np-op" data-act="np-op" data-v="-" aria-label="Kurang">−</button>
        </div>

        <button type="button" class="np-key" data-act="np-digit" data-v="0">0</button>
        <button type="button" class="np-key" data-act="np-000">000</button>
        <button type="button" id="np-back" class="np-key np-fn" data-act="np-back" aria-label="Hapus satu karakter (tahan untuk bersihkan)">${I.backspace}</button>
        <button type="button" id="np-confirm" class="np-key np-confirm${canConfirm ? '' : ' is-disabled'}" data-act="np-confirm" aria-label="${needsEval ? 'Hitung hasil' : 'Simpan'}"${canConfirm ? '' : ' aria-disabled="true"'}>${confirmBtnContent}</button>
      </div>
    </div>
  `;

  const showDock = f.mode === 'transfer' || Boolean(selectedCat);
  return showDock ? `${midArea}${dock}` : midArea;
}

/* Views: Laporan */
function vAnalisis(snap: ViewSnapshot, UI: UiState): string {
  const today = getToday();
  const m = UI.repMonth;
  const an = snap.analisis;
  if (!an) return '';

  const isCur =
    m.getFullYear() === today.getFullYear() && m.getMonth() === today.getMonth();
  const isFut = m > monthStart(today);
  const elapsed = isFut ? 0 : isCur ? today.getDate() : an.curDays;
  const avg = elapsed ? an.curOut / elapsed : 0;

  let h = `<div class="nav-date"><button class="icon-btn sm" data-act="rep-shift" data-dir="-1" aria-label="Bulan sebelumnya">${I.l}</button><b>${MONTHS[m.getMonth()]} ${m.getFullYear()}</b><button class="icon-btn sm" data-act="rep-shift" data-dir="1" aria-label="Bulan berikutnya">${I.r}</button></div>`;
  h += `<div class="card sum"><div><div class="lab">Pengeluaran</div><div class="val out">${rp(an.curOut)}</div></div><div><div class="lab">Pemasukan</div><div class="val in">${rp(an.curInc)}</div></div><div><div class="lab">Selisih</div><div class="val ${an.curInc - an.curOut < 0 ? 'out' : 'in'}">${rps(an.curInc - an.curOut)}</div></div></div>`;

  const delta = an.prevOut
    ? Math.round(((an.curOut - an.prevOut) / an.prevOut) * 100)
    : null;
  const deltaText =
    delta === null || !an.curOut
      ? '-'
      : delta === 0
        ? 'Sama (0%)'
        : `${delta > 0 ? 'Naik ' : 'Turun '}${Math.abs(delta)}%`;
  const deltaClass = delta != null && delta > 0 ? 'out' : 'in';

  const topCatHtml = an.topCat
    ? `<span class="topcat-inline">${renderCategoryIcon({
      icon_type: an.topCat.c.icon_type,
      icon_value: an.topCat.c.icon_value,
      icon_bg: an.topCat.c.icon_bg,
      sizePx: 22,
    })}<span>${esc(an.topCat.c.name)}</span></span>`
    : '-';

  h += `<div class="stats" style="margin-top:10px"><div class="card stat"><div class="lab">Rata-rata/hari</div><div class="val">${rp(avg)}</div></div><div class="card stat"><div class="lab">Dibanding bulan lalu</div><div class="val ${deltaClass}">${deltaText}</div></div><div class="card stat"><div class="lab">Kategori terbesar</div><div class="val">${topCatHtml}</div></div><div class="card stat"><div class="lab">Jumlah transaksi</div><div class="val">${an.curCount}</div></div></div>`;

  h += `<div class="sec-t">Enam bulan terakhir</div><div class="card pad"><div class="keys"><span class="key-in"><span class="key-dot in-dot">●</span> Pemasukan</span><span class="key-out"><span class="key-dot out-dot">●</span> Pengeluaran</span></div>${barSvg(an.sixMonthBuckets, ['var(--income)', 'var(--bar-out)'])}</div>`;
  h += `<div class="top-row" style="margin-top:22px"><h2 class="sec-t" style="margin:0">Anggaran bulanan</h2><button class="btn sec sm" data-act="budget">${an.budgetTotal ? 'Atur' : 'Buat anggaran'}</button></div>`;

  const bs = an.budgetStatus;
  if (!bs.hasAnyBudget) {
    return `${h}<div class="card empty" style="margin-top:10px"><b>Belum ada anggaran</b>Tetapkan batas pengeluaran per bulan agar mudah dipantau.</div>`;
  }

  if (bs.totalLimit > 0) {
    h += `<div class="card pad" style="margin-top:10px"><div style="display:flex;justify-content:space-between;gap:8px"><span class="lab">Terpakai</span><span class="lab">Anggaran</span></div><div style="display:flex;justify-content:space-between;gap:8px;font-weight:700"><span class="out">${rp(bs.totalSpent)}</span><span>${rp(bs.totalLimit)}</span></div><div class="prog ${bs.totalSeverity}" role="progressbar" aria-valuenow="${Math.round(bs.totalPercent)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${bs.totalPercent.toFixed(1)}%"></i></div><p class="hint" style="margin:8px 0 0">${bs.totalRemaining >= 0 ? `Sisa ${rp(bs.totalRemaining)}` : `Melebihi ${rp(-bs.totalRemaining)}`}${bs.dailyAllowance !== null ? ` · boleh dipakai ${rp(bs.dailyAllowance)} per hari` : ''}</p></div>`;
  }

  if (bs.categories.length) {
    h += `<div class="card" style="margin-top:10px">${bs.categories
      .map(
        (item) =>
          `<div class="leg" style="grid-template-columns:40px minmax(0,1fr)">${renderCategoryIcon({
            icon_type: item.cat.icon_type,
            icon_value: item.cat.icon_value,
            icon_bg: item.cat.icon_bg,
            sizePx: 40,
          })}<span class="t"><div style="display:flex;justify-content:space-between;gap:8px"><b style="display:inline">${esc(item.cat.name)}</b><span style="display:inline;font-variant-numeric:tabular-nums">${cmp(item.spent)} / ${cmp(item.limit)}</span></div><div class="prog ${item.severity}"><i style="width:${item.percent.toFixed(1)}%"></i></div></span></div>`
      )
      .join('')}</div>`;
  }
  return h;
}

function vRekening(snap: ViewSnapshot, UI: UiState): string {
  const rek = snap.rekening;
  if (!rek) return '';
  const totalSaldo = rek.balances.reduce((sum, b) => sum + b.balance, 0);
  let h = `<div class="card hero"><div class="lab">Total saldo</div><div class="big ${totalSaldo < 0 ? 'out' : ''}">${rps(totalSaldo)}</div></div>`;
  h += `<div class="btns" style="margin-top:14px"><button class="btn cta" data-act="acct-new">${I.plus} Tambah rekening</button><button class="btn sec" data-act="acct-manage" aria-pressed="${UI.manage}">${UI.manage ? 'Selesai' : 'Kelola rekening'}</button></div>`;

  if (rek.balances.length > 0) {
    h += `<div class="sec-t">Daftar rekening</div><div class="card">${rek.balances
      .map((info) => {
        return `<div class="acct is-asset"><span class="ico">${esc(info.account.icon_value)}</span><span class="t"><b>${esc(info.account.name)}</b><span>Saldo rekening</span></span><span class="amt ${info.balance < 0 ? 'out' : 'in'}">${rps(info.balance)}${UI.manage ? `<button class="icon-btn sm" data-act="acct-edit" data-id="${esc(info.account.id)}" aria-label="Ubah ${esc(info.account.name)}">${I.edit}</button>` : ''}</span></div>`;
      })
      .join('')}</div>`;
  } else {
    h += '<div class="card empty" style="margin-top:14px"><b>Belum ada rekening</b>Tambahkan rekening agar transaksi bisa dicatat per rekening.</div>';
  }
  return h;
}

export function reportSubpage(snap: ViewSnapshot, UI: UiState): string {
  const repTab: ReportTab = UI.repTab;
  if (repTab === 'rekening') return vRekening(snap, UI);
  return vAnalisis(snap, UI);
}

function vLaporan(snap: ViewSnapshot, UI: UiState): string {
  const repTab: ReportTab = UI.repTab === 'rekening' ? 'rekening' : 'analisis';
  const h = `<div class="top"><div class="top-row"><div><span class="brand">Myney</span><h1 class="title">Laporan</h1></div></div><div class="seg rep-seg" role="tablist" aria-label="Sub-halaman laporan"><span class="rep-seg-ind" aria-hidden="true"></span>${segBtn('rep-tab', 'analisis', 'Analisis', repTab)}${segBtn('rep-tab', 'rekening', 'Rekening', repTab)}</div></div>`;
  return `${h}<div id="rep-subpage">${reportSubpage(snap, UI)}</div>`;
}

/* Views: Saya */
function vSaya(snap: ViewSnapshot): string {
  const nm = snap.profileName || 'Pengguna';
  const th = snap.theme === 'dark' ? 'dark' : 'light';
  const { txCount, transferCount, catCount, acctCount } = snap.counts;
  let h = '<div class="top"><div class="top-row"><div><span class="brand">Myney</span><h1 class="title">Saya</h1></div></div></div>';
  h += `<div class="card profile"><span class="avatar">${esc(nm.trim().charAt(0).toUpperCase() || 'M')}</span><div style="flex:1;min-width:0"><label class="lab" for="p-name">Nama</label><input class="inp" id="p-name" data-bind="profile.name" value="${esc(nm)}" maxlength="30" style="margin-top:4px" autocomplete="off"></div></div>`;
  h += `<div class="sec-t">Tampilan</div><div class="seg theme-seg" role="group" aria-label="Tampilan tema"><span class="theme-seg-ind" aria-hidden="true"></span>${segBtn('theme', 'light', `${I.sun}<span>Terang</span>`, th)}${segBtn('theme', 'dark', `${I.moon}<span>Gelap</span>`, th)}</div>`;
  h += `<div class="sec-t">Preferensi input</div><div class="card"><button type="button" class="menu" data-act="toggle-haptic" role="switch" aria-checked="${snap.hapticEnabled}"><span>Getaran tombol numpad<small>Umpan balik getar halus saat mengetuk angka</small></span><span class="switch-pill${snap.hapticEnabled ? ' on' : ''}" aria-hidden="true"><i></i></span></button></div>`;
  h += `<div class="sec-t">Bantuan</div><div class="card"><button type="button" class="menu" data-act="open-tutorial"><span>Panduan aplikasi<small>Ikuti room tour pengenalan seluruh fitur Myney</small></span><span class="link">Mulai</span></button></div>`;
  h += `<div class="sec-t">Data</div><div class="card"><div class="menu"><span>Ringkasan<small>${txCount} transaksi${transferCount ? ` · ${transferCount} transfer` : ''} · ${catCount} kategori · ${acctCount} rekening</small></span></div><button class="menu" data-act="backup"><span>Cadangkan data<small>Ekspor satu file .json beserta gambar</small></span><span class="link">Buka</span></button><button class="menu" data-act="restore"><span>Pulihkan dari cadangan<small>Impor dari file .json dengan validasi</small></span><span class="link">Buka</span></button><button class="menu" data-act="ask-sample"><span>Muat data contoh<small>Mengganti data saat ini</small></span><span class="link">Muat</span></button><button class="menu" data-act="ask-wipe"><span class="danger-txt">Hapus semua data<small>Tidak bisa dibatalkan</small></span><span class="link danger-txt">Hapus</span></button></div>`;
  h += '<p class="hint" style="margin-top:16px">Seluruh data tersimpan offline di SQLite privat perangkat ini. Mata uang: Rupiah (Rp). Myney versi 1.0.</p>';
  return h;
}

export function shouldHideNav(UI: UiState): boolean {
  return UI.tab === 'tambah';
}

export function renderNavHtml(UI: UiState, includeIndicator = true): string {
  const nb = (id: TabId, label: string, icon: string) =>
    `<button class="nb" data-act="tab" data-v="${id}"${UI.tab === id ? ' aria-current="page"' : ''}>${icon}<span>${label}</span></button>`;
  const indicator = includeIndicator
    ? '<span class="nav-indicator" aria-hidden="true"></span>'
    : '';
  const hiddenCls = shouldHideNav(UI) ? ' is-nav-hidden' : '';
  return `<nav class="bar${hiddenCls}" aria-label="Navigasi utama"><div class="bar-in">${indicator}${nb('riwayat', 'Riwayat', I.list)}${nb('grafik', 'Grafik', I.pie)}<button class="nb" data-act="tab" data-v="tambah" aria-label="Tambah data"><span class="add">${I.plus}</span></button>${nb('laporan', 'Laporan', I.doc)}${nb('saya', 'Saya', I.user)}</div></nav>`;
}

export function vNav(UI: UiState): string {
  if (shouldHideNav(UI)) return '';
  return renderNavHtml(UI, false);
}

export function renderPageHtml(snap: ViewSnapshot, UI: UiState): string {
  let h = '';
  if (UI.tab === 'riwayat') h = vRiwayat(snap, UI);
  else if (UI.tab === 'grafik') h = vGrafik(snap, UI);
  else if (UI.tab === 'tambah') h = vTambah(snap, UI);
  else if (UI.tab === 'laporan') h = vLaporan(snap, UI);
  else h = vSaya(snap);
  const appCls = UI.tab === 'tambah' ? 'app app-add' : 'app';
  return `<div class="${appCls}">${h}</div>`;
}

export function renderAppHtml(snap: ViewSnapshot, UI: UiState): string {
  return `${renderPageHtml(snap, UI)}${vNav(UI)}`;
}

/* Modals */
function head(t: string): string {
  return `<div class="sh-head"><div class="sh-t">${t}</div><button class="icon-btn" data-act="close" aria-label="Tutup">${I.x}</button></div>`;
}

function acctIconGrid(list: string[], cur: string): string {
  return `<div class="igrid">${list
    .map(
      (ic) =>
        `<button data-act="pickicon" data-v="${ic}" aria-pressed="${cur === ic}" aria-label="Ikon ${ic}">${ic}</button>`
    )
    .join('')}</div>`;
}

function mTx(snap: ViewSnapshot): string {
  const t = snap.modalTx;
  if (!t) return '';
  const cat = txCategoryVisual(t);
  const imgUrl = t.image_path ? getCachedImageUrl(t.image_path) : '';

  let h = `<div class="sh-head">${renderCategoryIcon({
    icon_type: cat.icon_type,
    icon_value: cat.icon_value,
    icon_bg: cat.icon_bg,
    sizePx: 44,
  })}<div><b>${esc(cat.name)}</b><div class="${t.kind}" style="font:700 22px var(--fd)">${t.kind === 'out' ? '-' : '+'}${rp(t.amount)}</div></div><button class="icon-btn" data-act="close" aria-label="Tutup">${I.x}</button></div>`;
  h += `<dl class="kv"><dt>Tanggal</dt><dd>${fullDate(t.date)}</dd><dt>Rekening</dt><dd>${t.account_name ? esc(t.account_name) : '-'}</dd><dt>Catatan</dt><dd>${t.note ? esc(t.note) : '-'}</dd>${t.plan_id && t.plan_name
    ? `<dt>Terkait rencana</dt><dd><button type="button" class="link" data-act="tx-open-plan" data-id="${esc(t.plan_id)}">${esc(t.plan_name)}</button></dd>`
    : ''
    }</dl>`;
  if (imgUrl) h += `<img class="pic" src="${esc(imgUrl)}" alt="Gambar transaksi">`;
  return h;
}

function mTxFooter(m: Extract<ModalState, { k: 'tx' }>): string {
  if (m.confirm) {
    return '<p style="margin-top:16px;font-weight:600">Hapus transaksi ini?</p><div class="btns"><button class="btn sec" data-act="close">Batal</button><button class="btn danger" data-act="tx-del">Ya, hapus</button></div>';
  }
  return '<div class="btns"><button class="btn sec" data-act="tx-edit">Ubah</button><button class="btn danger" data-act="tx-del">Hapus</button></div>';
}

function mTransfer(snap: ViewSnapshot): string {
  const tr = snap.modalTransfer;
  if (!tr) return '';
  const imgUrl = tr.image_path ? getCachedImageUrl(tr.image_path) : '';
  const fromName = tr.from_account_name || 'Rekening';
  const toName = tr.to_account_name || 'Rekening';

  let h = `<div class="sh-head"><span class="cat-ico tr-ico" style="width:44px;height:44px" aria-hidden="true">${I.swap}</span><div><b>Transfer</b><div style="font:700 22px var(--fd)">${rp(tr.amount)}</div></div><button class="icon-btn" data-act="close" aria-label="Tutup">${I.x}</button></div>`;
  h += `<dl class="kv"><dt>Tanggal</dt><dd>${fullDate(tr.date)}</dd><dt>Dari</dt><dd>${esc(fromName)}</dd><dt>Ke</dt><dd>${esc(toName)}</dd><dt>Catatan</dt><dd>${tr.note ? esc(tr.note) : '-'}</dd></dl>`;
  if (imgUrl) h += `<img class="pic" src="${esc(imgUrl)}" alt="Gambar transfer">`;
  return h;
}

function mTransferFooter(m: Extract<ModalState, { k: 'transfer' }>): string {
  if (m.confirm) {
    return '<p style="margin-top:16px;font-weight:600">Hapus catatan transfer ini?</p><div class="btns"><button class="btn sec" data-act="close">Batal</button><button class="btn danger" data-act="tr-del">Ya, hapus</button></div>';
  }
  return '<div class="btns"><button class="btn sec" data-act="tr-edit">Ubah</button><button class="btn danger" data-act="tr-del">Hapus</button></div>';
}

function mAcctPick(snap: ViewSnapshot, m: Extract<ModalState, { k: 'acct-pick' }>): string {
  const title =
    m.target === 'from'
      ? 'Pilih rekening asal'
      : m.target === 'to'
        ? 'Pilih rekening tujuan'
        : 'Pilih rekening';

  const balInfoMap = new Map(snap.acctBalances.map((b) => [b.account.id, b]));
  const items = m.filterGroup
    ? snap.accts.filter((a) => a.group === m.filterGroup)
    : snap.accts;

  const listHtml = items.length
    ? `<div class="card">${items
      .map((a) => {
        const info = balInfoMap.get(a.id);
        const bal = info?.balance ?? a.init ?? 0;
        const avail = info?.available ?? bal;
        const isSel = a.id === m.selectedId;
        const subText = m.showAvailable
          ? `Saldo: ${rps(bal)} · Tersedia: ${rps(avail)}`
          : `Saldo: ${rps(bal)}`;
        return `<button type="button" class="ap-row" data-act="ap-select" data-id="${esc(a.id)}" aria-pressed="${isSel}">
          <span class="ico">${esc(a.icon_value)}</span>
          <span class="t"><b>${esc(a.name)}</b><span>${subText}</span></span>
          <span class="ap-chk" aria-hidden="true">${isSel ? I.check : ''}</span>
        </button>`;
      })
      .join('')}</div>`
    : `<div class="card empty"><b>Belum ada rekening</b>Tambahkan rekening dari menu Laporan → Rekening.</div>`;

  return `${head(title)}${listHtml}`;
}

function mDatePick(m: Extract<ModalState, { k: 'date-pick' }>): string {
  const todayStr = ymd(getToday());
  const y = m.viewYear;
  const mo = m.viewMonth;
  const headerTitle = dialogDateTitle(m.selectedDate);

  let body = '';
  if (m.ymOpen) {
    body = `
      <div class="dp-ym-box">
        <div class="dp-year-nav">
          <button type="button" class="icon-btn sm" data-act="dp-year" data-dir="-1" aria-label="Tahun sebelumnya">${I.l}</button>
          <b>${y}</b>
          <button type="button" class="icon-btn sm" data-act="dp-year" data-dir="1" aria-label="Tahun berikutnya">${I.r}</button>
        </div>
        <div class="dp-months">
          ${MS.map(
      (name, idx) =>
        `<button type="button" class="dp-mo-btn" data-act="dp-set-month" data-m="${idx}" aria-pressed="${idx === mo}">${name}</button>`
    ).join('')}
        </div>
      </div>
    `;
  } else {
    const first = new Date(y, mo, 1);
    const totalDays = new Date(y, mo + 1, 0).getDate();
    const lead = first.getDay(); // Minggu pertama: 0 = Minggu
    const pre = `${y}-${pad(mo + 1)}`;
    const cells: string[] = [];
    for (let i = 0; i < lead; i++) {
      cells.push('<span class="dp-empty"></span>');
    }
    for (let d = 1; d <= totalDays; d++) {
      const key = `${pre}-${pad(d)}`;
      const isToday = key === todayStr;
      const isSel = key === m.selectedDate;
      cells.push(
        `<button type="button" class="dp-cell${isToday ? ' is-today' : ''}${isSel ? ' is-sel' : ''}" data-act="dp-day" data-d="${key}" aria-pressed="${isSel}">${d}</button>`
      );
    }

    body = `
      <div class="dp-dow-row">
        ${['M', 'S', 'S', 'R', 'K', 'J', 'S']
        .map((d) => `<span class="dp-dow">${d}</span>`)
        .join('')}
      </div>
      <div class="dp-grid">${cells.join('')}</div>
    `;
  }

  return `
    <div class="dp-head">
      <div class="dp-year-kicker">${esc(m.selectedDate.slice(0, 4))}</div>
      <div class="dp-title">${esc(headerTitle)}</div>
    </div>
    <div class="dp-nav">
      <button type="button" class="dp-ym-btn" data-act="dp-toggle-ym" aria-expanded="${m.ymOpen}">
        <span>${MONTHS[mo]} ${y}</span>
        <span aria-hidden="true">▾</span>
      </button>
      <div class="dp-arrows">
        <button type="button" class="icon-btn sm ghost" data-act="dp-month" data-dir="-1" aria-label="Bulan sebelumnya">${I.l}</button>
        <button type="button" class="icon-btn sm ghost" data-act="dp-month" data-dir="1" aria-label="Bulan berikutnya">${I.r}</button>
      </div>
    </div>
    <div class="dp-body">${body}</div>
    <div class="dp-foot">
      <button type="button" class="dp-btn" data-act="close">Batalkan</button>
      <button type="button" class="dp-btn dp-btn-ok" data-act="dp-confirm">Konfirmasi</button>
    </div>
  `;
}

function mCatManage(
  snap: ViewSnapshot,
  m: Extract<ModalState, { k: 'cat-manage' }>
): string {
  const list = snap.cats.filter((c) => c.kind === m.kind);
  let h = `<div class="sh-head"><div class="sh-t">Pengaturan kategori</div><button class="btn sm" data-act="cm-add">${I.plus} Tambah</button><button class="icon-btn" data-act="close" aria-label="Tutup">${I.x}</button></div>`;
  h += `<div class="seg cm-kind-seg" style="margin-top:6px"><span class="cm-kind-ind" aria-hidden="true"></span>${segBtn('cm-kind', 'out', 'Pengeluaran', m.kind)}${segBtn('cm-kind', 'in', 'Pemasukan', m.kind)}</div>`;
  h += `<p class="hint" style="margin:8px 0 10px">Seret ikon ≡ untuk mengubah urutan, ketuk ikon mata untuk menyembunyikan.</p>`;
  if (!list.length) {
    h += '<div class="card empty"><b>Belum ada kategori</b>Ketuk + Tambah untuk membuat kategori baru.</div>';
    return h;
  }
  h += `<div id="cm-list" class="card cm-list">${list
    .map(
      (c) => `<div class="cm-row${c.hidden ? ' is-hidden' : ''}" data-cat-id="${esc(c.id)}">
        <button type="button" class="cm-drag" data-drag-cat="${esc(c.id)}" aria-label="Geser urutan ${esc(c.name)}">${I.drag}</button>
        ${renderCategoryIcon({
        icon_type: c.icon_type,
        icon_value: c.icon_value,
        icon_bg: c.icon_bg,
        sizePx: 36,
      })}
        <span class="t"><b>${esc(c.name)}</b>${c.hidden ? '<span>Disembunyikan</span>' : ''}</span>
        <button type="button" class="icon-btn sm" data-act="cm-toggle-hide" data-id="${esc(c.id)}" aria-label="${c.hidden ? 'Tampilkan' : 'Sembunyikan'} ${esc(c.name)}" aria-pressed="${Boolean(c.hidden)}">${c.hidden ? I.eyeOff : I.eye}</button>
        <button type="button" class="icon-btn sm" data-act="cm-edit" data-id="${esc(c.id)}" aria-label="Ubah ${esc(c.name)}">${I.edit}</button>
      </div>`
    )
    .join('')}</div>`;
  return h;
}

function mPhotoPick(UI: UiState): string {
  const hasPhoto = Boolean(
    UI.form?.pendingImgDataUrl || (!UI.form?.imgRemoved && UI.form?.img)
  );
  return `${head('Lampirkan foto')}
    <p class="hint">Foto akan dikompresi (maks. 1280 px) dan disimpan offline di penyimpanan privat perangkat.</p>
    <div class="imgpick-row">
      <button type="button" class="imgpick" data-act="add-photo-camera">${I.cam}<span>Ambil Foto</span></button>
      <button type="button" class="imgpick" data-act="add-photo-gallery">${I.img}<span>Pilih dari Galeri</span></button>
    </div>
    ${hasPhoto ? '<div class="btns" style="margin-top:12px"><button type="button" class="btn danger" data-act="add-photo-del">Hapus Foto</button></div>' : ''}`;
}

function mDiscardConfirm(
  m: Extract<ModalState, { k: 'discard-confirm' }>
): string {
  const isPlan = m.target === 'plan';
  return `
    <div class="sh-t" style="margin-bottom:6px">Buang perubahan?</div>
    <p class="hint" style="margin:0 0 18px">${isPlan
      ? 'Perubahan pada formulir rencana yang belum disimpan akan hilang.'
      : 'Catatan transaksi yang belum disimpan akan hilang.'
    }</p>
    <div class="dp-foot" style="padding:0">
      <button type="button" class="dp-btn" data-act="close">Lanjut edit</button>
      <button type="button" class="dp-btn dp-btn-danger" data-act="${isPlan ? 'plan-form-discard' : 'add-discard'
    }">Buang</button>
    </div>
  `;
}

function mCat(m: Extract<ModalState, { k: 'cat' }>): string {
  let h = head(m.id ? 'Ubah kategori' : 'Kategori baru');
  if (!m.id) {
    h += `<div class="seg cat-kind-seg" style="margin-top:8px"><span class="cat-kind-ind" aria-hidden="true"></span>${segBtn('cat-mtype', 'out', 'Pengeluaran', m.kind)}${segBtn('cat-mtype', 'in', 'Pemasukan', m.kind)}</div>`;
  }
  h += `<label class="fl" for="m-name">Nama kategori</label><input class="inp" id="m-name" data-bind="modal.name" value="${esc(m.name)}" maxlength="24" placeholder="Contoh: Arisan" autocomplete="off">`;
  h += `<div class="fl">Ikon & warna</div><button type="button" class="cat-icon-trigger" data-act="cat-open-icon-picker">${renderCategoryIcon({
    icon_type: m.icon_type,
    icon_value: m.icon_value,
    icon_bg: m.icon_bg,
    pendingDataUrl: m.pendingIconDataUrl,
    sizePx: 46,
    preserveBg: true,
  })}<span class="t"><b>${m.icon_type === 'image' ? 'Ikon gambar sendiri' : esc(m.icon_value)}</b><span>Ketuk untuk memilih dari ribuan ikon, emoji, atau foto</span></span><span class="link">Pilih ikon</span></button>`;

  if (m.confirm) {
    return `${h}<p style="margin-top:16px;font-weight:600">Hapus kategori ini? Transaksi lama tetap ada sebagai "Tanpa kategori".</p><div class="btns"><button class="btn sec" data-act="cat-back-or-close">Batal</button><button class="btn danger" data-act="cat-del">Ya, hapus</button></div>`;
  }
  return `${h}<div class="btns">${m.id ? '<button class="btn danger" data-act="cat-del">Hapus</button>' : ''}<button class="btn cta" data-act="cat-save">Simpan</button></div>`;
}

function mAcct(snap: ViewSnapshot, m: Extract<ModalState, { k: 'acct' }>): string {
  let h = head(m.id ? 'Ubah rekening' : 'Rekening baru');
  h += `<label class="fl" for="m-name">Nama rekening</label><input class="inp" id="m-name" data-bind="modal.name" value="${esc(m.name)}" maxlength="28" placeholder="Contoh: Tabungan Bank" autocomplete="off">`;
  h += `<label class="fl" for="m-init">Saldo awal</label><div class="money"><span>Rp</span><input id="m-init" type="text" inputmode="numeric" pattern="[0-9.]*" data-bind="modal.init" data-money value="${m.init ? Number(m.init).toLocaleString('id-ID') : ''}" placeholder="0" autocomplete="off"></div>`;
  h += `<div class="fl">Ikon</div>${acctIconGrid(AICONS, m.icon_value)}`;

  const txCount = m.txCount || 0;
  const otherAccts = snap.accts.filter((a) => a.id !== m.id);

  if (m.confirm && m.id && txCount > 0) {
    h += `<div class="status-box err" style="margin-top:14px"><b>Rekening masih dipakai oleh ${txCount} catatan (transaksi, transfer, atau rencana).</b><br>Penghapusan langsung ditolak oleh database agar riwayat tidak rusak.</div>`;
    if (otherAccts.length > 0) {
      const selectedTarget = m.transferToId || otherAccts[0].id;
      h += `<label class="fl" for="m-transfer">Pindahkan ${txCount} catatan ke rekening:</label><div class="field"><select id="m-transfer" data-bind="modal.transferToId">${otherAccts.map((a) => `<option value="${esc(a.id)}"${a.id === selectedTarget ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div>`;
      h += `<div class="btns"><button class="btn sec" data-act="close">Batal</button><button class="btn danger" data-act="acct-reassign-del">Pindahkan & Hapus</button></div>`;
    } else {
      h += `<p class="hint" style="margin-top:8px">Tambahkan rekening lain terlebih dahulu sebelum menghapus rekening satu-satunya yang memiliki transaksi.</p><div class="btns"><button class="btn sec" data-act="close">Tutup</button></div>`;
    }
    return h;
  }

  if (m.confirm) {
    return `${h}<p style="margin-top:16px;font-weight:600">Hapus rekening ini?</p><div class="btns"><button class="btn sec" data-act="close">Batal</button><button class="btn danger" data-act="acct-del">Ya, hapus</button></div>`;
  }
  return `${head(m.id ? 'Ubah rekening' : 'Rekening baru')}${h.slice(head(m.id ? 'Ubah rekening' : 'Rekening baru').length)}<div class="btns">${m.id ? '<button class="btn danger" data-act="acct-del">Hapus</button>' : ''}<button class="btn cta" data-act="acct-save">Simpan</button></div>`;
}

function mBudget(snap: ViewSnapshot, m: Extract<ModalState, { k: 'budget' }>): string {
  let h = `${head('Anggaran bulanan')}<p class="hint">Berlaku setiap bulan. Kosongkan untuk tidak membatasi.</p><label class="fl" for="b-total">Total anggaran</label><div class="money"><span>Rp</span><input id="b-total" type="text" inputmode="numeric" pattern="[0-9.]*" data-bind="modal.total" data-money value="${m.total ? Number(m.total).toLocaleString('id-ID') : ''}" placeholder="0" autocomplete="off"></div><div class="fl">Per kategori</div>`;
  for (const c of snap.cats.filter((x) => x.kind === 'out')) {
    const v = m.by[c.id];
    h += `<div class="brow"><label for="b-${esc(c.id)}" class="t"><span class="brow-cat">${renderCategoryIcon({
      icon_type: c.icon_type,
      icon_value: c.icon_value,
      icon_bg: c.icon_bg,
      sizePx: 28,
    })}<b>${esc(c.name)}</b></span></label><div class="money"><span>Rp</span><input id="b-${esc(c.id)}" type="text" inputmode="numeric" pattern="[0-9.]*" data-bind="modal.by.${esc(c.id)}" data-money value="${v ? Number(v).toLocaleString('id-ID') : ''}" placeholder="0" autocomplete="off"></div></div>`;
  }
  return `${h}<div class="btns"><button class="btn cta" data-act="budget-save">Simpan anggaran</button></div>`;
}

function mPeriod(m: Extract<ModalState, { k: 'period' }>): string {
  const tabs: HistoryFilter[] = ['harian', 'mingguan', 'bulanan', 'tahunan', 'periode'];
  let h = head('Pilih periode');
  h += `<div class="chips pm-chips" role="tablist" aria-label="Mode periode">${tabs
    .map(
      (mode) =>
        `<button type="button" class="chip" data-act="pm-mode" data-v="${mode}" aria-pressed="${m.mode === mode}">${cap(mode)}</button>`
    )
    .join('')}</div>`;

  if (m.mode === 'bulanan') {
    h += `<div class="nav-date"><button type="button" class="icon-btn sm" data-act="pm-year" data-dir="-1" aria-label="Tahun sebelumnya">${I.l}</button><b>${m.viewYear}</b><button type="button" class="icon-btn sm" data-act="pm-year" data-dir="1" aria-label="Tahun berikutnya">${I.r}</button></div>`;
    const selYear = Number(m.selectedDate.slice(0, 4));
    const selMonth = Number(m.selectedDate.slice(5, 7)) - 1;
    h += `<div class="pm-grid-3">${MS.map((label, idx) => {
      const pressed = selYear === m.viewYear && selMonth === idx;
      return `<button type="button" class="pm-opt" data-act="pm-pick-month" data-m="${idx}" aria-pressed="${pressed}">${label}</button>`;
    }).join('')}</div>`;
  } else if (m.mode === 'tahunan') {
    const startYear = Math.floor(m.viewYear / 12) * 12;
    const selYear = Number(m.selectedDate.slice(0, 4));
    h += `<div class="nav-date"><button type="button" class="icon-btn sm" data-act="pm-decade" data-dir="-12" aria-label="Dekade sebelumnya">${I.l}</button><b>${startYear} – ${startYear + 11}</b><button type="button" class="icon-btn sm" data-act="pm-decade" data-dir="12" aria-label="Dekade berikutnya">${I.r}</button></div>`;
    const years: string[] = [];
    for (let y = startYear; y < startYear + 12; y++) {
      years.push(
        `<button type="button" class="pm-opt" data-act="pm-pick-year" data-y="${y}" aria-pressed="${selYear === y}">${y}</button>`
      );
    }
    h += `<div class="pm-grid-3">${years.join('')}</div>`;
  } else if (m.mode === 'harian' || m.mode === 'mingguan') {
    const [cy, cmo] = m.calMonth.split('-').map(Number);
    const first = new Date(cy, cmo - 1, 1);
    const n = new Date(cy, cmo, 0).getDate();
    const lead = (first.getDay() + 6) % 7;
    const pre = m.calMonth;
    const weekRange =
      m.mode === 'mingguan'
        ? rangeOf(
          'mingguan',
          new Date(
            Number(m.selectedDate.slice(0, 4)),
            Number(m.selectedDate.slice(5, 7)) - 1,
            Number(m.selectedDate.slice(8, 10))
          )
        )
        : null;

    h += `<div class="nav-date"><button type="button" class="icon-btn sm" data-act="pm-calnav" data-dir="-1" aria-label="Bulan sebelumnya">${I.l}</button><b>${MONTHS[cmo - 1]} ${cy}</b><button type="button" class="icon-btn sm" data-act="pm-calnav" data-dir="1" aria-label="Bulan berikutnya">${I.r}</button></div>`;
    h += '<div class="cal-grid">';
    for (const x of ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']) {
      h += `<div class="cal-dow">${x}</div>`;
    }
    for (let i = 0; i < lead; i++) h += '<div></div>';
    for (let d = 1; d <= n; d++) {
      const key = `${pre}-${pad(d)}`;
      const isSelected =
        m.mode === 'mingguan' && weekRange
          ? key >= weekRange.s && key <= weekRange.e
          : m.selectedDate === key;
      h += `<button type="button" class="cal-cell pm-day${isSelected ? ' sel' : ''}" data-act="pm-pick-day" data-d="${key}"><span>${d}</span></button>`;
    }
    h += '</div>';
  } else {
    h += `<div class="range"><label class="field"><span class="fl">Dari</span><input type="date" data-bind="modal.from" value="${esc(m.from)}"></label><label class="field"><span class="fl">Sampai</span><input type="date" data-bind="modal.to" value="${esc(m.to)}"></label></div>`;
    h += '<div class="btns"><button type="button" class="btn cta" data-act="pm-apply-range">Terapkan periode</button></div>';
  }

  return h;
}

function mMenu(snap: ViewSnapshot): string {
  const { txCount, transferCount, catCount, acctCount } = snap.counts;
  let h = head('Myney');
  h += `<p class="hint" style="margin-top:2px">Halo, <b>${esc(snap.profileName)}</b> · ${txCount} transaksi${transferCount ? ` · ${transferCount} transfer` : ''} · ${catCount} kategori · ${acctCount} rekening</p>`;
  h += `<div class="card" style="margin-top:10px">
    <button class="menu" data-act="menu-go" data-v="riwayat"><span>Riwayat transaksi<small>Daftar harian, pencarian, dan filter periode</small></span><span class="link">Buka</span></button>
    <button class="menu" data-act="menu-go" data-v="grafik"><span>Grafik<small>Persentase kategori dan tren</small></span><span class="link">Buka</span></button>
    <button class="menu" data-act="menu-go" data-v="laporan"><span>Laporan & Rekening<small>Analisis, anggaran, dan saldo bersih</small></span><span class="link">Buka</span></button>
    <button class="menu" data-act="menu-go" data-v="saya"><span>Pengaturan & Cadangan<small>Tema, ekspor .json, dan pemulihan</small></span><span class="link">Buka</span></button>
  </div>`;
  return h;
}

function mConfirm(m: Extract<ModalState, { k: 'confirm' }>): string {
  return `${head(esc(m.title))}<p class="hint" style="margin-top:8px">${esc(m.text)}</p><div class="btns"><button class="btn sec" data-act="close">Batal</button><button class="btn danger" data-act="${m.ok}">${esc(m.label)}</button></div>`;
}

function mBackup(snap: ViewSnapshot): string {
  const { txCount, transferCount, catCount, acctCount, imgCount } = snap.counts;
  return `${head('Cadangkan data')}<p class="hint">Ekspor seluruh data Myney (${txCount} transaksi${transferCount ? `, ${transferCount} transfer` : ''}, ${catCount} kategori, ${acctCount} rekening${imgCount ? `, dan ${imgCount} gambar` : ''}) menjadi satu file <b>.json</b> offline.</p><div class="btns"><button class="btn cta" data-act="backup-save">Simpan File .json</button><button class="btn sec" data-act="backup-share">Bagikan</button></div>`;
}

function mRestore(m: Extract<ModalState, { k: 'restore' }>): string {
  let status = '';
  if (m.error) {
    status = `<div class="status-box err"><b>File tidak valid:</b> ${esc(m.error)}</div>`;
  } else if (m.parsed) {
    const st = m.parsed.state;
    const imgCount =
      Object.keys(m.parsed.txImagesById).length +
      Object.keys(m.parsed.transferImagesById).length +
      Object.keys(m.parsed.catImagesById).length +
      Object.keys(m.parsed.planImagesById || {}).length;
    const planCount = st.plans?.length || 0;
    status = `<div class="status-box ok"><b>Siap dipulihkan:</b><br>${st.tx.length} transaksi${st.transfers.length ? ` · ${st.transfers.length} transfer` : ''}${planCount ? ` · ${planCount} rencana` : ''} · ${st.cats.length} kategori · ${st.accts.length} rekening${imgCount ? ` · ${imgCount} gambar` : ''}<br><small>Data saat ini akan diganti setelah Anda menekan Pulihkan Sekarang.</small></div>`;
  }

  return `${head('Pulihkan data')}<p class="hint">Pilih file cadangan <b>.json</b> Myney. File akan divalidasi terlebih dahulu sebelum mengganti data saat ini.</p>${status}<div class="btns"><button class="btn sec" data-act="restore-pick">Pilih File .json</button>${m.parsed ? '<button class="btn cta" data-act="restore-apply">Pulihkan Sekarang</button>' : ''}</div>`;
}

export function renderModalHtml(
  snap: ViewSnapshot,
  m: ModalState | null,
  UI?: UiState
): string {
  if (!m) return '';
  let b = '';
  let scrimClass = 'scrim';
  let sheetClass = 'sheet';

  if (m.k === 'tx') b = mTx(snap) + mTxFooter(m);
  else if (m.k === 'transfer') b = mTransfer(snap) + mTransferFooter(m);
  else if (m.k === 'cat') b = mCat(m);
  else if (m.k === 'cat-manage') {
    b = mCatManage(snap, m);
    sheetClass = 'sheet sheet-tall';
  } else if (m.k === 'acct-pick') {
    b = mAcctPick(snap, m);
  } else if (m.k === 'date-pick') {
    b = mDatePick(m);
    scrimClass = 'scrim scrim-center';
    sheetClass = 'dialog dp-dialog';
  } else if (m.k === 'photo-pick') {
    b = UI ? mPhotoPick(UI) : '';
  } else if (m.k === 'discard-confirm') {
    b = mDiscardConfirm(m);
    scrimClass = 'scrim scrim-center';
    sheetClass = 'dialog';
  } else if (m.k === 'icon-picker') {
    b = renderIconPickerSheet(m, snap.recentIcons);
    sheetClass = 'sheet sheet-tall';
  } else if (m.k === 'icon-crop') {
    b = renderIconCropSheet(m);
  } else if (m.k === 'acct') b = mAcct(snap, m);
  else if (m.k === 'budget') b = mBudget(snap, m);
  else if (m.k === 'period') b = mPeriod(m);
  else if (m.k === 'menu') b = mMenu(snap);
  else if (m.k === 'confirm') b = mConfirm(m);
  else if (m.k === 'backup') b = mBackup(snap);
  else if (m.k === 'restore') b = mRestore(m);

  return `<div class="${scrimClass}" data-scrim><div class="${sheetClass}" role="dialog" aria-modal="true">${b}</div></div>`;
}
