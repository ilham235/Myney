import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = process.cwd();
const PORT = 4179;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const AUDIT_DIR = resolve(ROOT, '.audit');

const args = process.argv.slice(2);
const phaseArg = args.find((a) => a.startsWith('--phase='));
const PHASE = phaseArg ? phaseArg.split('=')[1] : 'before';
const DO_COMPARE = args.includes('--compare');
const DO_PERF = args.includes('--perf');

const WIDTHS = [360, 393, 412];
const THEMES = ['light', 'dark'];

function startViteServer() {
  return new Promise((resolveStart, rejectStart) => {
    const proc = spawn('npx', ['vite', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let resolved = false;
    const onOut = (chunk) => {
      const txt = chunk.toString();
      if (!resolved && (txt.includes(`:${PORT}`) || txt.includes('Local:'))) {
        resolved = true;
        resolveStart(proc);
      }
    };
    proc.stdout.on('data', onOut);
    proc.stderr.on('data', onOut);
    proc.on('error', (err) => {
      if (!resolved) rejectStart(err);
    });
    setTimeout(() => {
      if (!resolved) {
        resolved = true;
        resolveStart(proc);
      }
    }, 3500);
  });
}

async function seedPlansViaUi(page) {
  // Pastikan kita berada di Laporan -> Rencana
  await page.click('[data-act="tab"][data-v="laporan"]');
  await page.waitForSelector('[data-act="rep-tab"][data-v="rencana"]');
  await page.click('[data-act="rep-tab"][data-v="rencana"]');
  await page.waitForSelector('[data-act="plan-new"]');

  const existingCards = await page.locator('.plan-card').count();
  if (existingCards >= 2) return;

  // Tambah 1 rencana Target
  await page.click('[data-act="plan-new"]');
  await page.waitForSelector('#pf-name');
  await page.fill('#pf-name', 'Rakit PC');
  // Buka numpad target
  await page.click('[data-act="plan-amt-pad"][data-kind="plan-target"]');
  await page.waitForSelector('#pap-confirm');
  await page.click('[data-act="pap-digit"][data-v="5"]');
  await page.click('[data-act="pap-000"]');
  await page.click('[data-act="pap-000"]');
  await page.click('#pap-confirm');
  await page.click('[data-act="plan-form-save"]');
  await page.waitForSelector('[data-act="plan-deposit-open"][data-kind="setor"]');

  // Sisihkan 500.000 dari halaman detail
  await page.click('[data-act="plan-deposit-open"][data-kind="setor"]');
  await page.waitForSelector('[data-act="plan-amt-pad"][data-kind="plan-deposit"]');
  await page.click('[data-act="plan-amt-pad"][data-kind="plan-deposit"]');
  await page.waitForSelector('#pap-confirm');
  await page.click('[data-act="pap-digit"][data-v="5"]');
  await page.click('[data-act="pap-digit"][data-v="0"]');
  await page.click('[data-act="pap-digit"][data-v="0"]');
  await page.click('[data-act="pap-000"]');
  await page.click('#pap-confirm');
  await page.click('[data-act="pd-save"]');
  const forceBtn = page.locator('[data-act="pd-save-force"]');
  await Promise.race([
    page.waitForSelector('.plan-dep-row'),
    forceBtn.waitFor({ state: 'visible' }).then(() => forceBtn.click()),
  ]);
  await page.waitForSelector('.plan-dep-row');
  await page.click('[data-act="plan-back"]');
  await page.waitForSelector('[data-act="plan-new"]');

  // Tambah 1 rencana Perawatan
  await page.click('[data-act="plan-new"]');
  await page.waitForSelector('[data-act="pf-type"][data-v="perawatan"]');
  await page.click('[data-act="pf-type"][data-v="perawatan"]');
  await page.fill('#pf-name', 'Servis Motor');
  await page.click('[data-act="plan-amt-pad"][data-kind="plan-target"]');
  await page.waitForSelector('#pap-confirm');
  await page.click('[data-act="pap-digit"][data-v="2"]');
  await page.click('[data-act="pap-digit"][data-v="5"]');
  await page.click('[data-act="pap-digit"][data-v="0"]');
  await page.click('[data-act="pap-000"]');
  await page.click('#pap-confirm');
  // Matikan reminder pada test seed agar tidak memunculkan dialog rationale di alur seed
  await page.click('[data-act="pf-remind"][data-v="-1"]');
  await page.click('[data-act="plan-form-save"]');
  await page.waitForSelector('[data-act="plan-back"]');
  await page.click('[data-act="plan-back"]');
  await page.waitForSelector('.plan-card');
}

async function setAppTheme(page, theme) {
  await page.click('[data-act="tab"][data-v="saya"]');
  await page.waitForSelector(`[data-act="theme"][data-v="${theme}"]`);
  await page.click(`[data-act="theme"][data-v="${theme}"]`);
  await page.waitForFunction(
    (t) => document.documentElement.getAttribute('data-theme') === t,
    theme
  );
  await page.waitForTimeout(80);
}

const SCREEN_SELECTORS = [
  '.app',
  '.top',
  '.top-hist-bar',
  '.period-box',
  '.hist-metrics',
  '.hist-shift-strip',
  '.day-h-flat',
  '.tx-row-flat',
  '.card',
  '.card.cal',
  '.cal-cell',
  '.card.hero',
  '.card.sum',
  '.stats',
  '.card.stat',
  '.donut',
  '.leg',
  '.acct',
  '.profile',
  '.avatar',
  '.menu',
  '.seg',
  '.seg button',
  '.chips',
  '.chip',
  '.btn',
  '.icon-btn',
  '.bar',
  '.bar-in',
  '.nb',
  '.add',
  '.add-top',
  '.add-tabs',
  '.add-tab',
  '.add-mid',
  '.add-cat-grid',
  '.add-cat-cell',
  '.add-dock',
  '.add-amt-row',
  '.add-acct-btn',
  '#add-expr-main',
  '.add-note-row',
  '.add-numpad',
  '.np-key',
  '.np-split',
  '.np-date',
  '.np-confirm',
  '.sheet',
  '.dialog',
  '.dp-head',
  '.dp-grid',
  '.dp-cell',
  '.plan-head-actions',
  '.plan-card',
  '.plan-hero',
  '.plan-action-grid',
  '.pf-top',
  '.pf-amt-box',
  '.intro-stage',
  '.intro-logo-wrap',
  '.intro-wordmark',
];

async function measureScreen(page, screenName) {
  // Tunggu font & layout stabil
  await page.evaluate(async () => {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
  });
  await page.waitForTimeout(60);

  return page.evaluate((selectors) => {
    const round = (n) => Math.round(n * 100) / 100;
    const viewport = {
      width: window.innerWidth,
      height: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    };
    const items = [];
    for (const sel of selectors) {
      const els = Array.from(document.querySelectorAll(sel));
      if (!els.length) continue;
      const limit = sel.includes('cell') || sel.includes('row') || sel.includes('np-key') || sel.includes('nb') || sel.includes('chip')
        ? Math.min(els.length, 6)
        : Math.min(els.length, 4);
      for (let i = 0; i < limit; i++) {
        const el = els[i];
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        items.push({
          key: `${sel}[${i}]`,
          selector: sel,
          index: i,
          x: round(r.x),
          y: round(r.y),
          width: round(r.width),
          height: round(r.height),
        });
      }
    }
    return { viewport, items };
  }, SCREEN_SELECTORS);
}

async function runCapture() {
  mkdirSync(AUDIT_DIR, { recursive: true });
  const shotDir = resolve(AUDIT_DIR, 'screenshots', PHASE);
  mkdirSync(shotDir, { recursive: true });

  const vite = await startViteServer();
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  const results = {
    phase: PHASE,
    generatedAt: new Date().toISOString(),
    widths: WIDTHS,
    themes: THEMES,
    screens: {},
  };

  try {
    for (const theme of THEMES) {
      for (const width of WIDTHS) {
        console.log(`Capturing ${theme} @ ${width}dp...`);
        const context = await browser.newContext({
          viewport: { width, height: 800 },
          deviceScaleFactor: 1,
          reducedMotion: 'reduce',
          colorScheme: theme,
        });
        await context.addInitScript(() => {
          localStorage.setItem(
            'myney.intro_hint.v1',
            JSON.stringify({ mode: 'off', seen: true })
          );
        });
        const page = await context.newPage();
        page.on('pageerror', (err) => console.error('PAGEERROR:', err.message));
        await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('.top-hist-bar', { timeout: 15000 });

        await seedPlansViaUi(page);
        await setAppTheme(page, theme);

        const captureStep = async (screenName) => {
          const id = `${theme}_${width}_${screenName}`;
          const m = await measureScreen(page, screenName);
          results.screens[id] = m;
          if (width === 360) {
            await page.screenshot({
              path: resolve(shotDir, `${theme}_${screenName}.png`),
              fullPage: false,
            });
          }
        };

        // 1. Riwayat
        await page.click('[data-act="tab"][data-v="riwayat"]');
        await page.waitForSelector('.tx-row-flat');
        await captureStep('riwayat');

        // 2. Kalender (Riwayat)
        await page.click('[data-act="cal"]');
        await page.waitForSelector('.card.cal');
        await captureStep('kalender');
        await page.click('[data-act="cal"]');

        // 3. Bottom sheet detail transaksi
        await page.locator('.tx-row-flat').first().click();
        await page.waitForSelector('.sheet');
        await captureStep('sheet_tx');
        await page.click('[data-act="close"]');

        // 4. Bottom sheet pilih periode
        await page.click('[data-act="period-open"]');
        await page.waitForSelector('.sheet');
        await captureStep('sheet_period');
        await page.click('[data-act="close"]');

        // 5. Grafik
        await page.click('[data-act="tab"][data-v="grafik"]');
        await page.waitForSelector('.donut');
        await captureStep('grafik');

        // 6. Laporan - Analisis
        await page.click('[data-act="tab"][data-v="laporan"]');
        await page.waitForSelector('[data-act="rep-tab"][data-v="analisis"]');
        await page.click('[data-act="rep-tab"][data-v="analisis"]');
        await page.waitForSelector('.card.sum');
        await captureStep('laporan_analisis');

        // 7. Laporan - Rekening
        await page.click('[data-act="rep-tab"][data-v="rekening"]');
        await page.waitForSelector('.card.hero');
        await captureStep('laporan_rekening');

        // 8. Laporan - Rencana (daftar)
        await page.click('[data-act="rep-tab"][data-v="rencana"]');
        await page.waitForSelector('.plan-card');
        await captureStep('laporan_rencana');

        // 9. Detail Rencana
        await page.locator('.plan-card').first().click();
        await page.waitForSelector('.plan-hero');
        await captureStep('rencana_detail');

        // 10. Form Rencana
        await page.click('[data-act="plan-edit"]');
        await page.waitForSelector('.pf-top');
        await captureStep('rencana_form');
        await page.click('[data-act="plan-form-cancel"]');
        await page.waitForSelector('.plan-hero');
        await page.click('[data-act="plan-back"]');

        // 11. Saya
        await page.click('[data-act="tab"][data-v="saya"]');
        await page.waitForSelector('.card.profile');
        await captureStep('saya');

        // 12. Tambah data + Numpad
        await page.click('[data-act="tab"][data-v="tambah"]');
        await page.waitForSelector('.add-dock');
        await captureStep('tambah');

        // 13. Dialog tanggal
        await page.click('[data-act="add-date-open"]');
        await page.waitForSelector('.dp-dialog');
        await captureStep('dialog_tanggal');
        await page.click('.dp-foot [data-act="close"]');
        await page.click('[data-act="add-cancel"]');
        await page.waitForSelector('.bar');

        // 14. Intro stage (on 360dp light/dark)
        if (width === 360) {
          await page.goto(`${BASE_URL}/intro-preview`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('[data-intro-stage]');
          await captureStep('intro');
        }

        await context.close();
      }
    }
  } finally {
    await browser.close();
    vite.kill('SIGKILL');
  }

  const outFile = resolve(ROOT, `layout-${PHASE}.json`);
  writeFileSync(outFile, JSON.stringify(results, null, 2));
  console.log(`Saved ${outFile} (${Object.keys(results.screens).length} screen captures).`);
}

function compareLayouts() {
  const beforePath = resolve(ROOT, 'layout-before.json');
  const afterPath = resolve(ROOT, 'layout-after.json');
  if (!existsSync(beforePath) || !existsSync(afterPath)) {
    console.error('layout-before.json atau layout-after.json tidak ditemukan.');
    process.exit(1);
  }
  const before = JSON.parse(readFileSync(beforePath, 'utf8'));
  const after = JSON.parse(readFileSync(afterPath, 'utf8'));

  const diffs = [];
  let checked = 0;
  for (const screenId of Object.keys(before.screens)) {
    const b = before.screens[screenId];
    const a = after.screens[screenId];
    if (!a) {
      diffs.push({ screenId, key: '<missing-screen>', dx: 999, dy: 999, dw: 999, dh: 999 });
      continue;
    }
    // Check horizontal overflow
    if (a.viewport.scrollWidth > a.viewport.clientWidth) {
      diffs.push({
        screenId,
        key: '<viewport-overflow>',
        dx: 0,
        dy: 0,
        dw: a.viewport.scrollWidth - a.viewport.clientWidth,
        dh: 0,
      });
    }
    const aMap = new Map(a.items.map((x) => [x.key, x]));
    for (const item of b.items) {
      const match = aMap.get(item.key);
      if (!match) {
        diffs.push({ screenId, key: `${item.key} <missing>`, dx: 999, dy: 999, dw: 999, dh: 999 });
        continue;
      }
      checked++;
      const dx = Math.abs(match.x - item.x);
      const dy = Math.abs(match.y - item.y);
      const dw = Math.abs(match.width - item.width);
      const dh = Math.abs(match.height - item.height);
      if (dx > 1 || dy > 1 || dw > 1 || dh > 1) {
        diffs.push({
          screenId,
          key: item.key,
          before: item,
          after: match,
          dx: Math.round(dx * 100) / 100,
          dy: Math.round(dy * 100) / 100,
          dw: Math.round(dw * 100) / 100,
          dh: Math.round(dh * 100) / 100,
        });
      }
    }
  }

  console.log(`Checked ${checked} elements across ${Object.keys(before.screens).length} screen views.`);
  if (diffs.length === 0) {
    console.log('PASS: 0 layout differences > 1dp found!');
  } else {
    console.log(`FAIL: ${diffs.length} layout differences > 1dp:`);
    for (const d of diffs.slice(0, 40)) {
      console.log(JSON.stringify(d));
    }
    process.exitCode = 1;
  }
}

async function runPerfTest() {
  const vite = await startViteServer();
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 360, height: 800 },
      deviceScaleFactor: 1,
      colorScheme: 'light',
    });
    await context.addInitScript(() => {
      localStorage.setItem(
        'myney.intro_hint.v1',
        JSON.stringify({ mode: 'off', seen: true })
      );
    });
    const page = await context.newPage();
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.top-hist-bar');

    // Inject 2000 transactions into SQLite web DB via localStorage reload or page eval
    // Actually let's check how web fallback stores DB or insert 2000 rows cleanly via a test helper or SQLite
    const rowCount = await page.evaluate(async () => {
      const [{ TransactionRepo }, { uid }, { dbTransaction }] = await Promise.all([
        import('/src/data/repositories.ts'),
        import('/src/logic/format.ts'),
        import('/src/data/sqlite.ts'),
      ]);
      const now = new Date();
      const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const base = Date.now();
      const cats = ['makan', 'transport', 'belanja', 'tagihan', 'hiburan'];
      const stmts = [];
      for (let i = 0; i < 2000; i++) {
        const day = String((i % 28) + 1).padStart(2, '0');
        const date = `${ym}-${day}`;
        stmts.push({
          statement:
            'INSERT OR REPLACE INTO transactions (id, date, kind, amount, category_id, account_id, note, image_path, plan_id, plan_item_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
          values: [
            `perf-${i}-${uid()}`,
            date,
            i % 7 === 0 ? 'in' : 'out',
            15000 + (i % 45) * 1000,
            i % 7 === 0 ? 'gaji' : cats[i % cats.length],
            'a-tunai',
            `Transaksi uji #${i + 1}`,
            '',
            null,
            null,
            base - i * 1000,
            base - i * 1000,
          ],
        });
      }
      await dbTransaction(stmts);
      const all = await TransactionRepo.getAll();
      return all.length;
    });

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.tx-row-flat');
    const renderedRows = await page.locator('.tx-row-flat').count();

    // Scroll performance measurement (360dp)
    const perfStats = await page.evaluate(async () => {
      const frameDeltas = [];
      let last = performance.now();
      let running = true;
      function raf(now) {
        frameDeltas.push(now - last);
        last = now;
        if (running) requestAnimationFrame(raf);
      }
      requestAnimationFrame(raf);

      const maxScroll = Math.max(1000, document.documentElement.scrollHeight - window.innerHeight);
      for (let step = 0; step <= 40; step++) {
        window.scrollTo(0, (maxScroll * step) / 40);
        await new Promise((r) => setTimeout(r, 16));
      }
      running = false;
      const valid = frameDeltas.slice(2);
      const avgMs = valid.reduce((a, b) => a + b, 0) / Math.max(1, valid.length);
      const maxMs = Math.max(...valid);
      const over16 = valid.filter((d) => d > 20).length;
      const fps = 1000 / Math.max(1, avgMs);
      return {
        frames: valid.length,
        avgFrameMs: Math.round(avgMs * 100) / 100,
        maxFrameMs: Math.round(maxMs * 100) / 100,
        fps: Math.round(fps * 10) / 10,
        droppedFramesOver20ms: over16,
      };
    });

    console.log(JSON.stringify({ rowCount, renderedRows, perfStats }, null, 2));
  } finally {
    await browser.close();
    vite.kill('SIGKILL');
  }
}

if (DO_COMPARE) {
  compareLayouts();
} else if (DO_PERF) {
  runPerfTest().then(() => process.exit(0));
} else {
  runCapture().then(() => process.exit(0));
}
