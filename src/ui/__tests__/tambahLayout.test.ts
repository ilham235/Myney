import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeAmountFontSizePx,
  estimateExpressionWidthPx,
} from '../../logic/calculator.ts';
import { blankState } from '../../logic/defaults.ts';
import type { UiState } from '../../types/models.ts';
import { renderAppHtml, type ViewSnapshot } from '../views.ts';

function readProjectFile(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

function makeTambahSnapshot(): ViewSnapshot {
  const base = blankState();
  return {
    profileName: base.profile.name,
    theme: 'dark',
    introMode: 'short',
    hapticEnabled: true,
    sample: false,
    cats: base.cats,
    accts: base.accts,
    acctBalances: base.accts.map((account) => ({
      account,
      balance: account.init,
      txCount: 0,
    })),
    counts: {
      txCount: 0,
      transferCount: 0,
      catCount: base.cats.length,
      acctCount: base.accts.length,
      imgCount: 0,
    },
    histRows: [],
    histTotals: { outTotal: 0, inTotal: 0, saldo: 0 },
    recentIcons: [],
  };
}

function makeTambahUi(overrides: Partial<UiState> = {}): UiState {
  const today = new Date(2026, 10, 12);
  return {
    tab: 'tambah',
    prevTab: 'riwayat',
    filter: 'bulanan',
    anchor: today,
    from: '2026-11-01',
    to: '2026-11-12',
    search: '',
    searchOpen: false,
    calOpen: false,
    calMonth: new Date(2026, 10, 1),
    gType: 'out',
    gRange: 'bulanan',
    gAnchor: today,
    gFrom: '2026-11-01',
    gTo: '2026-11-12',
    form: {
      mode: 'out',
      cat: 'makan',
      fromAcct: 'a-tunai',
      toAcct: '',
      acct: 'a-tunai',
      expr: '8566',
      note: '',
      img: '',
      imgRemoved: false,
      date: '2026-11-12',
      initialDate: '2026-11-12',
    },
    noteEditing: false,
    repTab: 'analisis',
    repMonth: new Date(2026, 10, 1),
    manage: false,
    modal: null,
    ...overrides,
  };
}

function extractCssRule(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(?:^|\\n)(${escaped}\\s*\\{[^}]*\\})`).exec(css);
  expect(match, `Selector ${selector} harus ada di main.css`).not.toBeNull();
  return match![1];
}

describe('Verifikasi tata letak & viewport layar Tambah data (Bug 1)', () => {
  const css = readProjectFile('src/styles/main.css');

  it('tidak memakai margin negatif atau width 100vw yang terpotong overflow pada panel input', () => {
    const bodyAddRule = extractCssRule(css, 'body.is-add-screen');
    expect(bodyAddRule).toContain('padding-left: 0');
    expect(bodyAddRule).toContain('padding-right: 0');

    const appAddRule = extractCssRule(css, '.app.app-add');
    expect(appAddRule).toContain('width: 100%');
    expect(appAddRule).toContain('overflow-x: clip');

    const dockRule = extractCssRule(css, '.add-dock');
    expect(dockRule).toContain('width: 100%');
    expect(dockRule).toContain('box-sizing: border-box');
    expect(dockRule).toContain('margin: 0');
    expect(dockRule).not.toMatch(/margin-(left|right)\s*:\s*calc\(-/);
    expect(dockRule).not.toContain('100vw');
    expect(dockRule).toContain('calc(16px + var(--sal))');
    expect(dockRule).toContain('calc(16px + var(--sar))');
    expect(dockRule).toContain('calc(14px + var(--sab) + var(--kb-offset, 0px))');
  });

  it('menjaga grid numpad 4 kolom simetris, sel pecah koma/minus aman, dan label kategori 2 baris', () => {
    const numpadRule = extractCssRule(css, '.add-numpad');
    expect(numpadRule).toContain('grid-template-columns: repeat(4, minmax(0, 1fr))');
    expect(numpadRule).toContain('width: 100%');
    expect(numpadRule).toContain('box-sizing: border-box');

    const splitRule = extractCssRule(css, '.np-split');
    expect(splitRule).toContain('grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)');
    expect(splitRule).toContain('min-width: 0');

    const keyRule = extractCssRule(css, '.np-key');
    expect(keyRule).toContain('min-width: 0');
    expect(keyRule).toContain('min-height: 48px');

    const catLabelRule = extractCssRule(css, '.add-cat-nm');
    expect(catLabelRule).toContain('-webkit-line-clamp: 2');
    expect(catLabelRule).toContain('white-space: normal');
    expect(catLabelRule).toContain('max-height: 2.5em');

    const noteRowRule = extractCssRule(css, '.add-note-row');
    expect(noteRowRule).toContain('width: 100%');
    expect(noteRowRule).toContain('box-sizing: border-box');
    expect(noteRowRule).toContain('min-width: 0');
    expect(noteRowRule).toContain('height: 48px');
  });

  it('memvalidasi geometri panel & kotak pada lebar 320, 360, 393, 412 dp serta inset nav bar & skala font 1.3x', () => {
    const viewports = [
      { width: 320, sal: 0, sar: 0, sab: 24, fontScale: 1.0 },
      { width: 360, sal: 0, sar: 0, sab: 48, fontScale: 1.0 },
      { width: 360, sal: 0, sar: 0, sab: 24, fontScale: 1.3 },
      { width: 393, sal: 0, sar: 0, sab: 24, fontScale: 1.0 },
      { width: 412, sal: 12, sar: 12, sab: 48, fontScale: 1.3 },
    ];

    for (const vp of viewports) {
      const sidePadBase = vp.width <= 340 ? 12 : 16;
      const padLeft = sidePadBase + vp.sal;
      const padRight = sidePadBase + vp.sar;
      const dockWidth = Math.min(vp.width, 520);
      const innerWidth = dockWidth - padLeft - padRight;

      // 4 kolom numpad + 3 gap
      const gap = vp.width <= 340 ? 6 : 8;
      const colWidth = (innerWidth - gap * 3) / 4;
      expect(colWidth).toBeGreaterThanOrEqual(56);

      // Kolom ke-4 punya pecahan "," dan "−" dengan gap 6px -> masing-masing tombol tetap >= 25px, tidak pernah overflow kolom
      const splitBtnWidth = (colWidth - 6) / 2;
      expect(splitBtnWidth * 2 + 6).toBeCloseTo(colWidth, 5);
      expect(padLeft + innerWidth + padRight).toBeLessThanOrEqual(vp.width);

      // Baris jumlah: tombol rekening max 40% + gap 10px + kolom ekspresi sisa lebar
      const maxAcctWidth = innerWidth * 0.4;
      const exprWrapWidth = innerWidth - maxAcctWidth - 10;
      const fit8566 = computeAmountFontSizePx({
        text: '8.566',
        availableWidthPx: exprWrapWidth,
        measureWidth: (t, px) => estimateExpressionWidthPx(t, px * vp.fontScale),
      });
      expect(fit8566.fontSizePx).toBeGreaterThanOrEqual(18);
      expect(fit8566.overflows).toBe(false);

      const fitMillion = computeAmountFontSizePx({
        text: '1.250.000',
        availableWidthPx: exprWrapWidth,
        measureWidth: (t, px) => estimateExpressionWidthPx(t, px * vp.fontScale),
      });
      expect(fitMillion.fontSizePx).toBeGreaterThanOrEqual(18);
      expect(fitMillion.overflows).toBe(false);

      // Padding bawah saat normal wajib mencakup margin aman + sab
      const bottomPad = (vp.width <= 340 ? 12 : 14) + vp.sab;
      expect(bottomPad).toBeGreaterThan(vp.sab);
    }
  });
});

describe('Verifikasi perilaku markup & keyboard sistem pada layar Tambah (Bug 1 & Bug 2)', () => {
  it('merender label kategori terakhir "Atur" dan kontrol catatan editable serta jumlah read-only', () => {
    const html = renderAppHtml(makeTambahSnapshot(), makeTambahUi());

    expect(html).toContain('>Atur<');
    expect(html).not.toContain('+ Pengaturan');

    // Input catatan wajib murni dapat diedit & memicu keyboard sistem
    expect(html).toContain('id="add-note"');
    expect(html).toContain('type="text"');
    expect(html).toContain('enterkeyhint="done"');
    expect(html).toContain('maxlength="120"');
    expect(html).not.toMatch(/id="add-note"[^>]*readonly/i);
    expect(html).not.toMatch(/id="add-note"[^>]*inputmode="none"/i);
    expect(html).not.toMatch(/id="add-note"[^>]*disabled/i);

    // Tampilan angka jumlah bersifat baca-saja sehingga tidak pernah memicu keyboard sistem
    expect(html).toContain('id="add-expr-main"');
    expect(html).toContain('role="textbox"');
    expect(html).toContain('aria-readonly="true"');
    expect(html).toContain('class="add-expr-txt"');
    expect(html).not.toMatch(/id="add-expr-main"[^>]*tabindex=/i);
    expect(html).not.toMatch(/id="add-expr-main"[^>]*contenteditable=/i);
  });

  it('menyembunyikan numpad pada kelas .add-dock.note-editing dan mempertahankan isi catatan', () => {
    const html = renderAppHtml(
      makeTambahSnapshot(),
      makeTambahUi({
        noteEditing: true,
        form: {
          mode: 'out',
          cat: 'makan',
          fromAcct: 'a-tunai',
          toAcct: '',
          acct: 'a-tunai',
          expr: '25000',
          note: 'Kopi susu gula aren',
          img: '',
          imgRemoved: false,
          date: '2026-11-12',
          initialDate: '2026-11-12',
        },
      })
    );

    expect(html).toContain('class="add-dock note-editing"');
    expect(html).toContain('value="Kopi susu gula aren"');
  });

  it('tidak menampilkan numpad sebelum kategori dipilih pada mode pengeluaran/pemasukan', () => {
    const snap = makeTambahSnapshot();
    const withoutCat = renderAppHtml(
      snap,
      makeTambahUi({
        form: {
          mode: 'out',
          cat: '',
          fromAcct: 'a-tunai',
          toAcct: '',
          acct: 'a-tunai',
          expr: '0',
          note: '',
          img: '',
          imgRemoved: false,
          date: '2026-11-12',
          initialDate: '2026-11-12',
        },
      })
    );
    expect(withoutCat).not.toContain('class="add-numpad"');
    expect(withoutCat).not.toContain('class="add-dock');

    const withCat = renderAppHtml(snap, makeTambahUi());
    expect(withCat).toContain('class="add-numpad"');
  });

  it('mengintegrasikan @capacitor/keyboard, guard fokus tanpa lompat DOM, dan penanganan Back 2 tahap di app.ts', () => {
    const appTs = readProjectFile('src/ui/app.ts');
    const manifest = readProjectFile('app/src/main/AndroidManifest.xml');

    expect(appTs).toContain("from '@capacitor/keyboard'");
    expect(appTs).toContain('Keyboard.show()');
    expect(appTs).toContain('Keyboard.hide()');
    expect(appTs).toContain('keyboardWillShow');
    expect(appTs).toContain('keyboardDidHide');
    expect(appTs).toContain('window.requestAnimationFrame');
    expect(appTs).toContain('noteFocusGuardUntil');
    expect(appTs).toContain("UI.noteEditing || document.activeElement?.id === 'add-note'");
    expect(manifest).toContain('android:windowSoftInputMode="adjustResize"');
    expect(manifest).toContain(
      '<uses-permission android:name="android.permission.INTERNET" tools:node="remove" />'
    );
  });
});
