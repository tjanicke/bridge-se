// Bridge SE page checks in a real browser (Chromium through Playwright): what the engine tests in run.cjs cannot see.
// Each page loads with no uncaught error and no content-security-policy violation; every form control has a name;
// input borders reach 3:1 in both themes; a project file cannot insert markup; a bad file or saved model leaves the
// page working; the lap splice tabs work from the keyboard. Run: node tests/browser.cjs (needs Playwright installed).
'use strict';
const path = require('path'), fs = require('fs'), os = require('os');
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { console.log('Playwright is not installed: skipping the browser checks.'); process.exit(0); }

const ROOT = path.join(__dirname, '..', 'site');
const MODULES = ['just-live-load', 'steel-line-girder', 'steel-2d-grillage', 'concrete-line-girder', 'concrete-slab-bridge', 'concrete-box-culvert', 'just-lap-splices', 'csi-companion'];
let pass = 0, fail = 0;
const is = (name, got, want) => { const ok = got === want; ok ? pass++ : fail++; console.log((ok ? 'ok   ' : 'FAIL ') + name + ': ' + got + (ok ? '' : '  (expected ' + want + ')')); };
const tmp = (name, text) => { const f = path.join(os.tmpdir(), 'bse-' + process.pid + '-' + name); fs.writeFileSync(f, text); return f; };

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [], dialogs = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { const t = m.text(); if (m.type() === 'error' && !/net::ERR|Failed to load resource/.test(t)) errors.push(t); });
    page.on('dialog', d => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
    // the site from disk on a test origin (so storage works); every other host is blocked
    await page.route('**/*', r => { const u = new URL(r.request().url()); if (u.hostname !== 'bse.test') return r.abort();
      const f = path.join(ROOT, decodeURIComponent(u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname));
      return f.startsWith(ROOT) && fs.existsSync(f) ? r.fulfill({ path: f }) : r.abort(); });
    const cdp = await page.context().newCDPSession(page); await cdp.send('Accessibility.enable');
    const go = async m => { await page.goto('https://bse.test/' + m + '/'); await page.waitForTimeout(1200); };

    for (const m of MODULES) {
      await go(m);
      is(m + ': loads without an error or a blocked resource', errors.splice(0).join(' | '), '');
      const { nodes } = await cdp.send('Accessibility.getFullAXTree');
      const roles = ['textbox', 'spinbutton', 'combobox', 'checkbox', 'slider', 'button', 'switch'];
      is(m + ': form controls without a name', nodes.filter(n => !n.ignored && roles.includes(n.role && n.role.value) && !(n.name && n.name.value)).length, 0);
      for (const theme of ['light', 'dark']) {
        await page.evaluate(v => { document.documentElement.dataset.theme = v; }, theme);
        const r = await page.evaluate(() => {
          const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
          const rgba = c => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); return Array.from(ctx.getImageData(0, 0, 1, 1).data); };
          const over = (f, b) => f.slice(0, 3).map((c, i) => (c * f[3] + b[i] * (255 - f[3])) / 255);
          const lum = c => c.map(x => x / 255).map(x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
          const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
          const bg = el => (el ? over(rgba(getComputedStyle(el).backgroundColor), bg(el.parentElement)) : [255, 255, 255]);
          let min = 99; [...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden]), select')].filter(e => e.getClientRects().length)
            .forEach(el => { const o = bg(el.parentElement); min = Math.min(min, ratio(over(rgba(getComputedStyle(el).borderTopColor), o), o)); });
          return min;
        });
        is(m + ': input borders reach 3:1 (' + theme + ')', r >= 3, true);
      }
      await page.evaluate(() => { delete document.documentElement.dataset.theme; });
    }

    // a project file cannot insert markup (audit 03-1): an injected span value is refused, and nothing is inserted
    await go('steel-line-girder');
    const json = JSON.parse(await page.evaluate(() => JSON.stringify(window.LG_EXAMPLES ? window.LG_EXAMPLES.nsba2 : null)));
    if (json) {
      json.spans[0] = '100"><img id="pwned" src=x onerror="window.__pwned=1">';
      await page.setInputFiles('#ioFile', tmp('inject.json', JSON.stringify(json)));
      await page.waitForTimeout(800);
      is('Steel Line Girder: an injected project file inserts no element and runs no handler', await page.evaluate(() => !document.getElementById('pwned') && !window.__pwned), true);
      is('Steel Line Girder: and the file is refused with a reason', /Could not load .*span 1 is not a number/.test(await page.textContent('#ioStat')), true);
    } else is('Steel Line Girder: example model available for the injection check', false, true);

    // a bad file, or a bad saved model, leaves Just Live Load working (audit 03-4)
    await go('just-live-load');
    await page.evaluate(() => localStorage.setItem('opendot-beam-ll-v1', JSON.stringify({ spans: [90], segments: [{ len: 90, E: 29000, I1: 40000, I2: '' }] })));
    await go('just-live-load');
    await page.setInputFiles('#fileIn', tmp('bad.json', '{"spans":[100],"segments":[null]}'));
    await page.waitForTimeout(600);
    is('Just Live Load: a file with a null segment is refused', dialogs.splice(0).some(d => /segment 1 is not valid/.test(d)), true);
    is('Just Live Load: and the saved beam is kept', await page.evaluate(() => JSON.parse(localStorage.getItem('opendot-beam-ll-v1')).spans.join()), '90');
    await page.evaluate(() => localStorage.setItem('opendot-beam-ll-v1', '{"spans":[100],"segments":[null]}'));
    await go('just-live-load');
    is('Just Live Load: a bad saved beam opens the example with a note', /could not be used/.test(await page.evaluate(() => (document.querySelector('.msg.warn[role=status]') || {}).textContent || '')), true);
    is('Just Live Load: and nothing failed on the way', errors.splice(0).join(' | '), '');

    // lap splice tabs from the keyboard (audit 06-02): arrow keys move, focus stays on the selected tab
    await go('just-lap-splices');
    await page.focus('[data-ed="10"]'); await page.keyboard.press('ArrowRight');
    const f = await page.evaluate(() => ({ ed: document.activeElement.dataset.ed, sel: document.querySelector('[data-ed][aria-selected=true]').dataset.ed }));
    is('Lap splices: Right Arrow selects the next tab and keeps focus on it', f.ed === f.sel && f.ed !== '10', true);
    await page.focus('#barSel'); await page.keyboard.press('Home');
    is('Lap splices: focus stays on the bar select after a change', await page.evaluate(() => document.activeElement.id), 'barSel');
  } finally { await browser.close(); }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });
