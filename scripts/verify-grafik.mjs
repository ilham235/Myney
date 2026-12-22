import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = process.cwd();
const PORT = 4181;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const OUT_DIR = resolve(ROOT, '.audit', 'grafik-verify');

function startViteServer() {
  return new Promise((resolveStart, rejectStart) => {
    const proc = spawn(
      'npx',
      ['vite', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
      { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }
    );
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

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

async function setTheme(page, theme) {
  await page.click('[data-act="tab"][data-v="saya"]');
  await page.waitForSelector(`[data-act="theme"][data-v="${theme}"]`);
  await page.click(`[data-act="theme"][data-v="${theme}"]`);
  await page.waitForFunction(
    (t) => document.documentElement.getAttribute('data-theme') === t,
    theme
  );
}

async function run() {
  mkdirSync(OUT_DIR, { recursive: true });
  const vite = await startViteServer();
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    const widths = [320, 360, 412];
    const themes = ['light', 'dark'];

    for (const theme of themes) {
      for (const width of widths) {
        const context = await browser.newContext({
          viewport: { width, height: 800 },
          deviceScaleFactor: 1,
          colorScheme: theme,
          reducedMotion: 'no-preference',
        });
        await context.addInitScript(() => {
          localStorage.setItem(
            'myney.intro_hint.v1',
            JSON.stringify({ mode: 'off', seen: true })
          );
        });
        const page = await context.newPage();
        page.on('pageerror', (e) => {
          throw new Error(`Page error @ ${theme}/${width}: ${e.message}`);
        });
        await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('.top-hist-bar', { timeout: 15000 });
        await setTheme(page, theme);

        // Buka Grafik
        await page.click('[data-act="tab"][data-v="grafik"]');
        await page.waitForSelector('.g-chart-card');
        await page.waitForTimeout(400);

        // 1. Cek overflow & topbar & period tabs & donut layout
        const p1Metrics = await page.evaluate(() => {
          const docOverflow =
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth;
          const top = document.querySelector('.grafik-top').getBoundingClientRect();
          const cal = document.querySelector('.g-cal-btn').getBoundingClientRect();
          const seg = document.querySelector('.g-type-seg').getBoundingClientRect();
          const ptabs = Array.from(document.querySelectorAll('.g-ptab'));
          const activeTab = document.querySelector('.g-ptab.is-active');
          const ptabsBox = document.querySelector('.g-ptabs').getBoundingClientRect();
          const activeTabRect = activeTab.getBoundingClientRect();
          const chartCard = document
            .querySelector('.g-chart-card')
            .getBoundingClientRect();
          const catCard = document
            .querySelector('.g-cat-card')
            .getBoundingClientRect();
          const donut = document
            .querySelector('.g-page[data-page-idx="0"] .g-donut')
            .getBoundingClientRect();
          const legend = document
            .querySelector('.g-page[data-page-idx="0"] .g-legend')
            .getBoundingClientRect();
          const dots = Array.from(document.querySelectorAll('.g-dot')).map((d) =>
            d.getBoundingClientRect()
          );
          const catIconShadow = getComputedStyle(
            document.querySelector('.g-cat-row .cat-ico')
          ).boxShadow;
          const barHeight = document
            .querySelector('.g-cat-bar')
            .getBoundingClientRect().height;
          const pctWidth = document
            .querySelector('.g-cat-pct')
            .getBoundingClientRect().width;
          const visibleH1 = document.querySelector('.grafik-top h1');
          return {
            docOverflow,
            vw: window.innerWidth,
            topLeft: top.left,
            topRight: top.right,
            topBottom: top.bottom,
            calWidth: cal.width,
            calHeight: cal.height,
            segWidth: seg.width,
            tabCount: ptabs.length,
            lastTabLabel: ptabs[ptabs.length - 1]?.textContent,
            activeLabel: activeTab?.textContent,
            activeVisibleInPtabs:
              activeTabRect.left >= ptabsBox.left - 1 &&
              activeTabRect.right <= ptabsBox.right + 1,
            chartGapFromTop: Math.round(chartCard.top - top.bottom),
            catGapFromChart: Math.round(catCard.top - chartCard.bottom),
            donutWidth: donut.width,
            donutRight: donut.right,
            donutBottom: donut.bottom,
            legendLeft: legend.left,
            legendTop: legend.top,
            dots,
            catIconShadow,
            barHeight,
            pctWidth,
            hasVisibleH1: Boolean(visibleH1),
          };
        });

        assert(
          p1Metrics.docOverflow <= 0,
          `${theme}/${width}: horizontal overflow ${p1Metrics.docOverflow}`
        );
        assert(
          Math.abs(p1Metrics.topLeft) <= 1 &&
            Math.abs(p1Metrics.topRight - width) <= 1,
          `${theme}/${width}: topbar not full width (${p1Metrics.topLeft}..${p1Metrics.topRight})`
        );
        assert(!p1Metrics.hasVisibleH1, 'Top bar should not have visible Grafik heading');
        assert(
          p1Metrics.calWidth >= 44 && p1Metrics.calHeight >= 44,
          `${theme}/${width}: cal button touch target ${p1Metrics.calWidth}x${p1Metrics.calHeight}`
        );
        assert(p1Metrics.tabCount === 12, `Bulan should have 12 tabs, got ${p1Metrics.tabCount}`);
        assert(
          p1Metrics.lastTabLabel === 'Bulan ini' &&
            p1Metrics.activeLabel === 'Bulan ini',
          `Last/active month tab should be 'Bulan ini'`
        );
        assert(
          p1Metrics.activeVisibleInPtabs,
          `${theme}/${width}: active tab not scrolled into view`
        );
        assert(
          p1Metrics.donutWidth <= 190.5,
          `${theme}/${width}: donut width ${p1Metrics.donutWidth} > 190`
        );
        if (width < 340) {
          assert(
            p1Metrics.legendTop >= p1Metrics.donutBottom - 2,
            `${theme}/${width}: <340dp should stack legend below donut`
          );
        } else {
          assert(
            p1Metrics.legendLeft >= p1Metrics.donutRight - 2,
            `${theme}/${width}: >=340dp should place legend right of donut`
          );
        }
        for (const d of p1Metrics.dots) {
          assert(d.width >= 32 && d.height >= 32, `Dot tap target < 32dp`);
        }
        assert(
          p1Metrics.catIconShadow === 'none',
          `Category row icon should avoid heavy shadow, got ${p1Metrics.catIconShadow}`
        );
        assert(
          Math.abs(p1Metrics.barHeight - 10) <= 1,
          `Category bar height should be 10dp, got ${p1Metrics.barHeight}`
        );
        assert(
          Math.abs(p1Metrics.pctWidth - 40) <= 1,
          `Category pct width should be 40dp, got ${p1Metrics.pctWidth}`
        );

        await page.screenshot({
          path: resolve(OUT_DIR, `${theme}_${width}_p1.png`),
        });

        // 2. Test Page 2 & Page 3 on 360dp (and persist check)
        if (width === 360) {
          await page.click('.g-dot[data-v="1"]');
          await page.waitForTimeout(450);
          await page.screenshot({
            path: resolve(OUT_DIR, `${theme}_${width}_p2.png`),
          });

          // Pilih bulan lalu dulu agar ada data Pemasukan di contoh bawaan, lalu cek halaman aktif tetap di Page 2 (index 1)
          await page.locator('.g-ptab').nth(10).click();
          await page.waitForSelector('.g-chart-card');
          await page.waitForTimeout(300);
          await page.click('[data-act="g-type"][data-v="in"]');
          await page.waitForSelector('.g-chart-card');
          await page.waitForTimeout(300);
          const persistedPage = await page.getAttribute('#g-pager', 'data-page');
          assert(persistedPage === '1', `Page should persist at 1, got ${persistedPage}`);

          // Kembali ke Bulan ini & Pengeluaran, lalu buka Page 3
          await page.locator('.g-ptab').last().click();
          await page.click('[data-act="g-type"][data-v="out"]');
          await page.waitForSelector('.g-chart-card');
          await page.click('.g-dot[data-v="2"]');
          await page.waitForTimeout(450);
          const statsCount = await page.locator('.g-stat-box').count();
          assert(statsCount === 4, `Page 3 should have 4 inset stat boxes, got ${statsCount}`);
          await page.screenshot({
            path: resolve(OUT_DIR, `${theme}_${width}_p3.png`),
          });

          // Kembali ke Page 1
          await page.click('.g-dot[data-v="0"]');
          await page.waitForTimeout(450);

          // 3. Test Popup Menu
          await page.click('.g-cal-btn');
          await page.waitForSelector('#g-period-menu');
          await page.waitForTimeout(300);
          const menuMetrics = await page.evaluate(() => {
            const m = document.querySelector('#g-period-menu').getBoundingClientRect();
            const items = Array.from(document.querySelectorAll('.g-menu-item')).map(
              (el) => ({
                text: el.textContent?.trim(),
                checked: el.getAttribute('aria-checked'),
                h: el.getBoundingClientRect().height,
              })
            );
            return {
              right: m.right,
              left: m.left,
              top: m.top,
              bottom: m.bottom,
              vw: window.innerWidth,
              items,
            };
          });
          assert(
            menuMetrics.left >= 0 && menuMetrics.right <= menuMetrics.vw,
            `Menu clipped horizontally: ${menuMetrics.left}..${menuMetrics.right}`
          );
          assert(menuMetrics.items.length === 4, 'Menu must have 4 period options');
          await page.screenshot({
            path: resolve(OUT_DIR, `${theme}_${width}_menu.png`),
          });

          // Close via Escape
          await page.keyboard.press('Escape');
          await page.waitForTimeout(150);
          assert(
            (await page.locator('#g-period-menu').count()) === 0,
            'Escape should close popup menu'
          );

          // Reopen & close via outside tap
          await page.click('.g-cal-btn');
          await page.waitForSelector('#g-period-menu');
          await page.click('.g-chart-card', { position: { x: 20, y: 20 } });
          await page.waitForTimeout(150);
          assert(
            (await page.locator('#g-period-menu').count()) === 0,
            'Outside tap should close popup menu'
          );

          // Switch to Pekan (8 tabs)
          await page.click('.g-cal-btn');
          await page.waitForSelector('#g-period-menu');
          await page.click('[data-act="g-range-menu"][data-v="mingguan"]');
          await page.waitForTimeout(300);
          const weekTabs = await page.locator('.g-ptab').count();
          const lastWeek = await page.locator('.g-ptab').last().textContent();
          assert(
            weekTabs === 8 && lastWeek === 'Pekan ini',
            `Pekan should have 8 tabs ending in Pekan ini, got ${weekTabs}/${lastWeek}`
          );

          // Switch to Tahun (4 tabs)
          await page.click('.g-cal-btn');
          await page.waitForSelector('#g-period-menu');
          await page.click('[data-act="g-range-menu"][data-v="tahunan"]');
          await page.waitForTimeout(300);
          const yearTabs = await page.locator('.g-ptab').count();
          const lastYear = await page.locator('.g-ptab').last().textContent();
          assert(
            yearTabs === 4 && lastYear === 'Tahun ini',
            `Tahun should have 4 tabs ending in Tahun ini, got ${yearTabs}/${lastYear}`
          );

          // Switch to Periode (date inputs + empty state test)
          await page.click('.g-cal-btn');
          await page.waitForSelector('#g-period-menu');
          await page.click('[data-act="g-range-menu"][data-v="periode"]');
          await page.waitForSelector('.g-range-row');
          await page.waitForTimeout(200);
          await page.screenshot({
            path: resolve(OUT_DIR, `${theme}_${width}_periode.png`),
          });

          // Future empty date range -> empty card
          await page.fill('input[data-bind="ui.gFrom"]', '2099-01-01');
          await page.dispatchEvent('input[data-bind="ui.gFrom"]', 'change');
          await page.fill('input[data-bind="ui.gTo"]', '2099-01-31');
          await page.dispatchEvent('input[data-bind="ui.gTo"]', 'change');
          await page.waitForSelector('.g-empty');
          assert(
            (await page.locator('.g-chart-card').count()) === 0 &&
              (await page.locator('.g-cat-card').count()) === 0,
            'Empty state must replace both chart card and category list'
          );
          await page.screenshot({
            path: resolve(OUT_DIR, `${theme}_${width}_empty.png`),
          });
        }

        await context.close();
      }
    }

    // Reduced motion check
    const rmCtx = await browser.newContext({
      viewport: { width: 360, height: 800 },
      reducedMotion: 'reduce',
      colorScheme: 'light',
    });
    await rmCtx.addInitScript(() => {
      localStorage.setItem(
        'myney.intro_hint.v1',
        JSON.stringify({ mode: 'off', seen: true })
      );
    });
    const rmPage = await rmCtx.newPage();
    await rmPage.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await rmPage.waitForSelector('.top-hist-bar');
    await rmPage.click('[data-act="tab"][data-v="grafik"]');
    await rmPage.waitForSelector('.g-ptab-ind');
    const rmDur = await rmPage.evaluate(() => {
      const ind = getComputedStyle(document.querySelector('.g-ptab-ind')).transitionDuration;
      const dot = getComputedStyle(document.querySelector('.g-dot-pill')).transitionDuration;
      return { ind, dot };
    });
    assert(
      rmDur.ind === '0s' && rmDur.dot === '0s',
      `Reduced motion should disable transitions, got ${JSON.stringify(rmDur)}`
    );
    await rmCtx.close();

    console.log('ALL GRAFIK PLAYWRIGHT CHECKS PASSED!');
  } finally {
    await browser.close();
    vite.kill('SIGKILL');
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
