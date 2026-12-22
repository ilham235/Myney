import {
  evaluateExpression,
  formatExpressionDisplay,
  formatNumberId,
} from '../logic/calculator.ts';
import { fullDate, numpadDateLabel, pad } from '../logic/date.ts';
import { esc, numFmt, rp } from '../logic/format.ts';
import { recurUnitLabel } from '../logic/plans.ts';
import type {
  ModalState,
  PlanDetailView,
  PlanFilter,
  PlanFormState,
  PlanSummaryView,
  TransactionViewRow,
  UiState,
} from '../types/models.ts';
import type { ViewSnapshot } from './views.ts';
import { renderCategoryIcon } from './categoryIcon.ts';
import { I } from './icons.ts';

function planBadgeClass(dueStatus: PlanSummaryView['dueStatus']): string {
  if (dueStatus === 'terlambat') return 'plan-badge danger';
  if (dueStatus === 'mendekati') return 'plan-badge warn';
  return 'plan-badge ok';
}

function dueBadgeText(s: PlanSummaryView): string {
  if (s.daysLeft === null || !s.plan.next_due) return '';
  if (s.daysLeft < 0) return `Terlambat ${Math.abs(s.daysLeft)} hari`;
  if (s.daysLeft === 0) return 'Jatuh tempo hari ini';
  return `${s.daysLeft} hari lagi`;
}

function filterPlans(
  list: PlanSummaryView[],
  filter: PlanFilter
): PlanSummaryView[] {
  if (filter === 'selesai') {
    return list.filter((s) => s.plan.status !== 'aktif');
  }
  const active = list.filter((s) => s.plan.status === 'aktif');
  if (filter === 'target') return active.filter((s) => s.plan.type === 'target');
  if (filter === 'perawatan') {
    return active.filter((s) => s.plan.type === 'perawatan');
  }
  return list;
}

function planCardHtml(s: PlanSummaryView): string {
  const p = s.plan;
  const ico = renderCategoryIcon({
    icon_type: p.icon_type,
    icon_value: p.icon_value,
    icon_bg: p.icon_bg,
    sizePx: 42,
  });

  const statusChip =
    p.status === 'selesai'
      ? '<span class="plan-badge ok">Selesai</span>'
      : p.status === 'arsip'
        ? '<span class="plan-badge muted">Arsip</span>'
        : '';

  if (p.type === 'target') {
    const pct = Math.round(s.percent);
    const metaParts: string[] = [s.accountName];
    if (s.itemCount > 0) {
      metaParts.push(`${s.purchasedItemCount}/${s.itemCount} komponen`);
    }
    let hintLine = '';
    if (p.deadline) {
      if (s.isOverdueDeadline) {
        hintLine = `<span class="plan-meta-warn">Tenggat ${esc(fullDate(p.deadline))} · Lewat tenggat</span>`;
      } else if (s.monthlyNeeded !== null && s.monthlyNeeded > 0) {
        hintLine = `<span>Tenggat ${esc(fullDate(p.deadline))} · ~${rp(s.monthlyNeeded)}/bln</span>`;
      } else {
        hintLine = `<span>Tenggat ${esc(fullDate(p.deadline))}</span>`;
      }
    }

    return `<button type="button" class="card plan-card" data-act="plan-open" data-id="${esc(p.id)}">
      <div class="plan-card-top">
        ${ico}
        <div class="plan-card-title">
          <div class="plan-card-row">
            <b>${esc(p.name)}</b>
            ${statusChip || '<span class="plan-badge muted">Tabungan</span>'}
          </div>
          <div class="plan-card-sub">${esc(metaParts.join(' · '))}</div>
        </div>
      </div>
      <div class="plan-card-nums">
        <span><b>${rp(s.terkumpul)}</b> <small class="plan-muted">dari ${rp(s.targetEfektif)}</small></span>
        <span class="plan-pct">${pct}%</span>
      </div>
      <div class="prog" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${s.percent.toFixed(1)}%"></i></div>
      ${hintLine ? `<div class="plan-card-foot">${hintLine}</div>` : ''}
    </button>`;
  }

  // Perawatan
  const sched = `Setiap ${p.recur_every || 1} ${recurUnitLabel(p.recur_unit || 'bulan')}`;
  const dueText = p.next_due ? fullDate(p.next_due) : '-';
  const dueBadge = p.status === 'aktif' ? dueBadgeText(s) : '';

  return `<button type="button" class="card plan-card" data-act="plan-open" data-id="${esc(p.id)}">
    <div class="plan-card-top">
      ${ico}
      <div class="plan-card-title">
        <div class="plan-card-row">
          <b>${esc(p.name)}</b>
          ${statusChip || (dueBadge ? `<span class="${planBadgeClass(s.dueStatus)}">${esc(dueBadge)}</span>` : '')}
        </div>
        <div class="plan-card-sub">${esc(
          [s.categoryName, s.accountName, sched].filter(Boolean).join(' · ')
        )}</div>
      </div>
    </div>
    <div class="plan-card-foot plan-card-foot-maint">
      <span>Perkiraan: <b>${rp(s.targetEfektif)}</b></span>
      <span>Jatuh tempo: <b>${esc(dueText)}</b></span>
    </div>
  </button>`;
}

export function vRencana(snap: ViewSnapshot, UI: UiState): string {
  const filter: PlanFilter = UI.planFilter || 'semua';
  const all = snap.planSummaries || [];
  const filtered = filterPlans(all, filter);

  let h = '';

  if (snap.notifPermissionDenied && !snap.notifBannerDismissed) {
    h += `<div class="plan-notif-banner">
      <span>Izin notifikasi sistem dimatikan. Pengingat jadwal perawatan tetap tampil di daftar Rencana.</span>
      <button type="button" class="icon-btn sm" data-act="notif-banner-dismiss" aria-label="Tutup pemberitahuan">${I.x}</button>
    </div>`;
  }

  const chip = (val: PlanFilter, label: string) =>
    `<button type="button" class="chip" data-act="plan-filter" data-v="${val}" aria-pressed="${filter === val}">${label}</button>`;

  const activeSavings = all.filter((s) => s.plan.status === 'aktif' && s.plan.type === 'target');
  const activeBills = all.filter((s) => s.plan.status === 'aktif' && s.plan.type === 'perawatan');
  const totalSaved = activeSavings.reduce((acc, s) => acc + s.terkumpul, 0);
  const totalTarget = activeSavings.reduce((acc, s) => acc + s.targetEfektif, 0);
  const urgentBills = activeBills.filter((s) => s.dueStatus === 'terlambat' || s.dueStatus === 'mendekati').length;

  if (all.length > 0) {
    h += `<div class="two" style="margin-bottom:12px">
      <div class="card stat">
        <div class="lab">Total Tabungan</div>
        <div class="val in">${rp(totalSaved)}</div>
        <small class="plan-muted">${totalTarget > 0 ? `dari ${rp(totalTarget)}` : `${activeSavings.length} aktif`}</small>
      </div>
      <div class="card stat">
        <div class="lab">Tagihan Aktif</div>
        <div class="val${urgentBills > 0 ? ' out' : ''}">${activeBills.length} jadwal</div>
        <small class="plan-muted">${urgentBills > 0 ? `${urgentBills} perlu dibayar` : 'Semua aman'}</small>
      </div>
    </div>`;
  }

  h += `<div class="plan-head-actions">
    <div class="chips" role="tablist" aria-label="Filter rencana">
      ${chip('semua', 'Semua')}
      ${chip('target', 'Tabungan')}
      ${chip('perawatan', 'Tagihan')}
      ${chip('selesai', 'Selesai')}
    </div>
    <button type="button" class="btn cta plan-new-btn" data-act="plan-new">${I.plus} Tambah</button>
  </div>`;

  if (!filtered.length) {
    const emptyMsg =
      filter === 'selesai'
        ? 'Belum ada rencana yang selesai atau diarsipkan.'
        : 'Belum ada catatan. Buat Tabungan impian atau jadwal Tagihan rutin.';
    h += `<div class="card empty" style="margin-top:12px"><b>Belum ada rencana</b>${emptyMsg}</div>`;
    return h;
  }

  h += `<div class="plan-list">${filtered.map(planCardHtml).join('')}</div>`;
  return h;
}

function linkedTxRowHtml(t: TransactionViewRow): string {
  const name = t.category_name || 'Tanpa kategori';
  const ico = renderCategoryIcon({
    icon_type: t.category_icon_type || 'iconify',
    icon_value: t.category_icon_value || 'mdi:tag-outline',
    icon_bg: t.category_icon_bg || 'var(--accent)',
    sizePx: 36,
  });
  const sub = [fullDate(t.date), t.account_name, t.note].filter(Boolean).join(' · ');
  const amt = t.kind === 'out' ? `-${numFmt(t.amount)}` : numFmt(t.amount);
  return `<button type="button" class="tx-row-flat" data-act="tx" data-id="${esc(t.id)}">${ico}<span class="t"><b>${esc(name)}</b><span>${esc(sub)}</span></span><span class="amt ${t.kind}">${amt}</span></button>`;
}

export function vPlanDetail(detail: PlanDetailView | null | undefined): string {
  if (!detail) {
    return `<div class="top"><div class="top-row"><button type="button" class="icon-btn" data-act="plan-back" aria-label="Kembali">${I.l}</button><h1 class="title" style="font-size:18px;flex:1">Detail Rencana</h1></div></div><div class="card empty"><b>Rencana tidak ditemukan</b><button type="button" class="btn sec" style="margin-top:10px" data-act="plan-back">Kembali</button></div>`;
  }

  const s = detail.summary;
  const p = s.plan;
  const ico = renderCategoryIcon({
    icon_type: p.icon_type,
    icon_value: p.icon_value,
    icon_bg: p.icon_bg,
    sizePx: 50,
  });

  let h = `<div class="plan-detail-top">
    <button type="button" class="icon-btn" data-act="plan-back" aria-label="Kembali">${I.l}</button>
    <h1 class="plan-detail-h">Detail Rencana</h1>
    <button type="button" class="icon-btn sm" data-act="plan-edit" data-id="${esc(p.id)}" aria-label="Ubah rencana">${I.edit}</button>
    <button type="button" class="icon-btn sm" data-act="plan-ask-del" data-id="${esc(p.id)}" aria-label="Hapus rencana">${I.trash}</button>
  </div>`;

  const statusBadge =
    p.status === 'aktif'
      ? '<span class="plan-badge ok">Aktif</span>'
      : p.status === 'selesai'
        ? '<span class="plan-badge muted">Selesai</span>'
        : '<span class="plan-badge muted">Arsip</span>';

  h += `<div class="card plan-hero">
    <div class="plan-hero-head">
      ${ico}
      <div class="plan-hero-title">
        <b>${esc(p.name)}</b>
        <div class="plan-hero-badges">
          <span class="plan-badge muted">${p.type === 'target' ? 'Target' : 'Perawatan'}</span>
          ${statusBadge}
        </div>
      </div>
    </div>
    ${p.note ? `<p class="plan-note">${esc(p.note)}</p>` : ''}`;

  if (p.type === 'target') {
    const pct = Math.round(s.percent);
    h += `<div class="plan-metrics-3">
      <div><small class="lab">Terkumpul</small><b class="in">${rp(s.terkumpul)}</b></div>
      <div><small class="lab">Target</small><b>${rp(s.targetEfektif)}</b></div>
      <div><small class="lab">Sisa</small><b>${rp(s.sisa)}</b></div>
    </div>
    <div class="prog" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${s.percent.toFixed(1)}%"></i></div>
    <div class="plan-hero-meta">
      <span>${pct}% tercapai</span>
      ${
        p.deadline
          ? s.isOverdueDeadline
            ? `<span class="plan-meta-warn">Tenggat ${esc(fullDate(p.deadline))} (lewat)</span>`
            : `<span>Tenggat ${esc(fullDate(p.deadline))}${
                s.monthlyNeeded && s.monthlyNeeded > 0
                  ? ` · ~${rp(s.monthlyNeeded)}/bln`
                  : ''
              }</span>`
          : '<span>Tanpa tenggat</span>'
      }
    </div>
    <div class="plan-acct-strip">
      <span>Rekening: <b>${esc(s.accountName)}</b></span>
      <span>Tersedia: <b>${rp(detail.accountAvailable)}</b></span>
    </div>`;

    if (p.status === 'aktif') {
      h += `<div class="plan-action-grid">
        <button type="button" class="btn" data-act="plan-deposit-open" data-kind="setor">${I.plus} Sisihkan</button>
        <button type="button" class="btn sec"${s.terkumpul <= 0 ? ' disabled' : ''} data-act="plan-deposit-open" data-kind="tarik">Tarik</button>
        <button type="button" class="btn cta plan-buy-btn" data-act="plan-buy">${I.check} Beli</button>
      </div>`;
    } else {
      h += `<div class="btns"><button type="button" class="btn sec" data-act="plan-toggle-status" data-status="aktif">Aktifkan kembali</button></div>`;
    }
  } else {
    const sched = `Setiap ${p.recur_every || 1} ${recurUnitLabel(p.recur_unit || 'bulan')}`;
    const remindTxt =
      p.remind_days_before < 0
        ? 'Mati'
        : p.remind_days_before === 0
          ? 'Saat hari H'
          : `${p.remind_days_before} hari sebelum jatuh tempo`;
    const dueTxt = dueBadgeText(s);

    h += `<dl class="kv" style="margin:12px 0 8px">
      <dt>Perkiraan biaya</dt><dd><b>${rp(s.targetEfektif)}</b></dd>
      <dt>Jadwal</dt><dd>${esc(sched)}</dd>
      <dt>Jatuh tempo</dt><dd>${p.next_due ? esc(fullDate(p.next_due)) : '-'}${dueTxt ? ` <span class="${planBadgeClass(s.dueStatus)}">${esc(dueTxt)}</span>` : ''}</dd>
      <dt>Pengingat</dt><dd>${esc(remindTxt)}</dd>
      <dt>Rekening sumber</dt><dd>${esc(s.accountName)} (Tersedia ${rp(detail.accountAvailable)})</dd>
      <dt>Kategori default</dt><dd>${s.categoryName ? esc(s.categoryName) : '-'}</dd>
    </dl>`;

    if (p.status === 'aktif') {
      h += `<div class="btns">
        <button type="button" class="btn cta" data-act="plan-complete-maint">${I.check} Tandai selesai</button>
        <button type="button" class="btn sec" data-act="plan-toggle-status" data-status="arsip">Arsipkan</button>
      </div>`;
    } else {
      h += `<div class="btns"><button type="button" class="btn sec" data-act="plan-toggle-status" data-status="aktif">Aktifkan kembali</button></div>`;
    }
  }
  h += '</div>';

  // Daftar komponen (khusus Target)
  if (p.type === 'target') {
    h += `<div class="top-row" style="margin-top:18px"><h2 class="sec-t" style="margin:0">Daftar komponen (${s.purchasedItemCount}/${s.itemCount})</h2><button type="button" class="btn sec sm" data-act="plan-edit" data-id="${esc(p.id)}">Atur</button></div>`;
    if (!detail.items.length) {
      h += `<div class="card pad" style="margin-top:8px"><p class="hint" style="margin:0">Belum ada komponen. Ketuk <b>Atur</b> untuk memecah target menjadi komponen terpisah.</p></div>`;
    } else {
      h += `<div class="card plan-items-card" style="margin-top:8px">${detail.items
        .map((it) => {
          const qtyTxt = it.qty > 1 ? ` · ${it.qty}x` : '';
          if (it.purchased && it.transaction_id) {
            return `<button type="button" class="plan-item-row is-done" data-act="tx" data-id="${esc(it.transaction_id)}">
              <span class="plan-chk on" aria-hidden="true">${I.check}</span>
              <span class="t"><b>${esc(it.name)}</b><span>Aktual ${rp(it.actual_amount ?? it.effective_total)}${it.transaction_date ? ` · ${esc(fullDate(it.transaction_date))}` : ''}</span></span>
              <span class="link">Lihat</span>
            </button>`;
          }
          return `<button type="button" class="plan-item-row" data-act="plan-buy-item" data-id="${esc(it.id)}">
            <span class="plan-chk" aria-hidden="true"></span>
            <span class="t"><b>${esc(it.name)}</b><span>Perkiraan ${rp(it.effective_total)}${qtyTxt}</span></span>
            <span class="link">Catat beli</span>
          </button>`;
        })
        .join('')}</div>`;
    }

    // Riwayat alokasi virtual
    h += `<h2 class="sec-t">Riwayat alokasi dana</h2>`;
    if (!detail.deposits.length) {
      h += `<div class="card pad"><p class="hint" style="margin:0">Belum ada dana disisihkan. Alokasi ini tidak mengubah saldo rekening.</p></div>`;
    } else {
      h += `<div class="card">${detail.deposits
        .map((d) => {
          const isSetor = d.kind === 'setor';
          return `<div class="plan-dep-row">
            <div class="t">
              <b>${isSetor ? 'Sisihkan dana' : 'Tarik kembali'}</b>
              <span>${esc(fullDate(d.date))}${d.note ? ` · ${esc(d.note)}` : ''}</span>
            </div>
            <span class="amt ${isSetor ? 'in' : 'out'}">${isSetor ? '+' : '-'}${rp(d.amount)}</span>
            <button type="button" class="icon-btn sm" data-act="plan-deposit-del" data-id="${esc(d.id)}" aria-label="Hapus catatan alokasi">${I.trash}</button>
          </div>`;
        })
        .join('')}</div>`;
    }
  }

  // Transaksi nyata terkait
  h += `<h2 class="sec-t">Transaksi terkait</h2>`;
  if (!detail.linkedTransactions.length) {
    h += `<div class="card pad"><p class="hint" style="margin:0">Belum ada transaksi nyata yang terhubung ke rencana ini.</p></div>`;
  } else {
    h += `<div class="card plan-linked-tx">${detail.linkedTransactions.map(linkedTxRowHtml).join('')}</div>`;
  }

  return h;
}

export function vPlanForm(snap: ViewSnapshot, draft: PlanFormState): string {
  const isEdit = Boolean(draft.id);
  const asetAccts = snap.acctBalances.filter((b) => b.account.group === 'aset');
  const selAcct = asetAccts.find((b) => b.account.id === draft.account_id);
  const outCats = snap.cats.filter((c) => c.kind === 'out' && !c.hidden);

  const itemsSum = draft.items.reduce(
    (acc, it) => acc + Math.max(0, Math.round(it.est_price || 0)) * Math.max(1, Math.round(it.qty || 1)),
    0
  );
  const useAutoTarget = draft.type === 'target' && draft.items.length > 0 && draft.auto_target;
  const shownTarget = useAutoTarget ? itemsSum : draft.target_amount;

  let h = `<div class="pf-top">
    <button type="button" class="add-cancel" data-act="plan-form-cancel">Batalkan</button>
    <div class="pf-title">${isEdit ? 'Ubah Rencana' : 'Tambah Rencana'}</div>
    <button type="button" class="pf-save-top" data-act="plan-form-save">Simpan</button>
  </div>`;

  // Tab jenis rencana
  if (!isEdit) {
    h += `<div class="add-seg pf-type-seg" role="tablist" aria-label="Jenis rencana" style="margin-bottom:14px">
      <span class="pf-type-ind" aria-hidden="true"></span>
      <button type="button" class="add-seg-btn" data-act="pf-type" data-v="target" aria-pressed="${draft.type === 'target'}">Tabungan</button>
      <button type="button" class="add-seg-btn" data-act="pf-type" data-v="perawatan" aria-pressed="${draft.type === 'perawatan'}">Tagihan Rutin</button>
    </div>`;
  } else {
    h += `<div class="pf-type-pill">${draft.type === 'target' ? 'Tabungan' : 'Tagihan Rutin'}</div>`;
  }

  // Ikon & Nama
  h += `<div class="pf-block">
    <button type="button" class="cat-icon-trigger" data-act="pf-open-icon">
      ${renderCategoryIcon({
        icon_type: draft.icon_type,
        icon_value: draft.icon_value,
        icon_bg: draft.icon_bg,
        pendingDataUrl: draft.pendingIconDataUrl,
        sizePx: 46,
        preserveBg: true,
      })}
      <span class="t"><b>Ikon & warna</b><span>Ketuk untuk memilih ikon atau foto sendiri</span></span>
      <span class="link">Pilih</span>
    </button>
    <label class="fl" for="pf-name">${draft.type === 'target' ? 'Nama tabungan' : 'Nama tagihan'}</label>
    <input class="inp" id="pf-name" data-pf-field="name" value="${esc(draft.name)}" maxlength="48" placeholder="${draft.type === 'target' ? 'Contoh: Dana Darurat, Beli Laptop' : 'Contoh: WiFi, Listrik, Kos, Servis Motor'}" autocomplete="off">
  </div>`;

  // Rekening sumber dana & Kategori
  h += `<div class="pf-block">
    <div class="fl">Rekening sumber dana</div>
    <button type="button" class="pf-picker-btn" data-act="pf-pick-acct">
      ${
        selAcct
          ? `<span class="ico">${esc(selAcct.account.icon_value)}</span><span class="t"><b>${esc(selAcct.account.name)}</b><span>Tersedia: ${rp(selAcct.available ?? selAcct.balance)}</span></span>`
          : `<span class="t"><b>Pilih rekening</b><span>Sumber dana untuk tabungan atau tagihan</span></span>`
      }
      <span class="link">Ubah</span>
    </button>
    <label class="fl" for="pf-cat">Kategori pengeluaran default</label>
    <div class="field">
      <select id="pf-cat" data-pf-field="category_id">
        <option value=""${!draft.category_id ? ' selected' : ''}>Tanpa kategori default</option>
        ${outCats
          .map(
            (c) =>
              `<option value="${esc(c.id)}"${draft.category_id === c.id ? ' selected' : ''}>${esc(c.name)}</option>`
          )
          .join('')}
      </select>
    </div>
  </div>`;

  if (draft.type === 'target') {
    h += `<div class="pf-block">
      <div class="fl">${useAutoTarget ? 'Total target (otomatis dari komponen)' : 'Target dana (Rp)'}</div>`;

    if (draft.items.length > 0) {
      h += `<button type="button" class="menu pf-switch-row" data-act="pf-toggle-auto" role="switch" aria-checked="${draft.auto_target}">
        <span>Hitung target otomatis dari komponen<small>Total dari ${draft.items.length} komponen</small></span>
        <span class="switch-pill${draft.auto_target ? ' on' : ''}" aria-hidden="true"><i></i></span>
      </button>`;
    }

    if (useAutoTarget) {
      h += `<div class="pf-amt-box is-readonly"><span>Rp</span><b>${formatNumberId(shownTarget)}</b></div>`;
    } else {
      h += `<button type="button" class="pf-amt-box" data-act="plan-amt-pad" data-kind="plan-target"><span>Rp</span><b>${formatNumberId(shownTarget)}</b><small>Ketuk angka</small></button>`;
    }

    h += `<div class="fl">Tenggat (opsional)</div>
      <div class="pf-date-row">
        <button type="button" class="pf-picker-btn" data-act="pf-pick-deadline" style="flex:1">
          <span class="t"><b>${draft.deadline ? esc(fullDate(draft.deadline)) : 'Tanpa tenggat'}</b><span>${draft.deadline ? 'Ketuk untuk ubah tanggal' : 'Opsional untuk hitung saran sisihan/bln'}</span></span>
          <span class="link">${draft.deadline ? 'Ubah' : 'Pilih'}</span>
        </button>
        ${draft.deadline ? `<button type="button" class="icon-btn" data-act="pf-clear-deadline" aria-label="Hapus tenggat">${I.x}</button>` : ''}
      </div>
    </div>`;

    // Editor komponen
    h += `<div class="pf-block">
      <div class="top-row">
        <div>
          <div class="fl" style="margin:0">Daftar komponen (opsional)</div>
          <p class="hint" style="margin:2px 0 0">Pecah target menjadi beberapa barang/tahap.</p>
        </div>
        <button type="button" class="btn sec sm" data-act="pf-item-add">${I.plus} Komponen</button>
      </div>`;

    if (draft.items.length > 0) {
      h += `<div class="pf-items-list">${draft.items
        .map((it, idx) => {
          const locked = Boolean(it.transaction_id);
          return `<div class="pf-item-card">
            <div class="pf-item-top">
              <input class="inp" data-pf-item-name="${idx}" value="${esc(it.name)}" maxlength="40" placeholder="Nama komponen" autocomplete="off">
              ${
                locked
                  ? '<span class="plan-badge ok">Dibeli</span>'
                  : `<button type="button" class="icon-btn sm" data-act="pf-item-del" data-idx="${idx}" aria-label="Hapus komponen">${I.trash}</button>`
              }
            </div>
            <div class="pf-item-bottom">
              <div class="pf-qty-wrap">
                <button type="button" class="icon-btn sm" data-act="pf-item-qty" data-idx="${idx}" data-dir="-1" aria-label="Kurangi jumlah">−</button>
                <span>${it.qty}×</span>
                <button type="button" class="icon-btn sm" data-act="pf-item-qty" data-idx="${idx}" data-dir="1" aria-label="Tambah jumlah">+</button>
              </div>
              <button type="button" class="pf-item-price" data-act="plan-amt-pad" data-kind="plan-item" data-idx="${idx}">
                <span>Harga: <b>${rp(it.est_price)}</b></span>
              </button>
            </div>
          </div>`;
        })
        .join('')}</div>`;
    }
    h += '</div>';
  } else {
    // Perawatan fields
    h += `<div class="pf-block">
      <div class="fl">Perkiraan biaya (Rp)</div>
      <button type="button" class="pf-amt-box" data-act="plan-amt-pad" data-kind="plan-target"><span>Rp</span><b>${formatNumberId(draft.target_amount)}</b><small>Ketuk angka</small></button>

      <div class="fl">Jadwal berulang</div>
      <div class="pf-recur-row">
        <span class="pf-recur-lbl">Setiap</span>
        <div class="pf-qty-wrap">
          <button type="button" class="icon-btn sm" data-act="pf-recur-step" data-dir="-1" aria-label="Kurangi interval">−</button>
          <b>${draft.recur_every}</b>
          <button type="button" class="icon-btn sm" data-act="pf-recur-step" data-dir="1" aria-label="Tambah interval">+</button>
        </div>
      </div>
      <div class="chips pf-chips">
        ${(['hari', 'minggu', 'bulan', 'tahun'] as const)
          .map(
            (u) =>
              `<button type="button" class="chip" data-act="pf-recur-unit" data-v="${u}" aria-pressed="${draft.recur_unit === u}">${u.charAt(0).toUpperCase() + u.slice(1)}</button>`
          )
          .join('')}
      </div>

      <div class="fl">Jatuh tempo berikutnya</div>
      <button type="button" class="pf-picker-btn" data-act="pf-pick-due">
        <span class="t"><b>${esc(fullDate(draft.next_due))}</b><span>Ketuk untuk pilih tanggal</span></span>
        <span class="link">Pilih</span>
      </button>

      <div class="fl">Pengingat notifikasi</div>
      <div class="chips">
        ${[
          { v: -1, l: 'Mati' },
          { v: 0, l: 'Hari H' },
          { v: 1, l: 'H-1' },
          { v: 3, l: 'H-3' },
          { v: 7, l: 'H-7' },
        ]
          .map(
            (opt) =>
              `<button type="button" class="chip" data-act="pf-remind" data-v="${opt.v}" aria-pressed="${draft.remind_days_before === opt.v}">${opt.l}</button>`
          )
          .join('')}
      </div>
    </div>`;
  }

  h += `<div class="pf-block">
    <label class="fl" for="pf-note">Catatan (opsional)</label>
    <input class="inp" id="pf-note" data-pf-field="note" value="${esc(draft.note)}" maxlength="120" placeholder="Tambahkan catatan singkat..." autocomplete="off">
  </div>
  <div class="btns" style="margin-top:14px">
    <button type="button" class="btn cta" data-act="plan-form-save">Simpan rencana</button>
  </div>`;

  return h;
}

export function mPlanDeposit(m: Extract<ModalState, { k: 'plan-deposit' }>): string {
  const isSetor = m.kind === 'setor';
  let h = `<div class="sh-head"><div class="sh-t">${isSetor ? 'Sisihkan dana' : 'Tarik kembali'}</div><button type="button" class="icon-btn" data-act="close" aria-label="Tutup">${I.x}</button></div>`;
  h += `<p class="hint" style="margin-top:2px">Rencana: <b>${esc(m.planName)}</b> · Alokasi virtual tidak mengubah saldo rekening.</p>`;
  h += `<div class="plan-dep-stats">
    <span>Terkumpul: <b>${rp(m.terkumpul)}</b></span>
    ${m.targetEfektif > 0 ? `<span>Target: <b>${rp(m.targetEfektif)}</b></span>` : ''}
    <span>Tersedia rek.: <b>${rp(m.accountAvailable)}</b></span>
  </div>`;

  h += `<div class="fl">Jumlah (Rp)</div>
    <button type="button" class="pf-amt-box" data-act="plan-amt-pad" data-kind="plan-deposit"><span>Rp</span><b>${formatNumberId(m.amount)}</b><small>Ketuk angka</small></button>`;

  h += `<div class="fl">Tanggal</div>
    <button type="button" class="pf-picker-btn" data-act="pd-pick-date">
      <span class="t"><b>${esc(fullDate(m.date))}</b><span>${esc(numpadDateLabel(m.date))}</span></span>
      <span class="link">Ubah</span>
    </button>`;

  h += `<label class="fl" for="pd-note">Catatan (opsional)</label>
    <input class="inp" id="pd-note" data-bind="modal.note" value="${esc(m.note)}" maxlength="100" placeholder="Contoh: Sisihan gajian" autocomplete="off">`;

  if (m.error) {
    h += `<div class="status-box err">${esc(m.error)}</div>`;
  }

  if (m.confirmOverAlloc) {
    h += `<div class="status-box warn" style="margin-top:12px"><b>Perhatian:</b> ${esc(m.overAllocMessage || '')}</div>
      <div class="btns">
        <button type="button" class="btn sec" data-act="pd-cancel-warn">Ubah jumlah</button>
        <button type="button" class="btn cta" data-act="pd-save-force">Tetap sisihkan</button>
      </div>`;
    return h;
  }

  h += `<div class="btns"><button type="button" class="btn sec" data-act="close">Batal</button><button type="button" class="btn cta" data-act="pd-save">${isSetor ? 'Sisihkan' : 'Tarik'}</button></div>`;
  return h;
}

export function mPlanAmountPad(m: Extract<ModalState, { k: 'plan-amount-pad' }>): string {
  const ev = evaluateExpression(m.expr);
  const formatted = formatExpressionDisplay(m.expr);
  const needsEval = ev.hasOperator;
  const confirmEnabled = needsEval ? true : ev.roundedValue >= 0;

  return `<div class="sh-head"><div class="sh-t">${esc(m.title)}</div><button type="button" class="icon-btn" data-act="pap-cancel" aria-label="Batalkan">${I.x}</button></div>
    <div class="pap-display">
      <div class="pap-rp">Rp</div>
      <div class="pap-vals">
        <div id="pap-expr-main" class="pap-expr">${esc(formatted)}</div>
        <div id="pap-expr-sub" class="pap-sub${ev.roundedValue <= 0 ? ' warn' : ''}">${
          ev.hasOperator
            ? `= ${ev.roundedValue <= 0 ? '0' : formatNumberId(ev.roundedValue)}`
            : ''
        }</div>
      </div>
    </div>
    <div class="add-numpad pap-pad" role="group" aria-label="Papan ketik angka rencana">
      <button type="button" class="np-key" data-act="pap-digit" data-v="7">7</button>
      <button type="button" class="np-key" data-act="pap-digit" data-v="8">8</button>
      <button type="button" class="np-key" data-act="pap-digit" data-v="9">9</button>
      <button type="button" class="np-key np-fn" id="pap-clear" data-act="pap-clear">C</button>

      <button type="button" class="np-key" data-act="pap-digit" data-v="4">4</button>
      <button type="button" class="np-key" data-act="pap-digit" data-v="5">5</button>
      <button type="button" class="np-key" data-act="pap-digit" data-v="6">6</button>
      <button type="button" class="np-key np-fn" data-act="pap-op" data-v="+" aria-label="Tambah">+</button>

      <button type="button" class="np-key" data-act="pap-digit" data-v="1">1</button>
      <button type="button" class="np-key" data-act="pap-digit" data-v="2">2</button>
      <button type="button" class="np-key" data-act="pap-digit" data-v="3">3</button>
      <div class="np-split">
        <button type="button" class="np-key np-fn" data-act="pap-comma" aria-label="Koma desimal">,</button>
        <button type="button" class="np-key np-fn" data-act="pap-op" data-v="-" aria-label="Kurang">−</button>
      </div>

      <button type="button" class="np-key" data-act="pap-digit" data-v="0">0</button>
      <button type="button" class="np-key" data-act="pap-000">000</button>
      <button type="button" class="np-key np-fn" id="pap-back" data-act="pap-back" aria-label="Hapus">${I.backspace}</button>
      <button type="button" class="np-key np-ok${confirmEnabled ? '' : ' is-disabled'}" id="pap-confirm" data-act="pap-confirm" aria-label="${needsEval ? 'Hitung hasil' : 'Terapkan'}">${
        needsEval ? '<span class="np-eq">=</span>' : `<span class="np-chk">${I.check}</span>`
      }</button>
    </div>`;
}

export function mPlanDeleteConfirm(
  m: Extract<ModalState, { k: 'plan-del-confirm' }>
): string {
  return `<div class="sh-head"><div class="sh-t">Hapus rencana?</div><button type="button" class="icon-btn" data-act="close" aria-label="Tutup">${I.x}</button></div>
    <p class="hint" style="margin-top:8px">Menghapus <b>${esc(m.planName)}</b> akan menghapus daftar komponen dan riwayat alokasi virtual. Transaksi nyata yang sudah tercatat di Riwayat tetap aman.</p>
    <div class="btns"><button type="button" class="btn sec" data-act="close">Batal</button><button type="button" class="btn danger" data-act="plan-del-confirm">Ya, hapus</button></div>`;
}

export function mNotifRationale(): string {
  return `<div class="sh-head"><div class="sh-t">Aktifkan pengingat perawatan?</div><button type="button" class="icon-btn" data-act="notif-rationale-skip" aria-label="Tutup">${I.x}</button></div>
    <p class="hint" style="margin-top:8px">Myney bisa mengirim pengingat offline di perangkat sebelum jadwal perawatan atau tagihan jatuh tempo. Tidak ada koneksi internet atau server yang dipakai.</p>
    <div class="btns"><button type="button" class="btn sec" data-act="notif-rationale-skip">Nanti</button><button type="button" class="btn cta" data-act="notif-rationale-allow">Aktifkan pengingat</button></div>`;
}

export function mReminderTime(m: Extract<ModalState, { k: 'reminder-time' }>): string {
  return `<div class="sh-head"><div class="sh-t">Jam pengingat harian</div><button type="button" class="icon-btn" data-act="close" aria-label="Tutup">${I.x}</button></div>
    <p class="hint" style="margin-top:4px">Pengingat jadwal Perawatan akan muncul sekitar jam berikut.</p>
    <div class="rt-picker">
      <div class="rt-col">
        <button type="button" class="icon-btn" data-act="rt-hour" data-dir="1" aria-label="Tambah jam">+</button>
        <b>${pad(m.hour)}</b>
        <button type="button" class="icon-btn" data-act="rt-hour" data-dir="-1" aria-label="Kurangi jam">−</button>
      </div>
      <span class="rt-sep">:</span>
      <div class="rt-col">
        <button type="button" class="icon-btn" data-act="rt-min" data-dir="15" aria-label="Tambah menit">+</button>
        <b>${pad(m.minute)}</b>
        <button type="button" class="icon-btn" data-act="rt-min" data-dir="-15" aria-label="Kurangi menit">−</button>
      </div>
    </div>
    <div class="btns"><button type="button" class="btn sec" data-act="close">Batalkan</button><button type="button" class="btn cta" data-act="rt-save">Simpan</button></div>`;
}
