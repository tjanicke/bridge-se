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
    // the editor stops at the limits a saved beam must meet, and an empty permit entry in a save is dropped (back-check 03-4)
    await page.evaluate(() => localStorage.setItem('opendot-beam-ll-v1', JSON.stringify({ spans: Array(20).fill(50), segments: [{ len: 1000, E: 29000, I1: 40000, I2: '' }],
      options: { permits: [null, { name: 'Kept', on: false, weights: '20 20', spacings: '14' }] } })));
    await go('just-live-load');
    is('Just Live Load: a saved 20-span beam with an empty permit entry opens without a note', await page.evaluate(() => !document.querySelector('.msg.warn[role=status]')), true);
    is('Just Live Load: + Span is off at 20 spans', await page.evaluate(() => document.querySelector('[data-act="add-span"]').disabled), true);
    is('Just Live Load: the empty permit entry is dropped and the other kept', await page.evaluate(() => [...document.querySelectorAll('input[aria-label="Permit name"]')].map(e => e.value).join()), 'Kept');
    is('Just Live Load: and nothing failed on the way (limits)', errors.splice(0).join(' | '), '');

    // a save the browser refuses is reported once, not swallowed (back-check 03-11)
    await page.evaluate(() => localStorage.removeItem('opendot-beam-ll-v1')); await go('just-live-load');
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
    await page.click('[data-act="add-span"]'); await page.click('[data-act="add-span"]'); await page.waitForTimeout(300);
    is('Just Live Load: a refused save shows one note', await page.evaluate(() => document.querySelectorAll('#bseSaveNote').length), 1);
    is('Just Live Load: and nothing failed on the way (refused save)', errors.splice(0).join(' | '), '');

    // Steel Line Girder: a saved girder the file checks refuse is set aside with a note, and Add span stops at the limit (back-check 03-10)
    await go('steel-line-girder');
    const g20 = JSON.parse(await page.evaluate(() => JSON.stringify(window.LG_EXAMPLES ? window.LG_EXAMPLES.nsba2 : null)));
    if (g20) {
      delete g20.kind; const L0 = g20.spans.reduce((a, b) => a + +b, 0);
      await page.evaluate(m => localStorage.setItem('lgc-model-v1', JSON.stringify(Object.assign({}, m, { spans: Array(21).fill(10) }))), g20);
      await page.evaluate(() => localStorage.setItem('lgc-kind', 'i'));
      await go('steel-line-girder');
      is('Steel Line Girder: a saved 21-span girder opens the example with a note', /could not be used \(it needs 1 to 20 spans\)/.test(await page.evaluate(() => (document.getElementById('startNote') || {}).textContent || '')), true);
      is('Steel Line Girder: and the old input is kept aside', await page.evaluate(() => JSON.parse(localStorage.getItem('lgc-model-v1-unreadable')).spans.length), 21);
      await page.evaluate(m => localStorage.setItem('lgc-model-v1', JSON.stringify(m)), Object.assign({}, g20, { spans: Array(20).fill(L0 / 20) }));
      await go('steel-line-girder');
      is('Steel Line Girder: Add span is off at 20 spans', await page.evaluate(() => document.getElementById('addSpan').disabled), true);
      is('Steel Line Girder: and nothing failed on the way', errors.splice(0).join(' | '), '');
    } else is('Steel Line Girder: example model available for the recovery check', false, true);

    // lap splice tabs from the keyboard (audit 06-02): arrow keys move, focus stays on the selected tab
    await go('just-lap-splices');
    await page.focus('[data-ed="10"]'); await page.keyboard.press('ArrowRight');
    const f = await page.evaluate(() => ({ ed: document.activeElement.dataset.ed, sel: document.querySelector('[data-ed][aria-selected=true]').dataset.ed }));
    is('Lap splices: Right Arrow selects the next tab and keeps focus on it', f.ed === f.sel && f.ed !== '10', true);
    await page.focus('#barSel'); await page.keyboard.press('Home');
    is('Lap splices: focus stays on the bar select after a change', await page.evaluate(() => document.activeElement.id), 'barSel');
    is('Lap splices: the table is a tab panel named by the selected tab (back-check 06-02)', await page.evaluate(() => { const c = document.getElementById('tableCard'), t = document.getElementById(c.getAttribute('aria-labelledby') || '');
      return c.getAttribute('role') === 'tabpanel' && !!t && t.getAttribute('aria-selected') === 'true'; }), true);

    // Concrete Slab Bridge: the top and bottom bar zone tables give their inputs different names (back-check 06-03)
    await go('concrete-slab-bridge');
    const zn = await page.evaluate(() => [...document.querySelectorAll('select[data-z]')].map(e => e.getAttribute('aria-label')));
    is('Slab: bottom and top zone inputs are named for their face', zn.some(n => /^Bottom longitudinal, row 1/.test(n)) && zn.some(n => /^Top longitudinal, row 1/.test(n)), true);
    is('Slab: and no two zone inputs share a name', new Set(zn).size, zn.length);

    // Concrete Line Girder: an Iowa section on several spans takes a standard beam in each span, and the results and report follow
    await go('concrete-line-girder');
    const set = async (k, v) => { await page.evaluate(([k, v]) => { const e = document.querySelector('[data-k="' + k + '"]'); e.value = v; ['input', 'change'].forEach(n => e.dispatchEvent(new Event(n, { bubbles: true }))); }, [k, v]); };
    await set('spans', '81, 102, 66'); await set('shape', 'BTB'); await page.waitForSelector('#byspan', { timeout: 30000 });
    is('Concrete Line Girder: the standard beam for each Iowa span', await page.evaluate(() => [...document.querySelectorAll('[data-sb]')].map(e => e.value).join()), 'BTB80,BTB100,BTB65');
    await page.click('[data-span="2"]');
    is('Concrete Line Girder: the span picked is the one shown', await page.evaluate(() => [...document.querySelectorAll('#c-verdict h2')].map(e => e.textContent).join(' / ')), 'Beams by span / Design checks, span 2 (BTB100)');
    is('Concrete Line Girder: an Iowa beam has a Release tab, not Lifting', await page.evaluate(() => [...document.querySelectorAll('[data-table]')].map(e => e.textContent).join()), 'Moments and stresses,Shear,Release,Deck steel over piers');
    is('Concrete Line Girder: deck steel is four rows of bars, number and size', await page.evaluate(() => document.querySelectorAll('#negbars input').length + ' ' + document.querySelectorAll('#negbars select').length), '4 4');
    await set('neg.topStd.n', '9'); await set('neg.topStd.size', '5');
    is('Concrete Line Girder: and the area beside a row follows it', await page.evaluate(() => document.querySelector('[data-negas="topStd"]').textContent), '2.79');
    is('Concrete Line Girder: an Iowa section names Iowa DOT as the specification', /Iowa DOT/.test(await page.evaluate(() => document.querySelector('[data-k="code"]').selectedOptions[0].textContent)), true);
    await page.waitForTimeout(1500);
    { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-mode="summary"]')]);
      const pdf = fs.readFileSync(await dl.path(), 'latin1'); is('Concrete Line Girder: the report is a PDF and nothing failed on the way', pdf.startsWith('%PDF') && !errors.splice(0).length, true); }
    await set('shape', 'IL63-2438'); await page.waitForFunction(() => !document.querySelector('#byspan'), null, { timeout: 30000 });
    is('Concrete Line Girder: back on an Illinois section the lifting check and pier inputs return', await page.evaluate(() => [...document.querySelectorAll('[data-table]')].map(e => e.textContent).includes('Lifting') && document.querySelector('[data-k="neg.cutoff"]').value !== '' && !document.querySelector('[data-sb]')), true);
  } finally { await browser.close(); }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });
