// Regression tests for the Bridge SE engines. Run from the repository root: node tests/run.cjs
// No packages needed. Each page's inline scripts run in a Node VM that stands in for `window`; scripts that need
// the page (document, layout) fail without a DOM and are skipped, which leaves the engines.
//
// The cases are the November 2026 independent audit cases, each with the value it should give and, where there is
// one, the independent check it came from. A failure prints the case, the value and the expected range.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), FIX = path.join(__dirname, 'fixtures');

function load(app, asModule) { // asModule: the page's engine exports through module.exports (Just Live Load)
  const html = fs.readFileSync(path.join(ROOT, 'site', app, 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const ctx = { console: { log() {}, warn() {}, error() {} }, structuredClone, TextEncoder, TextDecoder, setTimeout, clearTimeout,
    Blob, DecompressionStream, TransformStream, TextDecoderStream }; // the browser's unzip streams, for compressed workbooks (CompressionStream is left out so the writers keep storing)
  if (asModule) ctx.module = { exports: {} };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
  for (const src of scripts) { if (/^\s*\{/.test(src) && !/function|=>/.test(src.slice(0, 200))) continue; try { vm.runInContext(src, ctx); } catch (e) { /* page script */ } }
  return ctx;
}
const fixture = f => JSON.parse(fs.readFileSync(path.join(FIX, f), 'utf8'));
// Concrete Line Girder saves its form; the page converts it to the engine input like this (engineModel in the page)
function clgEngineModel(m0) {
  const m = structuredClone(m0);
  if (m.pattern && m.pattern.custom) {
    const ctr = {}, end = {}, db = [];
    (m.pattern.rows || []).forEach(r => { const k = String(r.row).trim(); if (!k) return; if (+r.ctr > 0) ctr[k] = +r.ctr; if (m.kind !== 'deck' && +r.end > 0) end[k] = +r.end; if (+r.dbn > 0 && +r.dbL > 0) db.push({ row: k, n: +r.dbn, L: +r.dbL }); });
    m.pattern = m.kind === 'deck' ? { ctr } : { ctr, end, db };
  }
  if (m.kind === 'deck' && m.stirMode !== 'entered') delete m.stirrups;
  if (m.opts && m.opts.dc1Span === 'bearing') delete m.opts.dc1Span;
  if (!(m.lanes > 0)) delete m.lanes; if (!(m.edgeWidth > 0)) delete m.edgeWidth; if (m.lift && !(m.lift.Lc > 0)) delete m.lift;
  delete m.report; return m;
}

let pass = 0, fail = 0;
function near(name, v, want, tol, src) {
  const ok = Number.isFinite(v) && Math.abs(v - want) <= tol;
  ok ? pass++ : fail++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + ': ' + (Number.isFinite(v) ? +v.toPrecision(6) : v) + (ok ? '' : '  (expected ' + want + ' ± ' + tol + ')') + (src ? '  [' + src + ']' : ''));
}
// a case that throws counts as a failure, and the other cases still run
function guard(name, fn) { try { fn(); } catch (e) { fail++; console.log('FAIL ' + name + ': ' + e.message); } }
function is(name, v, want) { const ok = v === want; ok ? pass++ : fail++; console.log((ok ? 'ok   ' : 'FAIL ') + name + ': ' + v + (ok ? '' : '  (expected ' + want + ')')); }

// ---------- Steel Line Girder ----------
guard('Steel Line Girder', () => {
  const SC = load('steel-line-girder'), S = SC.LGCheck;
  // line girder input file: the plate layout, stiffener and brace stations and the DC1 deck load come back from the keywords
  { const keys = t => { const Ls = t.split(/\r?\n/), i1 = Ls.indexOf('DATA'), i2 = Ls.indexOf('GO'), d = {}; let k = null;
      for (let j = i1 + 1; j < i2; j++) { const tk = Ls[j].trim().split(/\s+/); if (/^[A-Z][A-Z0-9]*$/.test(tk[0])) { k = tk[0]; d[k] = tk.slice(1).map(Number); } else if (k) d[k].push(...tk.map(Number)); } return d; };
    for (const ex of ['b7u2', 'b12u5', 'nsba1']) {
      const m = structuredClone(SC.LG_EXAMPLES[ex]), r = S.run(structuredClone(m)), out = SC.MDXWrite.write(m, r, {}), d = keys(out.text), L = m.spans.reduce((a, b) => a + b, 0);
      const segs = lens => { const o = []; let x = 0; lens.forEach(l => { o.push([x, x + l]); x += l; }); if (x < L - 0.01) o.push([x, L]); return o; };
      const at = (lens, vals, x) => { const sg = segs(lens); let i = sg.findIndex(q => x >= q[0] - 1e-6 && x <= q[1] + 1e-6); return vals[Math.min(i < 0 ? sg.length - 1 : i, vals.length - 1)]; };
      let bad = 0; m.ranges.forEach(g => { const sec = m.sections.find(q => q.id === g.sec), x = (g.from + g.to) / 2;
        if ([at(d.TSPL, d.SPLTFW, x), at(d.TSPL, d.SPLTFT, x), at(d.SPL, d.SPLWD, x), at(d.SPL, d.SPLWT, x), at(d.BSPL, d.SPLBFW, x), at(d.BSPL, d.SPLBFT, x)].join() !== [sec.bt, sec.tt, sec.D, sec.tw, sec.bb, sec.tb].join()) bad++; });
      is(`line girder input file (${ex}): every section range has its plates`, bad, 0);
      const fil = d.FILLET[0] ? d.WCONC[0] / 1000 * d.FILLET[0] * (m.ranges.reduce((a, g) => a + (g.to - g.from) * m.sections.find(q => q.id === g.sec).bt, 0) / L) / 144 : 0;
      near(`line girder input file (${ex}): DC1 deck load from TSLABW, SLABT, WCONC and FILLET, k/ft`, d.WCONC[0] / 1000 * d.SLABT[0] * d.TSLABW[0] / 144 + fil + d.WAC[0], m.loads.dc1, 2e-4);
      const cum = a => { let x = 0; return a.map(v => +(x += v).toFixed(2)); };
      if (m.stiffeners.length) is(`line girder input file (${ex}): every stiffener range starts on a stiffener`, m.stiffeners.slice(1).every(q => cum(d.TSSPF).some(v => Math.abs(v - q.from) < 0.02)), true);
      const locs = String(m.bracing.locs).split(/\s+/).map(Number).filter(v => v > 0);
      is(`line girder input file (${ex}): brace stations`, locs.every(v => cum(d.BR).some(q => Math.abs(q - v) < 0.01)), true);
      const vary = Math.max(...r.pois.map(p => p.DFm)) - Math.min(...r.pois.map(p => p.DFm)) > 0.002;
      is(`line girder input file (${ex}): distribution factors written only when the app's are constant`, vary ? !d.LANEM : Math.abs(d.LANEM[0] - r.pois[0].DFm) < 1e-4, true);
      is(`line girder input file (${ex}): spans`, d.SPN.join(), m.spans.join());
    }
    // shear studs (6.10.10, LGElev): NSBA example 2, 2 × 90 ft; strength regions from the plates and deck by hand
    { const m = structuredClone(SC.LG_EXAMPLES.nsba2), r = S.run(structuredClone(m)), st = SC.LGElev.studs(m, r, { d: 0.875, n: 3, pmax: 24 });
      near('studs: Qr = 0.85 × min(0.5 Asc √(f′c Ec), Asc Fu), kip', st.Qr, 0.85 * Math.min(0.5 * 0.6013 * Math.sqrt(4 * 29000 / 8), 0.6013 * 60), 0.01);
      near('studs: end region P = Pp = min(0.85 f′c b ts, steel yield), kip', st.regions[0].P, Math.min(0.85 * 4 * 102 * 8, 42 * 0.5 * 50 + 14 * 0.75 * 50 + 16 * 1.25 * 50), 1e-6, 'min(2774, 2575)');
      near('studs: to the pier P = Pp + Pn, Pn = min(steel, 0.45 f′c b ts), kip', st.regions[1].P, 2575 + Math.min(42 * 0.5 * 50 + 14 * 1.125 * 50 + 16 * 1.25 * 50, 0.45 * 4 * 102 * 8), 1e-6, '2575 + 1469');
      { const p = r.pois.find(q => q.x > 5 && q.x < 15), P = r.secTable.find(t => t.id === p.secs[0]).P, Ad = P.sn.A - P.s.A, yd = (P.sn.yb * P.sn.A - P.s.yb * P.s.A) / Ad, Q = Ad * (yd - P.sn.yb), dV = Math.max(...p.FV.map(v => v[0] - v[1]));
        const pf = 3 * st.Zr * P.sn.I / (st.gamma * dV * Q), z = st.zones.find(q => p.x >= q.x0 && p.x <= q.x1);
        is('studs: the zone pitch there is within the fatigue pitch n Zr I / (γ ΔV Q)', z.p <= pf + 1e-9, true); }
      { const st2 = SC.LGElev.studs(m, r, { d: 0.875, n: 3, pmax: 24, skew: 30 }), p = r.pois.find(q => q.x > 5 && q.x < 15), P = r.secTable.find(t => t.id === p.secs[0]).P;
        const Ad = P.sn.A - P.s.A, yd = (P.sn.yb * P.sn.A - P.s.yb * P.s.A) / Ad, Q = Ad * (yd - P.sn.yb), dV = Math.max(...p.FV.map(v => v[0] - v[1])), Vf = st2.gamma * dV * Q / P.sn.I;
        near('studs, 30° skew: fatigue pitch with the radial shear, n Zr / √(Vfat² + (25/48)²), in.', st2.pf.find(q => q.x === p.x).p, 3 * st2.Zr / Math.hypot(Vf, 25 / 48), 1e-9, '6.10.10.1.2-3, -5, Frc 25 kip');
        is('studs, 30° skew: the radial term only tightens the pitch; none under 20°', st2.radial && !st.radial && st2.pf.every((q, k) => q.p <= st.pf[k].p + 1e-9), true); }
      { const st3 = SC.LGElev.studs(m, r, { R: [500, 500], Frc: 0.001 }), p = r.pois.find(q => q.x > 25 && q.x < 35), P = r.secTable.find(t => t.id === p.secs[0]).P, br = r.braces.slice().sort((a, b) => a - b);
        const lo = Math.max(...br.filter(v => v <= p.x + 1e-6)), hi = Math.min(...br.filter(v => v >= p.x - 1e-6 && v > lo + 1e-6)), sfl = st3.gamma * Math.abs(p.FMpos - p.FMneg) * 12 / P.sn.Sbot;
        near('studs, curved R = 500 ft: Ffat1 = Abot σflg ℓ / (w R), kip/in.', st3.pf.find(q => q.x === p.x).F1, P.g.bb * P.g.tb * sfl * (hi - lo) / (48 * 500), 1e-9, '6.10.10.1.2-4'); }
      is('studs: every strength region has enough studs; pitch within 6d and the maximum', st.regions.every(q => q.ok) && st.zones.every(z => z.p >= 6 * 0.875 - 1e-9 && z.p <= 24), true);
      is('studs: zones cover the girder end to end', Math.abs(st.zones[0].x0) < 1e-9 && Math.abs(st.zones[st.zones.length - 1].x1 - 180) < 1e-6 && st.zones.every((z, i) => !i || Math.abs(z.x0 - st.zones[i - 1].x1) < 1e-9), true);
      is('studs: the elevation draws plates and stud zones', /PL 14×3\/4/.test(SC.LGElev.svg(m, r, { width: 800, studs: st })) && /3 @/.test(SC.LGElev.svg(m, r, { width: 800, studs: st })), true); }
    { const m = structuredClone(SC.LG_EXAMPLES.nsba2), r = S.run(structuredClone(m)), d = keys(SC.MDXWrite.write(m, r, {}).text);
      is('line girder input file (overrides): LANEM and LANEV are the app\'s', [d.LANEM[0], d.LANEV[0]].join(), [m.df.overrideM, m.df.overrideV].join()); }
    { const m = structuredClone(SC.LG_EXAMPLES.b7u2); Object.assign(m.loads, { dc1: 0.1, deckAuto: true, haunchAuto: true, wc: 145 }); m.deck.haunch = 2; m.deck.btrib = 110;
      const d = keys(SC.MDXWrite.write(m, S.run(structuredClone(m)), {}).text), L = m.spans.reduce((a, b) => a + b, 0), btA = m.ranges.reduce((a, g) => a + (g.to - g.from) * m.sections.find(q => q.id === g.sec).bt, 0) / L;
      near('line girder input file (deck and haunch from the app): DC1 deck load, k/ft', d.WCONC[0] / 1000 * (d.SLABT[0] * d.TSLABW[0] + d.FILLET[0] * btA) / 144 + d.WAC[0], 0.1 + 7.5 * 110 / 144 * 0.145 + 2 * btA / 144 * 0.145, 1e-4); }
    // skew: BNGSKEW and SKEW are angles from the girder axis (90 square); SKEW only where the program computes its own factors
    for (const ex of ['b7u2', 'nsba2']) { const m = structuredClone(SC.LG_EXAMPLES[ex]); m.df.skew = 30; const r = S.run(structuredClone(m)), d = keys(SC.MDXWrite.write(m, r, {}).text);
      is(`line girder input file (${ex}, 30° skew): BNGSKEW 60 at every support`, d.BNGSKEW.join(), Array(m.spans.length + 1).fill(60).join());
      is(`line girder input file (${ex}, 30° skew): SKEW 60 only without LANEM, never both`, d.LANEM ? !d.SKEW : d.SKEW.join() === Array(m.spans.length + 1).fill(60).join(), true); }
    const tub = SC.MDXWrite.write(structuredClone(SC.LG_EXAMPLES.b7u2), { kind: 'tub' }, {});
    is('line girder input file: tub girders refused', tub.errs.length > 0, true); }
  // Illinois Tollway IL-120 truck: midspan moment of a 100 ft simple span on a 0.5 ft influence-line grid
  { const IL = Float64Array.from({ length: 201 }, (_, j) => { const x = j * 0.5; return x <= 50 ? x / 2 : (100 - x) / 2; });
    const a = S.llEnvelope(IL, 0.5, 0.33, false, false), b = S.llEnvelope(IL, 0.5, 0.33, false, true);
    near('steel LL: HL-93 midspan moment, 100 ft span, k-ft', a.max, 1520 * 1.33 + 800, 1e-6, 'truck 32(25) + 32(18) + 8(18) = 1520; lane 0.64 x 1250');
    near('steel LL: with IL-120, k-ft', b.max, 2088 * 1.33 + 800, 1e-6, 'IL-120 2088 k-ft (brute force) x 1.33 + lane');
    is('steel LL: IL-120 controls', b.maxCfg, 'IL-120 + lane');
    // two spans of 100 ft: the dual IL-120 case at the pier can only add negative moment
    const L2 = 200, IP = Float64Array.from({ length: 401 }, (_, j) => { const x = j * 0.5, a2 = x <= 100 ? x : 200 - x; return -a2 * (100 * 100 - a2 * a2) / (4 * 100 * 100); });
    const c = S.llEnvelope(IP, 0.5, 0.33, true, false), d = S.llEnvelope(IP, 0.5, 0.33, true, true);
    is('steel LL: IL-120 does not reduce the pier moment envelope', d.min <= c.min + 1e-9, true); }
  // permit rating with a weak web at 1-3 ft: shear must govern the permit rating whatever the rating impact
  for (const im of [0, 20, 33]) {
    const m = fixture('slg-a1p.json'); m.live.permit = 'only'; m.live.permits.im = im;
    const W = m.sections.find(s => s.id === 'W'); m.sections.push(Object.assign({}, W, { id: 'WL', tw: 0.22 }));
    const r0 = m.ranges.find(r => r.sec === 'W' && +r.from === 0), to = +r0.to; r0.to = 1;
    m.ranges.push({ from: 1, to: 3, sec: 'WL' }, { from: 3, to, sec: 'W' }); m.ranges.sort((a, b) => a.from - b.from);
    const r = S.run(m);
    is('steel permit, weak web, IM ' + im + '%: governing permit check is shear', /hear/.test(r.permit.strength.what), true);
    if (im === 20) near('steel permit, weak web, IM 20%: shear RF', r.permit.strength.RFp, 0.02387, 0.0002, '(44.7891 − 1.25 × 33.8845)/(1.10 × 92.6666)');
  }
  // the A1 escorted permit itself: flexure and Service II as in MBE A1 (shear is not compared: the example substitutes 360.3 k)
  { const r = S.run(fixture('slg-a1p.json'));
    const pc = r.checks.filter(c => c.permit && c.lim === 'Strength II' && c.cat === 'flexure' && Number.isFinite(c.RFp));
    near('steel A1 permit, Strength II flexure RF', Math.min(...pc.map(c => c.RFp)), 2.01, 0.006, 'MBE A1');
    near('steel A1 permit, Service II RF', r.permit.service.RFp, 1.53, 0.006, 'MBE A1'); }
  // tub girder, NSBA Design Example 5
  { const r = S.run(fixture('slg-tub5.json')), P = r.secTable;
    const A = P.find(t => t.id === 'A').P, E = P.find(t => t.id === 'E').P;
    near('tub DE5 section 2-2, steel I', A.s.I, 267955, 30, 'NSBA DE5');
    near('tub DE5 section 2-2, short-term composite I', A.sn.I, 727074, 80, 'NSBA DE5');
    near('tub DE5 section 2-1, steel Sb', E.s.Sbot, 19918, 10, 'NSBA DE5');
    near('tub DE5 DF moment', r.tub.DF.M, 1.467, 0.001, 'NSBA DE5');
    near('tub DE5 DF fatigue', r.tub.DF.MF, 0.900, 0.001, 'NSBA DE5');
    is('tub DE5 within the method scope', r.tub.scope.ok, true);
    near('tub DE5 center span LL deflection, in.', (r.deflection || []).find(q => q.span === 2).delta, 2.267, 0.01, 'independent virtual work'); }
  // pedestrian mode: 90 psf load, eigenvalue frequency, vehicle placement, verdict scope
  { const ped = (sp, ped, df) => { const m = fixture('slg-rb2.json'); m.spans = sp; const Lt = sp.reduce((a, b) => a + b);
      m.ranges = [{ from: 0, to: Lt, sec: m.sections[0].id }]; m.bracing = { locs: '', Lb: 20 }; m.stiffeners = []; m.live.design = 'ped'; m.live.ped = ped; if (df) Object.assign(m.df, df); return m; };
    const r = S.run(ped([72], { width: 5, clear: 12, mpf: true })), p = r.pois.reduce((a, b) => (Math.abs(b.x - 36) < Math.abs(a.x - 36) ? b : a));
    near('pedestrian 72 ft simple span, 5 ft width: midspan moment, k-ft', p.LLpos, 291.6, 0.05, '0.45 × 72²/8');
    const P = r.secTable[0].P, EI = 29000 * P.sn.I / 144, w = r.vibration.Wg / 72;
    near('pedestrian 72 ft simple span: frequency, Hz', r.vibration.f, Math.PI / (2 * 72 * 72) * Math.sqrt(EI * 32.174 / w), 1e-4, 'π/2L² √(EIg/w)');
    const r4 = S.run(ped([70, 70, 70, 70], { width: 5, clear: 12, mpf: true })), w4 = r4.vibration.Wg / 280;
    near('pedestrian 4 × 70 ft: frequency equals the simple 70 ft span, Hz', r4.vibration.f, Math.PI / (2 * 70 * 70) * Math.sqrt(EI * 32.174 / w4), 1e-4, 'equal spans, exact');
    is('pedestrian: the verdict lists the checks not made', Array.isArray(r.pedOpen) && r.pedOpen.length === 4, true);
    let msg = ''; try { S.run(ped([72], { width: 5, clear: 7, mpf: true }, { girder: 'exterior' })); } catch (e) { msg = e.message; }
    is('pedestrian: H5 on a 7 ft clear deck, exterior girder, no factor entered: stops', /does not fit/.test(msg), true);
    is('pedestrian: same with the factor entered: runs', S.run(ped([72], { width: 5, clear: 7, mpf: true, dfVeh: 0.6 }, { girder: 'exterior' })).llc.ped.veh, 'H5'); }
  for (const [lbl, f] of [['skew +10', m => { m.df.skew = 10; }], ['skew −10', m => { m.df.skew = -10; }], ['roadway 50 ft (NL/Nb = 2)', m => { m.df.roadway = 50; }], ['partial top lateral bracing', m => { m.tub.lateral = 'partial'; }]]) {
    const m = fixture('slg-tub5.json'); f(m); is('tub ' + lbl + ': outside the method scope', S.run(m).tub.scope.ok, false);
  }
});

// ---------- Concrete Line Girder ----------
guard('Concrete Line Girder', () => {
  const P = load('concrete-line-girder').PPCHECK;
  { const IL = Float64Array.from({ length: 201 }, (_, j) => { const x = j * 0.5; return x <= 50 ? x / 2 : (100 - x) / 2; });
    near('concrete LL: IL-120 + lane at midspan, 100 ft span, k-ft', P.hl93(IL, 0.5, 0.33, false, true).max, 2088 * 1.33 + 800, 1e-6, 'IL-120 2088 k-ft (brute force) x 1.33 + lane');
    near('concrete LL: HL-93 alone, k-ft', P.hl93(IL, 0.5, 0.33, false, false).max, 1520 * 1.33 + 800, 1e-6);
    near('concrete LL deflection: IL-120 alone governs over 25% + lane', P.deflTruck(IL, 0.5, 0, true), 2088, 1e-6, 'unit influence line'); }
  // LFD Vci with the shear concurrent with Mmax: TxDOT A.1 with weak stirrups at 0.39-0.45L
  { const m = clgEngineModel(fixture('clg-tx41.json'));
    m.stirrups = [{ from: 0, to: 0.39, Av: 0.5, s: 22 }, { from: 0.39, to: 0.45, Av: 0.27, s: 22 }, { from: 0.45, to: 1, Av: 0.5, s: 22 }];
    const r = P.run(m), q = r.shear.reduce((a, b) => (Math.abs(b.x - 43.4332) < Math.abs(a.x - 43.4332) ? b : a));
    near('LFD Vci, modified TxDOT A.1 at 43.43 ft, ratio', q.ratio, 1.0235, 0.002, 'independent influence line');
    near('LFD Vci, modified TxDOT A.1, inventory shear RF', r.rating.summary.find(s => /hear/.test(s.lim)).inv.inv, 0.9693, 0.002, 'independent influence line'); }
  { const r = P.run(clgEngineModel(fixture('clg-tx41.json')));
    near('TxDOT A.1 inventory RF (unchanged by the Vci fix)', r.rating.inventory.inv, 0.9994, 0.0005, 'app value, governed by end shear'); }
  // LRFD simplified procedure: Vi from the HL-93 position that gives Mmax; simple span 120 ft
  { const m = clgEngineModel(fixture('clg-il63.json')); m.opts = Object.assign({}, m.opts, { shearMethod: 'simplified' });
    const r = P.run(m), at = x => r.shear.find(q => Math.abs(q.x - x) < 1e-6);
    near('LRFD simplified, 120 ft span at 36 ft, concurrent / envelope LL shear', at(36).simp.VLc / at(36).VLLp, 0.9559, 0.002, 'independent, axle positions at 0.01 ft');
    near('LRFD simplified, 120 ft span at 48 ft, concurrent / envelope LL shear', at(48).simp.VLc / at(48).VLLp, 0.7954, 0.002, 'independent, axle positions at 0.01 ft');
    is('LRFD simplified, 120 ft span at 48 ft: Vci governs', at(48).simp.Vci < at(48).simp.Vcw, true); }
  // simplified procedure, negative moment: the deck top is the tension face, Mcre = 0.20√f′c,deck · I/(n(hc − yb))
  { const m = clgEngineModel(fixture('clg-dg34.json')); m.opts = Object.assign({}, m.opts, { shearMethod: 'simplified' });
    const r = P.run(m), c = r.section.comp, q = r.shear.reduce((a, b) => (Math.abs(b.x - 151.28) < Math.abs(a.x - 151.28) ? b : a));
    is('LRFD simplified, 2-span dg34 at 151.28 ft: negative moment governs', q.useNeg, true);
    near('LRFD simplified, dg34 at 151.28 ft: Mcre at the deck top, k-ft', q.simp.Mcre, 0.2 * Math.sqrt(m.deck.fc) * c.I / (c.hc - c.yb) / c.n / 12, 0.5, 'hand calculation');
    near('LRFD simplified, dg34 at 151.28 ft: Mcre, k-ft', q.simp.Mcre, 1730, 2, 'app value'); }
  // concurrent shear uses the permanent-load factors of the maximum-moment combination (DC1 opposes the pier moment: 0.90)
  { const m = clgEngineModel(fixture('clg-dg34.json')); m.opts = Object.assign({}, m.opts, { shearMethod: 'simplified' }); m.stirrups = [{ from: 0, to: 1, Av: 0.52, s: 12 }];
    const r = P.run(m), q = r.shear.reduce((a, b) => (Math.abs(b.x - 151.28) < Math.abs(a.x - 151.28) ? b : a));
    const g = (M, gx, gn) => (Math.sign(M) === -1 ? gx : gn), hand = Math.abs(g(q.MDC1, 1.25, 0.9) * q.VDC1 + g(q.MDC2, 1.25, 0.9) * q.VDC2 + g(q.MDW, 1.5, 0.65) * q.VDW + 1.75 * q.simp.VLc);
    near('LRFD simplified, dg34 pier, 0.52 in.² at 12 in.: Vu,M with the moment-combination factors, k', q.simp.VuM, Math.min(hand, q.Vu), 0.01, 'hand combination');
    near('LRFD simplified, dg34 pier, 0.52 in.² at 12 in.: shear ratio', q.ratio, 1.025, 0.002, 'GPT round 4');
    near('LRFD simplified, dg34 pier, 0.52 in.² at 12 in.: local inventory shear RF', r.rating.rows.filter(x => /hear/.test(x.lim) && Math.abs(x.x - q.x) < 1e-6)[0].inv, 0.946, 0.002, 'GPT round 4'); }
  // pedestrian deflection: the largest deflection in the span, not only at midspan (40 + 120 ft)
  { const m = clgEngineModel(fixture('clg-dg34.json')); m.spans = [40, 120]; m.live = Object.assign({}, m.live, { design: 'ped', ped: { width: 8, clear: 12, mpf: true } });
    const r = P.run(m), d = r.deflection.find(q => q.span === 2);
    near('pedestrian 40 + 120 ft: location of the largest deflection, ft', d.x, 106, 1.3, 'independent: 5.9 ft past midspan');
    is('pedestrian: the verdict lists the checks not made', Array.isArray(r.pedOpen) && r.pedOpen.length === 3, true); }
  // less than the minimum stirrups: the simplified procedure does not apply; general procedure with 5.7.3.4.2-2
  { const m = clgEngineModel(fixture('clg-il63.json')); m.opts = Object.assign({}, m.opts, { shearMethod: 'simplified' });
    m.stirrups = [{ from: 0, to: 0.1, Av: 0.62, s: 6 }, { from: 0.1, to: 0.35, Av: 0.62, s: 12 }, { from: 0.35, to: 0.45, Av: 0.18, s: 18 }, { from: 0.45, to: 0.9, Av: 0.62, s: 12 }, { from: 0.9, to: 1, Av: 0.62, s: 6 }];
    const r = P.run(m), q = r.shear.find(q => Math.abs(q.x - 48) < 1e-6);
    is('below minimum stirrups at 48 ft (0.180 < 0.193 in.²): simplified procedure not used', q.method, 'general');
    near('below minimum stirrups: β = 4.8/(1 + 750εs) · 51/(39 + sxe)', q.beta, 4.8 / (1 + 750 * q.es) * 51 / (39 + q.sxe), 1e-9, '5.7.3.4.2-2');
    near('below minimum stirrups: sxe = dv (ag 0.75 in.), 12 to 80 in.', q.sxe, Math.min(Math.max(q.dv, 12), 80), 1e-9, '5.7.3.4.2-5');
    is('below minimum stirrups: shear rating below 1.0', r.rating.summary.find(s => /hear/.test(s.lim)).inv.inv < 1, true); }
  // Iowa bulb tees in several spans: every span is its own simple-span beam, CL bearing to CL bearing, with its own standard beam
  { const D = load('concrete-line-girder').PPCDATA;
    const one = (name, L, o) => { const sb = D.iowa[name]; const m = Object.assign({}, clgEngineModel(fixture('clg-ia100.json')), { shape: 'BTB', S: 8, nBeams: 6, roadway: 43.834, skew: 0, spans: [L], beam: { fc: sb.fc, fci: sb.fci }, pattern: { name, table: 'Iowa' }, pierBrg: 1,
      neg: { topStd: { n: 9, size: 5 }, botStd: { n: 7, size: 5 }, topAdd: { n: 8, size: 8 }, botAdd: { n: 10, size: 8 }, cutoff: null } }, o || {}); delete m.stirrups; return m; };
    const beams = ['BTB80', 'BTB100', 'BTB65'], L = [80, 100, 65], line = o => one('BTB100', 100, Object.assign({ spans: [81, 102, 66], continuous: true, spanBeams: beams }, o));
    const r = P.run(line()), by = r.bySpan;
    is('Iowa three spans: a result for each span', by.map(q => q.beamName + ' ' + q.spans[0]).join(', '), 'BTB80 80, BTB100 100, BTB65 65');
    near('Iowa interior span: beam length, bearing span + 2 × 8 in.', by[1].beams[0].Lb, 100 + 2 * 0.6667, 1e-6, 'standard sheet detail');
    const d = by.map((q, i) => { const s = P.run(one(beams[i], L[i])); return Math.max(...s.checks.filter(c => c.id !== 'defl').map(c => Math.abs(c.ratio - q.checks.find(x => x.id === c.id).ratio))); });
    near('Iowa three spans: largest difference from three separate single-span runs', Math.max(...d), 0, 1e-9, 'BDM 5.4.1.4.1.1: simple spans');
    is('Iowa three spans: the result returned is the span with the highest ratio', r.spanNo, by.reduce((a, q) => (q.worst.ratio > a.worst.ratio + 1e-9 ? q : a)).spanNo);
    is('Iowa: the release check is not called lifting', r.checks.find(c => c.id === 'release').label, 'Release stresses');
    is('Illinois: the release check is still at the lifting points', P.run(clgEngineModel(fixture('clg-il63.json'))).checks.find(c => c.id === 'release').label, 'Release / lifting stresses');
    { const q = by[1].release[by[1].release.length - 1], t = q.tr;
      near('Iowa release table: the force and eccentricity shown give the bottom stress shown', q.F / t.A + q.F * q.e / t.Sb - q.M * 12 / t.Sb, q.fb, 1e-9, 'P/A + Pe/S − M/S on the transformed section'); }
    const N = by[1].negPois, at = N.find(q => q.MDW < 0 && Math.abs(q.xBridge - 81) > 1);
    near('Iowa deck steel: Mu beside the pier from DC2, DW and live load only', at.MuN, 1.25 * at.MDC2 + 1.5 * at.MDW + 1.75 * at.MLLn, 1e-6, 'BDM 5.4.1.4.1.7');
    near('Iowa deck steel, cut-off blank: the added bars end at the eighth point, first point past them, ft from the pier', N.find(q => q.past).xBridge - 81, 102 / 8 + 0.02, 1e-6, 'BDM 5.4.1.4.1.7 (4)');
    is('Iowa deck steel, cut-off blank: an excess past the eighth points is reported', r.warn.some(w => /^Deck steel past the eighth points/.test(w)) && !!by[2].negPast, true);
    { const q = P.run(line({ neg: Object.assign({}, line().neg, { cutoff: 8 }) }));
      is('Iowa deck steel, cut-off entered: checked on both sides of it', q.bySpan[2].checks.find(c => c.id === 'negflex').ratio > 1 && !q.warn.some(w => /^Deck steel past/.test(w)), true); }
    is('Iowa: no beam-length or cross-section warning for the matching beams', r.warn.filter(w => /is detailed for a|does not close/.test(w)).length, 0);
    { const q = P.run(line({ spanBeams: null, nBeams: 5 }));
      is('Iowa: the longest beam in the shorter spans is pointed out', q.warn.filter(w => /BTB100 is detailed for a 100 ft span/.test(w)).map(w => w.slice(0, 6)).join(), 'Span 1,Span 3');
      is('Iowa: a cross section that does not close is pointed out', q.warn.some(w => /^The cross section does not close/.test(w)), true); }
    let msg = ''; try { P.run(line({ spanBeams: ['BTC80', '', ''] })); } catch (e) { msg = e.message; }
    is('Iowa: a beam of another section is refused', msg, 'Span 1: standard beam BTC80 is not a BTB beam.'); }
  // deck bars cut off short of the inflection point: a point just past the cut-off, where the full-length bars are alone
  { const m = clgEngineModel(fixture('clg-dg34.json')); m.neg = Object.assign({}, m.neg, { cutoff: 20 });
    const r = P.run(m), q = r.pois.find(p => p.tags.includes('deck bar cut-off'));
    near('deck bar cut-off: a point just past it, ft from the pier', Math.abs(q.x - m.spans[0]), 20.02, 1e-6, 'geometry');
    near('deck bar cut-off: only the full-length bars there, in.²', q.As.As, m.neg.AsTop + m.neg.AsBot, 1e-9, 'input'); }
  // deck steel over the piers as bars: number and size per beam spacing, standard and additional, top and bottom
  { const m = clgEngineModel(fixture('clg-dg34.json')), old = P.run(m), eq = P.negToBars(m.neg), r = P.run(Object.assign({}, m, { neg: eq }));
    is('deck bars: the design-guide areas read as bars', ['topStd', 'botStd', 'topAdd', 'botAdd'].map(k => eq[k].n + '-#' + eq[k].size).join(', '), '7-#8, 7-#8, 7-#8, 6-#8');
    near('deck bars: the same results as the areas, largest check difference', Math.max(...r.checks.map((c, i) => Math.abs(c.ratio - old.checks[i].ratio))), 0, 1e-9, 'same bars');
    const neg = { topStd: { n: 9, size: 5 }, botStd: { n: 7, size: 5 }, topAdd: { n: 8, size: 8 }, botAdd: { n: 10, size: 8 }, cutoff: 20 }, q = P.run(Object.assign({}, m, { neg }));
    const h = q.shapeData.h, t = m.deck.t, yt = D => h + t - 2.25 - 0.625 - D / 2, yb = D => h + 1 + 0.625 + D / 2, at = q.pois.find(p => Math.abs(p.x - m.spans[0]) < 1e-6).As, past = q.pois.find(p => p.tags.includes('deck bar cut-off')).As;
    near('deck bars: top area at the pier, 9-#5 + 8-#8, in.²', at.At, 9 * 0.31 + 8 * 0.79, 1e-9, 'bar areas');
    near('deck bars: bottom area at the pier, 7-#5 + 10-#8, in.²', at.Ab, 7 * 0.31 + 10 * 0.79, 1e-9, 'bar areas');
    near('deck bars: d_s with each group at its own depth, in.', at.ds, (2.79 * yt(0.625) + 6.32 * yt(1) + 2.17 * yb(0.625) + 7.9 * yb(1)) / 19.18, 1e-9, 'hand centroid');
    near('deck bars: past the cut-off only the standard bars, in.²', past.As, 2.79 + 2.17, 1e-9, 'bar areas');
    near('deck bars: top bar spacing left blank = S / top bars at the pier, in.', q.pierChecks[0].sProv, m.S * 12 / 17, 1e-9, 'geometry');
    is('deck bars: areas of mixed sizes read as bars', (e => ['topStd', 'botStd', 'topAdd', 'botAdd'].map(k => e[k].n + '-#' + e[k].size).join(', '))(P.negToBars({ AsTop: 2.79, AsBot: 2.17, AsTopCut: 6.32, AsBotCut: 7.9, bar: 1 })), '9-#5, 7-#5, 8-#8, 10-#8');
    let msg = ''; try { P.run(Object.assign({}, m, { neg: Object.assign({}, neg, { topAdd: { n: 8, size: 14 } }) })); } catch (e) { msg = e.message; }
    is('deck bars: a size outside #3 to #11 is refused', msg, 'Top additional longitudinal deck bars: the size must be #3 to #11.'); }
});

// ---------- Concrete Slab Bridge ----------
guard('Concrete Slab Bridge', () => {
  const S = load('concrete-slab-bridge').SlabCheck, F = S.flexure(1.58, 8.5, 4, 100, 12);
  near('slab Grade 100, compression controlled: φMn, k-ft/ft', F.Mr, 60.611, 0.01, 'strain compatibility');
  near('slab Grade 100: steel stress, ksi', F.fs, 91.125, 0.01, 'strain compatibility');
  near('slab Grade 100: φ', F.phi, 0.75, 1e-9, 'εt 0.00314 < εcl 0.004');
  const G = S.flexure(0.62, 8.5, 4, 60, 12);
  near('slab Grade 60, tension controlled: φ', G.phi, 0.9, 1e-9);
  { const IL = Float64Array.from({ length: 201 }, (_, j) => { const x = j * 0.5; return x <= 50 ? x / 2 : (100 - x) / 2; });
    const a = S.hl93Parts(IL, 0.5, false, false), b = S.hl93Parts(IL, 0.5, false, true);
    near('slab LL: IL-120 truck at midspan, 100 ft span, k-ft', b.vehP, 2088, 1e-6, 'brute force');
    near('slab LL: HL-93 truck alone, k-ft', a.vehP, 1520, 1e-6);
    // whole slab runs with and without IL-120: the example bridge's live-load moments can only grow
    const EX = load('concrete-slab-bridge').SLAB_EXAMPLES || {}, k0 = Object.keys(EX)[0];
    if (k0) { const m0 = structuredClone(EX[k0].model || EX[k0]), r0 = S.run(m0), r1 = S.run(Object.assign(structuredClone(m0), { il120: '1' }));
      const mx = r => Math.max(...r.pts.map(p => p.LLp ? p.LLp.int : 0));
      is('slab run with IL-120: interior LL+IM moment does not drop', mx(r1) >= mx(r0) - 1e-9, true); } }
});

// ---------- Just Live Load ----------
guard('Just Live Load', () => {
  const E = load('just-live-load', true).module.exports;
  for (const neglect of [true, false]) {
    const r = E.analyze({ spans: [70, 70], segments: [{ len: 140, E: 29000, I1: 50000, I2: '' }], divisions: 10, segPts: false, extraPts: '68.25',
      options: { step: 0.25, varInc: 1, neglectDesign: neglect, neglectPermit: false, hl93: { on: true, im: 33, lane: 0.64, dual: 'spec', fatigue: true, imFat: 15, dfM: 1, dfV: 1 }, hs: { on: false }, legal: { on: false }, permits: [] } });
    const f = r.families.find(q => q.id === 'fat'), k = r.model.resp.findIndex(q => JSON.stringify(q).includes('68.25'));
    near('fatigue moment range at 68.25 ft, 70-70 ft, axle neglect ' + (neglect ? 'on' : 'off'), f.max[k] - f.min[k], 408.98, 0.05, 'independent two-span influence line');
  }
  // Illinois Tollway IL-120 truck on a 100 ft simple span: moment at midspan by brute force over every position
  const IL = { w: [12, 24, 24, 20, 20, 20], s: [0, 10, 14, 36, 40, 44] }, ilM = x => (x < 0 || x > 100) ? 0 : x <= 50 ? x / 2 : (100 - x) / 2;
  let best = 0; for (let p = -50; p <= 150; p += 0.25) for (const d of [1, -1]) best = Math.max(best, IL.w.reduce((a, w, i) => a + w * ilM(p - d * IL.s[i]), 0));
  const r1 = E.analyze({ spans: [100], segments: [{ len: 100, E: 29000, I1: 50000, I2: '' }], divisions: 10, segPts: false, extraPts: '',
    options: { step: 0.25, varInc: 1, neglectDesign: true, neglectPermit: false, hl93: { on: true, im: 33, lane: 0.64, dual: 'spec', il120: true, fatigue: false, dfM: 1, dfV: 1 }, hs: { on: false }, legal: { on: false }, permits: [] } });
  const h = r1.families.find(q => q.id === 'hl93'), km = r1.model.resp.findIndex(q => q.type === 'M' && Math.abs(r1.model.sections[q.sec].x - 50) < 1e-6);
  near('IL-120 truck moment at midspan, 100 ft span, k-ft', h.detail[km].ilMax, best, 1e-6, 'brute force: ' + best.toFixed(2));
  near('HL-93 with IL-120: midspan moment, k-ft', h.max[km], Math.max(best, h.detail[km].truckMax, h.detail[km].tandemMax) * 1.33 + 0.64 * 1250, 1e-6, 'IL-120 governs: 1.33 x truck + 0.64 x 1250');
  is('HL-93 with IL-120: IL-120 + Lane controls at midspan', h.detail[km].ctrlMax, 'IL-120 + Lane');
});

// ---------- Steel 2D Grillage (framing) ----------
guard('Steel 2D Grillage', () => {
  const G = load('steel-2d-grillage').G2D;
  // NSBA Steel Bridge Design Handbook, Design Example 4 (2025): 160-210-160 ft on R = 700 ft at the centerline, four girders
  // at 11 ft, radial supports, cross-frames at 20 ft (end spans) and 19.09 ft (center span) along the centerline
  const E4 = { mode: 'concentric', concentric: { R: 700, turn: 'L', nG: 4, spacing: 11, spans: [160, 210, 160], skews: [0, 0, 0, 0], ext: 1, crossframes: { spacing: 20 } } };
  const F = G.build(E4), g1 = F.girders.find(g => g.id === 'G1'), g4 = F.girders.find(g => g.id === 'G4');
  is('E4 framing: no errors', F.errors.length, 0);
  near('E4 G1 (inside) end span, ft', g1.spans[0].L, 160 * 683.5 / 700, 0.01, 'arc length; E4 Table 1: 156.23');
  near('E4 G1 center span, ft', g1.spans[1].L, 210 * 683.5 / 700, 0.01, 'E4 Table 1: 205.05');
  near('E4 G4 (outside) center span, ft', g4.spans[1].L, 214.95, 0.01, 'E4 Article 4.3');
  near('E4 G4 radius, ft', g4.spans[1].R, 716.5, 0.05, '700 + 1.5 × 11');
  const perBay = [1, 2, 3].map(b => F.crossframes.filter(x => x.bay === b && x.tag === 'intermediate').length);
  is('E4 intermediate cross-frames per bay (7 + 10 + 7 from 8, 11, 8 panels)', perBay.join(','), '24,24,24');
  is('E4 support cross-frames', F.crossframes.filter(x => x.tag === 'support').length, 12);
  near('E4 cross-frames radial: largest angle from normal, deg', Math.max(...F.crossframes.map(x => Math.max(Math.abs(x.angA), Math.abs(x.angB)))), 0, 0.01);
  near('E4 bearings radial: largest skew, deg', Math.max(...F.girders.flatMap(g => g.brg.map(b => Math.abs(b.skew)))), 0, 0.01);
  near('E4 G4 largest unbraced length, ft', g4.LbMax, 163.77 / 8, 0.02, 'end span / 8 panels');
  // DXF out (inches) and back in: same spans and cross-frames
  const F2 = G.build(G.dxfToModel(G.readDXF(G.toDXF(F, { units: 'in' })), { 'G2D-GIRDER': 'girder', 'G2D-SUPPORT': 'support', 'G2D-XFRAME': 'crossframe' }, {}));
  near('DXF round trip: largest span difference, ft', Math.max(...F2.girders.flatMap((g, i) => g.spans.map((s, j) => Math.abs(s.L - F.girders[i].spans[j].L)))), 0, 0.001);
  is('DXF round trip: cross-frames', F2.crossframes.length, F.crossframes.length);
  // back-check 03-6: girder pieces are joined by looking up the ends near each chain end, not by scanning every piece:
  // 3000 one-foot pieces of one girder in scrambled order and directions join into one line, and 3000 apart stay apart
  { const seg = (x0, y, flip) => ({ layer: 'G', pts: flip ? [[x0 + 1, y], [x0, y]] : [[x0, y], [x0 + 1, y]] });
    const order = Array.from({ length: 3000 }, (_, i) => (i * 7919) % 3000), t0 = Date.now();
    const one = G.dxfToModel({ units: 2, entities: [...order.map(i => seg(i, 0, i % 2)), seg(0, 12, 0), { layer: 'S', pts: [[0.5, -5], [0.5, 20]] }, { layer: 'S', pts: [[5999.5, -5], [5999.5, 20]] }] }, { G: 'girder', S: 'support' }, {});
    const apart = G.dxfToModel({ units: 2, entities: [...Array.from({ length: 3000 }, (_, i) => seg(2 * i, 0, 0)), { layer: 'S', pts: [[0.5, -5], [0.5, 20]] }, { layer: 'S', pts: [[5999.5, -5], [5999.5, 20]] }] }, { G: 'girder', S: 'support' }, {});
    is('DXF joining: 3000 scrambled pieces of one girder become one line of 3001 points', one.girders.map(g => g.pts.length).sort((a, b) => b - a).join(), '3001,2');
    is('DXF joining: and its ends are the girder ends', [one.girders.find(g => g.pts.length > 2)].map(g => [g.pts[0][0], g.pts[g.pts.length - 1][0]].sort((a, b) => a - b).join())[0], '0,3000');
    is('DXF joining: 3000 pieces that do not meet stay 3000 girders', apart.girders.length, 3000);
    is('DXF joining: both in well under two seconds', Date.now() - t0 < 2000, true); }
  // 60° skew, straight: bearings read 60°, cross-frames normal to the girders and staggered, unbraced length within the spacing
  const S = G.build({ mode: 'concentric', concentric: { R: 0, nG: 4, spacing: 10, spans: [120, 120], skews: [60, 60, 60], ext: 1, crossframes: { spacing: 20 } } });
  near('60° skew: bearing skew, deg', S.girders[0].brg[1].skew, 60, 1e-6);
  near('60° skew: cross-frames normal to girders, deg', Math.max(...S.crossframes.filter(x => x.tag === 'intermediate').map(x => Math.abs(x.angA))), 0, 0.01, 'AASHTO 6.7.4.2');
  is('60° skew: unbraced lengths within 20 ft', Math.max(...S.girders.map(g => g.LbMax)) <= 20 + 1e-6, true);
  // a 4-span curved unit from an MDX girder system run (geometry only): G1 inside at R = 3128.25 ft, 4 girders at 12.5 ft,
  // radial supports, cross-frames at MDX's brace spacings along G1. MDX's grid reports these girder span lengths
  const k = 3147 / 3128.25, BR = [10, 20, 25, 25, 20, 20, 15, 15, 28.4968, 15, 15, 20, 20, 20, 20, 20, 20, 15, 15, 29.4455, 15, 15, 20, 21, 25, 25, 21, 20, 15, 15, 27.8929, 15, 15, 20, 25, 25, 22, 20];
  const M4 = G.build({ mode: 'concentric', concentric: { R: 3147, turn: 'L', nG: 4, spacing: 12.5, spans: [163.4968, 209.4455, 219.8929, 166.9693].map(v => v * k), skews: [0, 0, 0, 0, 0], ext: 1, crossframes: { atRef: { girder: 'G1', spacing: BR } } } });
  const mdxSpans = { G1: [163.497, 209.445, 219.893, 166.969], G2: [164.150, 210.282, 220.772, 167.636], G3: [164.803, 211.119, 221.650, 168.303], G4: [165.457, 211.956, 222.529, 168.971] };
  near('MDX system run: largest girder span difference from MDX, ft', Math.max(...M4.girders.flatMap(g => g.spans.map((s, j) => Math.abs(s.L - mdxSpans[g.id][j])))), 0, 0.002, 'GSA.OUT Girder Span Lengths');
  is('MDX system run: cross-frames per bay (38 at the brace spacings + 5 on supports)', [1, 2, 3].map(b => M4.crossframes.filter(x => x.bay === b).length).join(), '43,43,43');
  is('MDX system run: G1 brace points, ft', M4.crossframes.filter(x => x.bay === 1 && x.tag === 'intermediate').slice(0, 9).map(x => +(x.uA - 1).toFixed(2)).join(), '10,30,55,80,100,120,135,150,178.5');
  near('MDX system run: G4 largest unbraced length, ft', M4.girders[3].LbMax, 25 * 3165.75 / 3128.25, 0.01, '25 ft on G1, radial');
  // widening with an interior partial-length girder: G1-G3 parallel, G5 and G6 fan out, and G4 starts on diaphragm D1
  // (spanning G3 to G5) where that bay reaches 12 ft, then runs continuous over the pier
  const W = G.build({ mode: 'alignment', ext: 1, alignment: { sta0: 1000, x0: 0, y0: 0, dir0: 0, elements: [{ type: 'line', L: 300 }] },
    girders: [{ id: 'G1', offsets: [[1000, -18]] }, { id: 'G2', offsets: [[1000, -9]] }, { id: 'G3', offsets: [[1000, 0]] }, { id: 'G4', offsets: [[1100, 6], [1300, 9]], startOn: 'D1' }, { id: 'G5', offsets: [[1000, 9], [1300, 18]] }, { id: 'G6', offsets: [[1000, 18], [1300, 27]] }],
    supports: [{ id: 'Abut 1', sta: 1000, skew: 0, kind: 'abutment' }, { id: 'Pier 1', sta: 1150, skew: 0 }, { id: 'Abut 2', sta: 1300, skew: 0, kind: 'abutment' }],
    diaphragms: [{ id: 'D1', sta: 1100, skew: 0, from: 'G3', to: 'G5' }], crossframes: { spacing: 20 } });
  const g4w = W.girders.find(g => g.id === 'G4'), xs = (a, b, tag) => W.crossframes.filter(x => x.gA === a && x.gB === b && x.tag === tag).map(x => +(x.pA[0] + 1000).toFixed(2));
  is('partial girder: no errors', W.errors.length, 0);
  is('partial girder: G4 starts on D1', g4w.startKind + ' ' + g4w.startOn, 'member D1');
  near('partial girder: G4 first span, D1 to Pier 1, ft', g4w.spans[0].L, Math.hypot(50, 0.75), 0.01, 'offset 6 to 6.75 ft over 50 ft');
  is('partial girder: D1 frames G3-G4 and G4-G5', W.members.map(m => m.gA + '-' + m.gB).join(), 'G3-G4,G4-G5');
  is('partial girder: G3-G5 bay braced ahead of D1', xs('G3', 'G5', 'intermediate').join(), '1018.75,1037.5,1056.25,1075,1093.75');
  is('partial girder: G4 bays on the same panel lines as G1-G2', xs('G4', 'G5', 'intermediate').join(), xs('G1', 'G2', 'intermediate').filter(v => v > 1100).join());
  is('partial girder: G3-G5 support cross-frame at Abut 1', W.crossframes.filter(x => x.gA === 'G3' && x.gB === 'G5' && x.tag === 'support').length, 1);
});

// ---------- Steel 2D Grillage: grid solver (phase 2) ----------
guard('Steel 2D Grillage solver', () => {
  const G = load('steel-2d-grillage').G2D;
  const sec = G.plate({ D: 60, tw: 0.5, bt: 16, tt: 1, bb: 18, tb: 1.25 });
  // two straight girders, two equal 100 ft spans, 2 k/ft on each: a continuous beam each (3wL/8, 10wL/8, -wL^2/8, 9wL^2/128)
  const F2 = G.build({ mode: 'concentric', concentric: { R: 0, nG: 2, spacing: 10, spans: [100, 100], skews: [0, 0, 0], ext: 0, crossframes: { spacing: 20 } } });
  const r2 = G.solve(G.model(F2, { props: () => sec, brace: { I: 1000, J: 5, e: 0 }, warping: true, h: 5 }), 'nc', { line: () => 2 });
  is('grid: two-span reactions, kip', r2.reac.filter(x => x.g === 'G1').map(x => +x.R.toFixed(3)).join(), '75,250,75');
  near('grid: pier moment, kip-ft', G.at(r2, 'G1', 100).M, -2500, 0.01, '-wL^2/8');
  near('grid: moment at 0.375 L, kip-ft', G.at(r2, 'G1', 37.5).M, 1406.25, 0.01, '9wL^2/128');
  // curved girder, R = 300 ft, 150 ft arc, w = 0 and twist = 0 at both ends, 2 k/ft (St. Venant): midspan moment and end torque
  // from an independent flexibility solution on the circle: 5775.3 kip-ft and 961.6 kip-ft
  const Fc = G.build({ mode: 'concentric', concentric: { R: 305, turn: 'L', nG: 2, spacing: 10, spans: [150 * 305 / 300], skews: [0, 0], ext: 0, crossframes: { auto: false, atSupports: false } } });
  const rc = G.solve(G.model(Fc, { props: () => sec, brace: { I: 1, J: 1, e: 0 }, warping: false, h: 1, twistAtBearings: true }), 'nc', { line: () => 2 });
  near('grid: curved girder midspan moment, kip-ft', G.at(rc, 'G1', 75).M, 5775.3, 2, 'flexibility solution 5775.3');
  near('grid: curved girder end torque, kip-ft', Math.abs(G.at(rc, 'G1', 0.01).T), 961.6, 1.5, 'flexibility solution 961.6');
  // custom cross-frame layout: bays with positions on both girders, or spacings from the last; support lines in either layout
  { const cc = (cf) => G.build({ mode: 'concentric', concentric: { R: 0, nG: 3, spacing: 8, spans: [100], skews: [10, 10], ext: 1, crossframes: cf } }).crossframes;
    const ab = cc({ auto: false, custom: [{ gA: 'G1', gB: 'G2', rel: false, rows: [{ a: 26, b: 24.59 }, { a: 49, b: '' }] }] });
    is('custom cross-frames: positions on both girders; a blank second takes the first', ab.filter(x => x.tag === 'custom').map(x => x.uA + '/' + +x.uB.toFixed(2)).join(' '), '26/24.59 49/49');
    is('custom cross-frames: support-line frames come with the custom layout', ab.filter(x => x.tag === 'support').length, 4);
    const rl = cc({ auto: false, custom: [{ gA: 'G2', gB: 'G3', rel: true, rows: [{ a: 26, b: 24.59, n: 1 }, { a: 23, b: '', n: 3 }] }] }).filter(x => x.tag === 'custom');
    is('custom cross-frames: spacing from the last, repeated; the skew offset carries along', rl.map(x => x.uA + '/' + +x.uB.toFixed(2)).join(' '), '26/24.59 49/47.59 72/70.59 95/93.59');
    const old = cc({ auto: false, add: [{ gA: 'G1', uA: 30, gB: 'G2', uB: 30 }, { gA: 'G1', uA: 1, gB: 'G2', uB: 1 }] });
    is('custom cross-frames: an earlier added list is read as custom; one on a bearing stands for the support frame', old.filter(x => x.gA === 'G1').map(x => x.tag + '@' + x.uA.toFixed(0)).join(' '), 'custom@1 custom@30 support@' + old.find(x => x.tag === 'support' && x.gA === 'G1' && x.uA > 50).uA.toFixed(0));
    is('custom cross-frames: off the girder is left out with a warning', (() => { const w = []; const F2 = G.build({ mode: 'concentric', concentric: { R: 0, nG: 2, spacing: 8, spans: [100], skews: [0, 0], ext: 1, crossframes: { auto: false, custom: [{ gA: 'G1', gB: 'G2', rows: [{ a: 150 }] }] } } }); return F2.crossframes.filter(x => x.tag === 'custom').length === 0 && F2.warnings.some(t => /off the girders/.test(t)); })(), true); }
  // section tables: a blank table serves every girder no other table names, wherever it sits in the list
  { const F3 = G.build({ mode: 'concentric', concentric: { R: 0, nG: 3, spacing: 8, spans: [100], skews: [0, 0], ext: 0, crossframes: {} } });
    const row = D => [{ L: '', D, tw: 0.5, bt: 16, tt: 1, bb: 16, tb: 1 }];
    const A3 = { sections: [{ girders: '', rows: row(60) }, { girders: 'G2', rows: row(48) }] }, S3 = G.analyze(F3, A3).S;
    is('section tables: blank serves the girders no table names, even listed first', ['G1', 'G2', 'G3'].map(g => S3.rowAt(g, 50).D).join(' '), '60 48 60'); }
  // warping torsion: fork-supported girder, 50 kip-ft torque at midspan: twist T/(2GJ)[L/2 - tanh(pL/2)/p], bimoment T tanh(pL/2)/(2p)
  const Fw = G.build({ mode: 'concentric', concentric: { R: 0, nG: 2, spacing: 10, spans: [100], skews: [0, 0], ext: 0, crossframes: { auto: false, atSupports: false } } });
  const mw = G.model(Fw, { props: () => sec, brace: { I: 1, J: 1, e: 0 }, warping: true, h: 5, twistAtBearings: true });
  const nd = mw.nodeAt('G1', 50), rw = G.solve(mw, 't', { moments: [{ node: nd, Mx: 50 }] });
  const GJ = 11200 * 144 * sec.J / 20736, ECw = 29000 * 144 * sec.Cw / 2985984, pp = Math.sqrt(GJ / ECw);
  near('grid: warping torsion, midspan twist, rad', rw.d[nd.dof + 1], 50 / (2 * GJ) * (50 - Math.tanh(pp * 50) / pp), 1e-5, 'closed form');
  near('grid: warping torsion, midspan bimoment, kip-ft^2', Math.abs(rw.gRes.find(e => e.g === 'G1' && Math.abs(e.ub - 50) < 1e-6).B2), 50 * Math.tanh(pp * 50) / (2 * pp), 0.1, 'closed form');
  // web shear deformation (Timoshenko): simple span, midspan point load, deflection PL^3/48EI + PL/4GAw
  const ms = G.model(Fw, { props: () => sec, brace: { I: 1, J: 1, e: 0 }, warping: true, h: 5, twistAtBearings: true, shear: true }), nm = ms.nodeAt('G1', 50);
  const rs = G.solve(ms, 't', { points: [{ node: nm, P: 100 }] }), EIs = 29000 * sec.I / 144, GAw = 11200 * sec.Aw;
  near('grid: shear deformation, midspan deflection, in.', -rs.d[nm.dof] * 12, (100 * 1200 ** 3 / (48 * 29000 * sec.I) + 100 * 1200 / (4 * GAw)), 1e-3, 'PL^3/48EI + PL/4GAw');
  // cross-frame truss condensation: rigid-body modes carry no force; very stiff diagonals bend as the chord couple
  const T = G.truss(12.5, { type: 'X', h: 68, e: 6, top: { A: 8.44 }, bot: { A: 8.44 }, diag: { A: 8.44 } });
  const mv = (K, v) => Math.max(...K.map(r => Math.abs(r.reduce((s, x, j) => s + x * v[j], 0))));
  near('truss: rigid translation and rotation, largest force', Math.max(mv(T.K4, [1, 0, 1, 0]), mv(T.K4, [0, 1e-3, -12.5e-3, 1e-3])), 0, 1e-8);
  const Tr = G.truss(12.5, { type: 'X', h: 68, e: 0, top: { A: 8.44 }, bot: { A: 8.44 }, diag: { A: 1e6 } }), k = Tr.K4, det = k[2][2] * k[3][3] - k[2][3] ** 2;
  near('truss: stiff diagonals bend as the chord couple, in^4', 12.5 / (29000 * 144 * (k[2][2] / det)) * 20736, 8.44 * 68 * 68 / 2, 1, 'A h^2 / 2');
});

// ---------- Steel 2D Grillage: cross-frame forces (phase 3) ----------
guard('Steel 2D Grillage cross-frames', () => {
  const G = load('steel-2d-grillage').G2D;
  const F = G.build({ mode: 'concentric', concentric: { R: 0, nG: 4, spacing: 10, spans: [120, 120], skews: [60, 60, 60], ext: 1, crossframes: { spacing: 20 } } });
  const A = { sections: [{ girders: '', rows: [{ L: 0, D: 54, tw: 0.5, bt: 16, tt: 1, bb: 18, tb: 1.5 }] }], deck: { ts: 8, wear: 0.5, haunch: 3.5, hw: 16, fc: 4, wc: 0.15, ohL: 3.5, ohR: 3.5, sip: 15, strips: true },
    loads: { steelExtra: 5, xfWeight: 0.8, dc2: [{ name: 'L', w: 0.4, to: 'left', at: 0.75 }, { name: 'R', w: 0.4, to: 'right', at: 0.75 }], dw: 25, dwEdge: 1.5 },
    crossframe: { model: 'truss', type: 'X', endType: 'X', h: 40, e: 0, zb: 1, top: { A: 4 }, bot: { A: 4 }, diag: { A: 4 }, Rnc: 0.65, Rc: 0.75, topChord: true, deckTie: true }, options: { warping: true, h: 2.5 } };
  const R = G.analyze(F, A), c = G.consistency(R);
  is('60° skew analysis: no errors', R.errs.length, 0);
  // cross-frame members as rolled shapes, and work points measured from the girder's flanges
  { const A1 = JSON.parse(JSON.stringify(A)); Object.assign(A1.crossframe, { top: { shape: 'L5X5X1/2' }, bot: { shape: 'L5X5X1/2' }, diag: { shape: 'L5X5X1/2' } });
    const A2 = JSON.parse(JSON.stringify(A)); Object.assign(A2.crossframe, { top: { A: 4.79 }, bot: { A: 4.79 }, diag: { A: 4.79 } });
    near('cross-frame shapes: L5X5X1/2 area, in²', G.memArea({ shape: 'L5X5X1/2' }), 4.79, 1e-9, 'AISC Shapes Database v16.0');
    near('cross-frame shapes: an angle\'s least radius of gyration rz, in.', G.memRmin({ shape: 'L5X5X1/2' }), 0.98, 1e-9, 'AISC Shapes Database v16.0');
    const m1 = G.analyze(F, A1).res.steel.bRes.find(b => b.kind === 'xf').members, m2 = G.analyze(F, A2).res.steel.bRes.find(b => b.kind === 'xf').members;
    near('cross-frame shapes: a frame of L5X5X1/2 = a frame of 4.79 in² members (largest difference, kip)', Math.max(...m1.map((m, j) => Math.abs(m.N - m2[j].N))), 0, 1e-9);
    const A3 = JSON.parse(JSON.stringify(A)); Object.assign(A3.crossframe, { h: '', zb: 4, zt: 5 }); const R3 = G.analyze(F, A3), T3 = R3.md.bEls.find(e => e.kind === 'xf').B.Tr;
    near('work points: depth between them = girder depth less the two distances (56.5 - 4 - 5), in.', Math.max(...T3.nodes.map(n => n[1])) * (Math.max(...T3.nodes.map(n => n[1])) < 10 ? 12 : 1), 47.5, 1e-6);
    const A4 = JSON.parse(JSON.stringify(A3)); A4.crossframe.end = { diag: { shape: '' }, top: { shape: '_A', A: 9 } }; const R4 = G.analyze(F, A4);
    const sup = R4.md.bEls.find(e => e.kind === 'xf' && e.src && e.src.tag === 'support'), int = R4.md.bEls.find(e => e.kind === 'xf' && !(e.src && e.src.tag === 'support'));
    const kOf = (el, nm) => el.B.Tr.mem.find(m => m.name.startsWith(nm)).k * el.B.Tr.mem.find(m => m.name.startsWith(nm)).l;
    near('end frames: an area typed in overrides (top chord EA ratio end / intermediate)', kOf(sup, 'top') / kOf(int, 'top'), 9 / 4, 1e-9);
    near('end frames: "same as intermediate" keeps the intermediate diagonal (EA ratio)', kOf(sup, 'diag') / kOf(int, 'diag'), 1, 1e-9);
    // stiffness factor R by member type (AASHTO 4.6.3.3.4c), and Rnc / Rc entered as an override for all members
    is('R by member type: angle, tee, channel, double angle, area (noncomposite / composite)', ['L5X5X1/2', 'WT6X20', 'C8X11.5'].map(x => G.memR({ shape: x }, false) + '/' + G.memR({ shape: x }, true)).concat([G.memR({ shape: 'L5X5X1/2', double: true }, false), G.memR({ A: 5 }, false)]).join(' '), '0.65/0.75 0.65/0.75 1/1 1 1');
    is('R override: Rnc entered applies to every member', G.memRf({ shape: 'C8X11.5' }, false, { Rnc: 0.8, Rc: '' }) + ' ' + G.memRf({ shape: 'L5X5X1/2' }, true, { Rnc: 0.8, Rc: '' }), '0.8 0.75');
    { const B1 = JSON.parse(JSON.stringify(A1)); B1.crossframe.Rnc = ''; B1.crossframe.Rc = ''; const B2 = JSON.parse(JSON.stringify(A1)); B2.crossframe.Rnc = 0.65; B2.crossframe.Rc = 0.75;
      const r1 = G.analyze(F, B1), r2 = G.analyze(F, B2), d = st => Math.max(...r1.res[st].bRes.filter(b => b.kind === 'xf').flatMap((b, k) => b.members.map((m, j) => Math.abs(m.N - r2.res[st].bRes.filter(x => x.kind === 'xf')[k].members[j].N))));
      near('R by member type: an all-angle frame left blank = 0.65 / 0.75 entered (largest difference, steel and DC2, kip)', Math.max(d('steel'), d('dc2')), 0, 1e-9); }
    // member resistance, AASHTO LRFD 10th edition
    { const s = G.memSection({ shape: 'L5X5X1/2' }), c = G.memCompression(s, 120, 50), KLr = 72 + 0.75 * 120 / 1.53, Fe = Math.PI ** 2 * 29000 / KLr ** 2;
      near('single angle compression (6.9.4.4): L5X5X1/2, 10 ft, connected by one leg: Pn, kip', c.Pn, 0.877 * Fe * 4.79, 1e-6, 'KL/r = 72 + 0.75 (120 / 1.53) = 130.8; Fe = 16.7 ksi; Pn = 0.877 Fe Ag = 70.3');
      near('single angle tension (6.8.2): L5X5X1/2, 3 bolts 7/8 in.: Pr, kip', G.memTension(s, { Fy: 50, Fu: 65, db: 0.875, n: 3 }).Pr, 0.8 * 65 * (4.79 - 1 * 0.5) * 0.6, 1e-9, 'fracture: 0.80 Fu An U, An = 4.79 - 1.0 (0.5), U = 0.60');
      near('single angle tension: 4 bolts in a line, U', G.memTension(s, { Fy: 50, Fu: 65, db: 0.875, n: 4 }).U, 0.8, 1e-12, 'Table 6.8.2.2-1 case 8');
      const d2 = G.memSection({ shape: 'L5X5X1/2', double: true, gap: 0.375 });
      near('double angle 2L5X5X1/2, 3/8 in. apart: ry, in.', d2.ry, 2.22, 0.01, 'AISC Manual double-angle properties');
      near('double angle: area = two angles, in²', d2.A, 9.58, 1e-9);
      const w = G.memSection({ shape: 'WT6X20' }), cw = G.memCompression(w, 120, 50), Fey = Math.PI ** 2 * 29000 / (120 / w.ry) ** 2, Fex = Math.PI ** 2 * 29000 / (120 / w.rx) ** 2;
      is('tee compression: flexural-torsional buckling never above flexural buckling about the axis of symmetry', cw.Fcr <= (50 / Math.min(Fex, Fey) <= 2.25 ? Math.pow(0.658, 50 / Math.min(Fex, Fey)) * 50 : 0.877 * Math.min(Fex, Fey)) + 1e-9, true);
      const thin = G.memCompression(G.memSection({ shape: 'L8X8X1/2' }), 60, 50);
      is('slender legs (b/t 16 > 0.45 sqrt(E/Fy)): effective area below the gross area', thin.Ae < 7.75 && thin.Ae > 6, true); }
    { const XD = G.xfDesign(G.analyze(F, A1), null), r = XD.rows.find(x => /^diagonal/.test(x.member));
      is('design table: each member row carries its check (section, L/r, ratio)', !!(r.check && r.check.kind === 'L' && r.check.Lr > 0 && r.check.ratio > 0 && r.check.Prc > 0), true);
      is('design table: straight bridge, limits for bracing members unless set (L/r 240 tension, 140 compression)', r.check.limT + ' ' + r.check.limC, '240 140');
      const XM = G.xfDesign(G.analyze(F, A1), null, { primary: 'yes', xMid: true }), rm = XM.rows.find(x => x.id === r.id && x.member === r.member);
      near('design table: X diagonals connected where they cross take half their length', rm.check.L / r.check.L, 0.5, 1e-12);
      is('design table: main members, compression limit 120', rm.check.limC, 120);
      is('design table: area-only members are not checked', G.xfDesign(R, null).rows[0].check.kind, 'A'); }
    { const RX = G.analyze(F, A1), XD = G.xfDesign(RX, null), pier = F.supports.find(q => q.kind !== 'abutment');
      const onPier = XD.rows.filter(r => /^top chord/.test(r.member) && (F.crossframes.find(c => c.id === r.id) || {}).support === pier.id), mid = XD.rows.filter(r => /^top chord/.test(r.member) && (F.crossframes.find(c => c.id === r.id) || {}).tag !== 'support');
      is('top chords on the skewed pier line take the deck\'s strain over the pier: tension in DC2 and DW', onPier.length > 0 && onPier.every(r => r.deckStrain && r.deckStrain.dc2 > 0 && r.deckStrain.dw > 0), true);
      is('top chords of frames normal to the girders take none', mid.every(r => !r.deckStrain), true);
      const r0 = onPier[0], c = F.crossframes.find(x => x.id === r0.id), cf = G.frameProps(RX.cf, true), pts = RX.md.bearings.filter(x => x.support === c.support);
      const e = pts.map(x => { const s = RX.compAt(x.g, x.node.u, RX.n3); return -G.at(RX.res.dc2, x.g, x.node.u).M * 12 * (1 + 40 - s.ybar) / (29000 * s.I); }).reduce((p, q) => p + q, 0) / pts.length;
      near('deck strain on a pier-line top chord, DC2: R E A e cos²(30°), chord 41 in. above the bottom, kip', r0.deckStrain.dc2, G.memRf(cf.top, true, cf) * 29000 * G.memArea(cf.top) * e * 0.75, 1e-6); }
    // calculation book: the context the page hands it (analysis, live load, girder checks, cross-frame design)
    { const C = load('steel-2d-grillage'), RX = C.G2D.analyze(F, A1), LLx = C.G2D.liveLoad(RX, { ds: 2 }), CKx = C.G2D.runChecks(RX, LLx, C.LGCheck, {}), XDx = C.G2D.xfDesign(RX, LLx);
      { const rad = C.G2D.studRadial(F, XDx, 'G1'); is('stud radial inputs from the grid: cross-frame force range near each point', typeof rad.Frc === 'function' && rad.Frc(10) > 0 && rad.skew > 20, true); }
      globalThis.__book = { G: C.G2D, ctx: { F, R: RX, LL: LLx, CK: CKx, XD: XDx, doc: { analysis: A1 }, meta: { structure: 'TEST' }, notes: C.G2D.CALC_NOTES, root: C } }; }
  }
  near('consistency: member forces reproduce the frame end forces (relative)', c.res / c.ref, 0, 1e-9, 'truss forces back onto the girders');
  const tot = st => R.res[st].reac.reduce((s, x) => s + x.R, 0);
  near('equilibrium: DC2 reactions = parapet load, kip', tot('dc2'), 0.8 * F.girders[0].L * 0 + 0.8 * (F.girders[0].L + F.girders[3].L) / 2, 0.5, '0.4 k/ft on each edge girder line');
  const C = G.refinements(F, A, R), ff = C.variants.map(v => G.frameForces(v.R, ['dc2'], C.cf));
  const mx = (f, k) => Math.max(...f.map(x => x[k]));
  is('deck tie: without it, chords carry more (composite stage)', mx(ff[2], 'c') > 1.3 * mx(ff[0], 'c'), true);
  is('deck tie: without it, diagonals carry less (composite stage)', mx(ff[2], 'd') < 0.85 * mx(ff[0], 'd'), true);
  is('stiffness factors: stiffer frames attract more force', mx(ff[1], 'd') > mx(ff[0], 'd'), true);
  // W end frame (two V's): rigid-body modes carry no force; each diagonal's vertical component is the frame shear (statics,
  // a vertical cut through one panel crosses two horizontal chords and one diagonal)
  const W = G.truss(12, { type: 'W', h: 40, e: 0, top: { A: 8.81 }, bot: { A: 3.82 }, diag: { A: 2.86 } });
  const mvW = v => Math.max(...W.K4.map(r => Math.abs(r.reduce((s, x, j) => s + x * v[j], 0))));
  near('W frame: rigid translation and rotation, largest force', Math.max(mvW([1, 0, 1, 0]), mvW([0, 1e-3, -12e-3, 1e-3])), 0, 1e-8);
  const qW = [0, 0, 0.01, 0.002], VW = W.K4[0].reduce((s, x, j) => s + x * qW[j], 0), fW = G.trussForces(W, [qW[0], 0, qW[1], qW[2], 0, qW[3]]);
  const sinW = 40 / Math.hypot(40, 36);
  near('W frame: diagonal vertical component = frame shear, worst of 4 (relative)', Math.max(...fW.filter(m => /diag/.test(m.name)).map(m => Math.abs(Math.abs(m.N) * sinW - Math.abs(VW)))) / Math.abs(VW), 0, 1e-9, 'statics');
  // end frames: own type, depth and members on support lines; blanks take the intermediate values
  const fp = G.frameProps({ type: 'X', h: 40, zb: 1, e: 0, top: { A: 4 }, bot: { A: 4 }, diag: { A: 4 }, end: { type: 'W', h: 30, zb: '', top: { A: 8.81 }, bot: { A: '' }, diag: { A: 2.86 } } }, true);
  is('end frame properties: W, 30 in., zb and bottom chord from the intermediate', [fp.type, fp.h, fp.zb, fp.top.A, fp.bot.A, fp.diag.A].join(' '), 'W 30 1 8.81 4 2.86');
  const A2 = JSON.parse(JSON.stringify(A)); A2.crossframe.end = { type: 'W', h: 40, top: { A: 8.81 }, bot: { A: 3.82 }, diag: { A: 2.86 } };
  const R2 = G.analyze(F, A2), c2 = G.consistency(R2), w2 = R2.res.dc2.bRes.find(b => b.kind === 'xf' && b.members && b.members.length > 6);
  is('W end frames in the grid: support frames carry nine members', !!w2, true);
  near('W end frames: consistency (relative)', c2.res / c2.ref, 0, 1e-9);
  // lack of fit: an X frame (no interior nodes) made to fit displaced corners m0 puts K4 m0 on the girders
  const TX = G.truss(12, { type: 'X', h: 40, e: 0, top: { A: 4 }, bot: { A: 4 }, diag: { A: 4 } }), m0 = [0.01, -0.002, -0.004, 0.003], LFX = TX.lof(m0);
  near('lack of fit, X frame: end forces = K4 m0 (relative)', Math.max(...TX.K4.map((r, i) => Math.abs(r.reduce((a, v, j) => a + v * m0[j], 0) - LFX.F4[i]))) / Math.max(...LFX.F4.map(Math.abs)), 0, 1e-9, 'static condensation');
  // a rigid motion of the corners (translation and in-plane rotation) leaves every member at its length, interior nodes too
  ['Kinv', 'K', 'W'].forEach(ty => { const T = G.truss(12, { type: ty, h: 40, e: 0, top: { A: 4 }, bot: { A: 4 }, diag: { A: 4 } }), th = 0.002;
    near(`lack of fit, ${ty} frame: rigid motion changes no member length, ft`, Math.max(...T.lof([0.01 - th * 0, th, 0.01 - th * 12, th]).e.map(Math.abs)), 0, 1e-12); });
  // TDLF / SDLF on the 60° skew: exact lack-of-fit response, self-equilibrated, consistent, relieving the dead-load frame forces
  const AT = JSON.parse(JSON.stringify(A)); AT.options.fit = 'TDLF'; const RT = G.analyze(F, AT);
  const AS = JSON.parse(JSON.stringify(A)); AS.options.fit = 'SDLF'; const RS = G.analyze(F, AS);
  near('TDLF: locked-in reactions sum to zero, kip', RT.res.fit.reac.reduce((a, r) => a + r.R, 0), 0, 1e-6);
  near('TDLF: consistency with the lack of fit (relative)', G.consistency(RT).res / G.consistency(RT).ref, 0, 1e-9);
  const mxN = (R, sts) => { let v = 0; R.res.steel.bRes.forEach((b, k) => { if (b.kind === 'xf') b.members.forEach((m, j) => { v = Math.max(v, Math.abs(sts.reduce((a, st) => a + R.res[st].bRes[k].members[j].N, 0))); }); }); return v; };
  const nd = mxN(RT, ['steel', 'deck']), nT = mxN(RT, ['steel', 'deck', 'fit']), nS = mxN(RS, ['steel', 'deck', 'fit']);
  is('TDLF relieves the largest DC1 member force on a straight skewed bridge more than SDLF', nT < nS && nS < nd, true);
  // design forces: Strength I is the governing direction of each term with its factor
  const LLx = G.liveLoad(RT, {}), XD = G.xfDesign(RT, LLx), rD = XD.rows.find(r => /^diagonal/.test(r.member));
  const ll = LLx.out.find(r => r.kind === 'X' && r.id === rD.id && r.member === rD.member), g = (x, a, b) => (x >= 0 ? a : b) * x;
  near('design forces: Strength I max of a diagonal, kip', rD.strMax, g(rD.dc1 + rD.dc2, 1.25, 0.9) + g(rD.dw, 1.5, 0.65) + rD.el + rD.elBand + 1.75 * ll.max, 1e-9, 'Table 3.4.1-1 and -2, EL with its band');
  const fm = RT.res.fit.bRes.find(b => b.kind === 'xf' && b.members.some(m => /^diagonal/.test(m.name) && Math.abs(m.forcing) > 1)), fd = fm.members.find(m => /^diagonal/.test(m.name) && Math.abs(m.forcing) > 1);
  near('fit: a diagonal\'s EL band is 4% of its forcing (k e), kip', fd.band, 0.04 * Math.abs(fd.forcing), 1e-9, '3D shell models of two 56–61° skew bridges: up to 4% of the forcing locked in');
  is('design forces: composite top chords carry the deck tie either way', XD.rows.filter(r => /^top chord/.test(r.member)).every(r => r.tie > 0), true);
  // CSiBridge verification models: a closed shell mesh carrying the grid's own loads
  const MS = G.csiModel(F, AT, RT, 'steel'), ML = G.csiModel(F, AT, RT, 'long'), MN = G.csiModel(F, AT, RT, 'short');
  is('CSiBridge models: no errors', [MS, ML, MN].every(M => !M.errs.length), true);
  const jids = new Set(MS.J.map(j => j.id));
  is('CSiBridge steel model: every shell has four distinct joints that exist', MS.SH.every(s => new Set(s.j).size === 4 && s.j.every(j => jids.has(j))), true);
  const vsum = (M, n) => M.CASES.find(c => c.name === n).joints.reduce((a, q) => a + (q.P || 0), 0), rsum = st => RT.res[st].reac.reduce((a, r) => a + r.R, 0);
  near('CSiBridge steel model: DC1 steel total = the grid\'s, kip', vsum(MS, 'DC1_STEEL') - rsum('steel'), 0, 1e-6);
  near('CSiBridge steel model: DC1 deck total vs the grid\'s (station tributary lengths)', vsum(MS, 'DC1_DECK') / rsum('deck'), 1, 0.005);
  near('CSiBridge long-term model: DC2 total = the grid\'s, kip', vsum(ML, 'DC2') - rsum('dc2'), 0, 1e-6);
  const fitC = MS.CASES.find(c => c.name === 'EL_FIT'), fsum = k => fitC.joints.reduce((a, q) => a + (q[k] || 0), 0);
  near('CSiBridge steel model: the lack-of-fit joint forces are self-equilibrated, kip', Math.max(Math.abs(fsum('F1')), Math.abs(fsum('F2')), Math.abs(fsum('P'))), 0, 1e-6);
  is('CSiBridge models: in-plane restraint is statically determinate (3 restraints)', MS.REST.reduce((a, r) => a + r.U1 + r.U2, 0), 3);
  is('CSiBridge short-term model: a truck on every girder in each span, 72 kip each', MN.CASES.filter(c => /^TR_/.test(c.name)).map(c => Math.round(vsum(MN, c.name))).join(','), Array(F.order.length * 2).fill(72).join(','));
  is('CSiBridge models: cross-frame members pair with the grid\'s, frame by frame', F.crossframes.every(c => MS.XF.filter(x => x.cf === c.id).length === RT.res.steel.bRes.find(b => b.id === c.id).members.length), true);
  const T = G.csiTables(MS, 't');
  is('CSiBridge tables: every row uses the table\'s own fields (CSiBridge v26)', (() => { try { G.csiWorkbook(T); return true; } catch (e) { return e.message; } })(), true);
  // tributary deck: near the skewed ends each girder keeps half the spacing to its neighbor's line, so the deck's area is kept
  const PJ = new Map(ML.J.map(j => [j.id, j])); let dA = 0;
  ML.SH.filter(s => s.part === 'deck').forEach(s => { const p = s.j.map(j => PJ.get(j)), tri = (a, b, c) => Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2; dA += tri(p[0], p[1], p[2]) + tri(p[0], p[2], p[3]); });
  let tA = 0; F.order.forEach(id => { const g = F.girders.find(x => x.id === id); for (let u = 0.05; u < g.L; u += 0.1) tA += RT.trib(id, u).b * 0.1; });
  near('tributary deck on the 60° skew: the girders\' tributary area over the deck\'s area', tA / dA, 1, 0.005, 'deck shells of the CSiBridge model');
  // frame sections: any member area gives a valid I shape (a small angle, 1.5 in2, as well as a large one)
  const small = Object.assign({}, MS, { xfA: { XF_A: 1.5, XF_B: 40 } }), TS = G.csiTables(small, 's')['Frame Props 01 - General'];
  is('CSiBridge frame sections: positive web and flange thicknesses at 1.5 and 40 in2, areas kept', TS.every(r => r.tw > 0 && r.tf > 0 && r.t3 > 2 * r.tf) && TS.map(r => Math.round(r.Area * 144 * 100) / 100).join(',') === '1.5,40', true);
  globalThis.__csi = { G, MS, T, RT, F, AT };
});

// ---------- Steel 2D Grillage: composite twist about the deck, web flexibility (checked against 3D shell models) ----------
guard('Steel 2D Grillage composite twist', () => {
  const G = load('steel-2d-grillage').G2D;
  // semi-rigid deck strip: end springs k in series with the beam; equal end rotations bend it in double curvature (6EI/L)
  const EI = 1000, L = 10, k = 500, K = G.braceK(L, 0, EI, 100, [k, k]).K;
  near('strip end springs: double curvature, k-ft/rad', K[2][2] + K[2][5], 1 / (1 / k + L / (6 * EI)), 1e-9, '1 / (1/k + L/6EI)');
  near('strip end springs: single curvature, k-ft/rad', K[2][2] - K[2][5], 1 / (1 / k + L / (2 * EI)), 1e-9, '1 / (1/k + L/2EI)');
  near('strip end springs: rigid ends unchanged', G.braceK(L, 0, EI, 100, [Infinity, Infinity]).K[2][2], 4 * EI / L, 1e-3, '4EI/L');
  const F = G.build({ mode: 'concentric', concentric: { R: 400, turn: 'L', nG: 3, spacing: 10, spans: [120], skews: [0, 0], ext: 0, crossframes: { spacing: 20 } } });
  const A = o => ({ sections: [{ girders: '', rows: [{ L: 0, D: 54, tw: 0.5, bt: 16, tt: 1, bb: 18, tb: 1.5 }] }], deck: { ts: 8, wear: 0, haunch: 3, hw: 16, fc: 4, wc: 0.15, ohL: 3.5, ohR: 3.5, sip: 0, strips: true },
    loads: { steelExtra: 0, xfWeight: 0, dc2: [{ name: 'L', w: 0.5, to: 'left', at: 0.75 }], dw: 0, dwEdge: 1 },
    crossframe: { model: 'truss', type: 'X', endType: 'X', h: 44, e: 0, zb: 1, top: { A: 4 }, bot: { A: 4 }, diag: { A: 4 }, Rnc: 1, Rc: 1, topChord: true, deckTie: true }, options: Object.assign({ warping: true, h: 2.5 }, o) });
  const R1 = G.analyze(F, A({})), R0 = G.analyze(F, A({ deckHoldsTop: false, webFlex: false }));
  const t1 = G.girderTable(R1, 'G1', 'dc2'), s1 = G.girderTable(R1, 'G1', 'steel');
  is('deck holds the top flange: no top flange lateral bending once composite', t1.every(r => r.flt === 0) && s1.some(r => r.flt > 0), true);
  const sec = R1.S.at('G1', 60), mx = (R, st) => Math.max(...G.girderTable(R, 'G1', st).map(r => Math.abs(r.Ml)));
  is('deck holds the top flange: more bottom flange lateral bending (Cw = Iyb h^2)', mx(R1, 'dc2') > 1.2 * mx(R0, 'dc2'), true);
  near('composite warping constant, in^6', sec.Iyb * sec.h ** 2, 1.5 * 18 ** 3 / 12 * (54 + 1.25) ** 2, 1, 'bottom flange Iy x h^2');
  const C = G.refinements(F, A({}), R1).cf, dmax = R => Math.max(...G.frameForces(R, ['dc2'], C).map(x => x.d));
  is('web flexibility: deck strips take less, cross-frame diagonals more (composite stage)', dmax(R1) > 1.1 * dmax(R0), true);
});

// ---------- Steel 2D Grillage: flared deck (phase 6) ----------
// three girders spreading from 20 ft to 30 ft out to out over a 100 ft simple span: the roadway follows the deck
guard('Steel 2D Grillage flared roadway', () => {
  const G = load('steel-2d-grillage').G2D;
  const F = G.build({ mode: 'xy', ext: 0, girders: [{ id: 'G1', pts: [[0, 10], [100, 15]], trim: true }, { id: 'G2', pts: [[0, 0], [100, 0]], trim: true }, { id: 'G3', pts: [[0, -10], [100, -15]], trim: true }],
    supports: [{ id: 'A1', a: [0, 30], b: [0, -30], kind: 'abutment' }, { id: 'A2', a: [100, 30], b: [100, -30], kind: 'abutment' }], diaphragms: [], crossframes: { auto: true, spacing: 20, orient: 'normal', atSupports: true, clear: 2, panels: [], remove: [], add: [] } });
  const A = { sections: [{ girders: '', rows: [{ L: 0, D: 48, tw: 0.5, bt: 14, tt: 1, bb: 16, tb: 1.25 }] }], deck: { ts: 8, wear: 0, haunch: 3, hw: 14, fc: 4, wc: 0.15, ohL: 3, ohR: 3, sip: 0, strips: true },
    loads: { steelExtra: 0, xfWeight: 0, dc2: [], dw: 0, dwEdge: 1 }, crossframe: { model: 'truss', type: 'X', endType: 'X', h: 36, e: 0, zb: 1, top: { A: 4 }, bot: { A: 4 }, diag: { A: 4 }, Rnc: 1, Rc: 1, topChord: true, deckTie: true }, options: { warping: false, h: 2.5 } };
  const R = G.analyze(F, A), L = G.liveLoad(R, { ds: 2 }), Lc = G.liveLoad(R, { ds: 2, curbs: { L: 8, R: 1 } });
  near('flared deck: widest roadway, ft', L.W, 34, 0.6, '30 ft out to out + 2 × (3 − 1)');
  // cross-frame self-weight from its members: X frame, chords L apart, work points 36 in. apart, 4 in² members, 490 pcf
  { const A2 = JSON.parse(JSON.stringify(A)); A2.loads.xfWeight = ''; A2.loads.steelExtra = 10; const R2 = G.analyze(F, A2), x = F.crossframes.find(c => c.tag !== 'support');
    near('cross-frame weight: members work point to work point, + detail steel, kip', R2.xfWt[x.id], 4 / 144 * (2 * x.L + 2 * Math.hypot(x.L, 3)) * 0.490 * 1.1, 1e-9, 'A (2L + 2√(L² + h²)) γ (1.10)');
    const tot = st => R2.res[st].reac.reduce((q, r) => q + r.R, 0), girders = F.girders.reduce((q, g) => q + R2.S.at(g.id, g.L / 2).A / 144 * 0.490 * 1.1 * g.L, 0);
    near('cross-frame weight: the steel stage carries the plates and every frame, kip', tot('steel'), girders + Object.values(R2.xfWt).reduce((q, v) => q + v, 0), 0.02 * girders);
    A2.loads.xfWeight = 0.5; is('cross-frame weight: a value entered replaces it for every frame', Object.values(G.analyze(F, A2).xfWt).every(v => v === 0.5), true); }
  near('flared deck: narrowest roadway, ft', L.wMin, 24, 0.6, '20 ft out to out + 2 × (3 − 1)');
  near('flared deck: a curb 8 ft in from the left edge narrows it by 7 ft', Lc.W, 27, 0.6);
  const mid = r => r.kind === 'M' && r.g === 'G1' && r.pt === 5;
  is('flared deck: the curb takes lanes off the left girder', Lc.out.find(mid).max < 0.8 * L.out.find(mid).max, true);
  // a 60° skewed deck: the loaded area is the parallelogram between the support lines (stations run past the middle
  // girder's ends and are cut at the abutment lines), so its product of inertia is L tanθ W³/12, not 0 as for a rectangle
  { const Fs = G.build({ mode: 'concentric', concentric: { R: 0, nG: 4, spacing: 10, spans: [120], skews: [60, 60], ext: 0, crossframes: { spacing: 20 } } });
    const gS = G.llDeckGrid(G.analyze(Fs, A), 0.5, { L: 0, R: 0 }), cells = []; gS.st.forEach(r => { for (let t = r.cR + 0.05; t < r.cL; t += 0.1) cells.push([r.s, t]); });
    const dA = gS.ds * 0.1, ar = cells.length * dA, sb = cells.reduce((q, c) => q + c[0], 0) / cells.length, tb = cells.reduce((q, c) => q + c[1], 0) / cells.length;
    near('60° skew deck: loaded area, ft²', ar, 36 * 120, 0.01 * 36 * 120, '36 ft x 120 ft');
    near('60° skew deck: product of inertia, ft⁴', Math.abs(cells.reduce((q, c) => q + (c[0] - sb) * (c[1] - tb) * dA, 0)), 120 * Math.tan(Math.PI / 3) * 36 ** 3 / 12, 0.03 * 808106, 'L tan60° W³/12'); }
  // pedestrian bridge (Guide Spec): 90 psf over the deck, patterned; the reactions' adverse parts net to q × area; no fatigue;
  // the maintenance vehicle by the clear width (the roadway here is over 10 ft: H10)
  { const Lp = G.liveLoad(R, { ds: 2, design: 'ped', ped: { q: 0.09, W: -1, mpf: 1.2 } }), rs = Lp.out.filter(r => r.kind === 'R');
    const area = G.llDeckGrid(R, 2).st.reduce((a, row, k, all) => a + (k === 0 || k === all.length - 1 ? 0.5 : 1) * 2 * Math.max(0, Math.min(row.cL, row.hi) - Math.max(row.cR, row.lo)), 0);
    near('pedestrian bridge: reactions net to 90 psf × deck area, kip', rs.reduce((a, r) => a + r.plMax + r.plMin, 0), 0.09 * area, 0.03 * 0.09 * area, 'q × area between the railings');
    is('pedestrian bridge: H10 picked for a clear width over 10 ft; no fatigue', Lp.ped.W === 20 && Lp.out.every(r => r.fatMax === 0 && r.fatMin === 0), true);
    const m1 = r => r.kind === 'M' && r.g === 'G2' && r.pt === 5, q = Lp.out.find(m1);
    near('pedestrian bridge: the envelope is the larger of 90 psf and the vehicle', q.max, Math.max(q.plMax, q.hMax), 1e-9); }
  // permit trucks (MBE 6A.4.5): linear in the axle weights; a routine permit (every lane, with multiple presence) is at least
  // a special permit crossing alone
  { const veh = [{ name: 'P1', w: [12, 24, 24, 24, 24], s: [14, 4, 20, 4] }], m1 = r => r.kind === 'M' && r.g === 'G2' && r.pt === 5;
    const Lr = G.liveLoad(R, { ds: 2, permit: { vehicles: veh, single: false, lane: false } }), Ls = G.liveLoad(R, { ds: 2, permit: { vehicles: veh, single: true, lane: false } });
    const L2 = G.liveLoad(R, { ds: 2, permit: { vehicles: [{ name: 'P2', w: veh[0].w.map(v => 2 * v), s: veh[0].s }], single: true, lane: false } });
    near('permit: twice the axle weights, twice the effect', L2.out.find(m1).pMax / Ls.out.find(m1).pMax, 2, 1e-9);
    is('permit: routine (with traffic) at least the special permit alone', Lr.out.every((r, k) => r.pMax >= Ls.out[k].pMax - 1e-9), true);
    is('permit: the design envelope is unchanged by adding a permit', Lr.out.every((r, k) => Math.abs(r.max - L.out[k].max) < 1e-9), true);
    const C = load('steel-2d-grillage'), Rc = C.G2D.analyze(F, A), Lc2 = C.G2D.liveLoad(Rc, { ds: 2, permit: { vehicles: veh, single: true, lane: true, gDesign: 1.35, type: 'single' } }), CK = C.G2D.runChecks(Rc, Lc2, C.LGCheck, {});
    is('permit: the girder checks carry Strength II for the permit', CK.girders.every(g => g.r && g.r.checks.some(c => c.lim === 'Strength II')), true);
    const Lpd = C.G2D.liveLoad(Rc, { ds: 2, design: 'ped', ped: { q: 0.09, W: -1, mpf: 1.2 } }), CKp = C.G2D.runChecks(Rc, Lpd, C.LGCheck, {});
    is('pedestrian bridge: the girder checks run without fatigue, deflection at span / 360', CKp.girders.every(g => g.r && !g.r.checks.some(c => c.cat === 'fatigue')) && CKp.deflection.every(d => Math.abs(d.lim - d.L * 12 / 360) < 1e-9), true); }
  // Illinois Tollway IL-120 truck: on a 100 ft span it raises the midspan moments; fatigue stays the HL-93 fatigue truck
  const Li = G.liveLoad(R, { ds: 2, il120: true }), m2 = r => r.kind === 'M' && r.g === 'G2' && r.pt === 5;
  const a0 = L.out.find(m2), a1 = Li.out.find(m2);
  is('IL-120: G2 midspan LL+I moment rises', a1.max > 1.05 * a0.max, true);
  near('IL-120: G2 midspan fatigue moment unchanged, kip-ft', a1.fatMax, a0.fatMax, 1e-9);
  is('IL-120: no moment envelope drops', L.out.every((r, k) => Li.out[k].max >= r.max - 1e-9 && Li.out[k].min <= r.min + 1e-9), true);
});

// ---------- Steel 2D Grillage: live load by influence surfaces (phase 4) ----------
// NSBA Steel Bridge Design Handbook, Design Example 4 (2025): Figure 3 plates, Section 3 and 5 loads; HL-93 with its
// centrifugal wheel factors (1.212 outside, 0.788 inside, and without). Its Tables 5-8 come from a 3D model of an earlier
// set of plates, so the check is a few percent, not exact
guard('Steel 2D Grillage live load', () => {
  const G = load('steel-2d-grillage').G2D;
  const F = G.build({ mode: 'concentric', concentric: { R: 700, turn: 'L', nG: 4, spacing: 11, spans: [160, 210, 160], skews: [0, 0, 0, 0], ext: 1, crossframes: { spacing: 20 } } });
  const A = { sections: [{"girders":"G1","on":"","rows":[{"L":114,"D":84,"tw":0.5625,"bt":16,"tt":1,"bb":16,"tb":1},{"L":24.73,"D":84,"tw":0.625,"bt":21,"tt":1.25,"bb":21,"tb":1.5},{"L":36,"D":84,"tw":0.625,"bt":21,"tt":2.5,"bb":21,"tb":3},{"L":23.27,"D":84,"tw":0.625,"bt":21,"tt":1.25,"bb":21,"tb":1.5},{"L":123.51,"D":84,"tw":0.5625,"bt":18,"tt":1,"bb":18,"tb":1},{"L":23.27,"D":84,"tw":0.625,"bt":21,"tt":1.25,"bb":21,"tb":1.5},{"L":36,"D":84,"tw":0.625,"bt":21,"tt":2.5,"bb":21,"tb":3},{"L":24.73,"D":84,"tw":0.625,"bt":21,"tt":1.25,"bb":21,"tb":1.5},{"L":113,"D":84,"tw":0.5625,"bt":16,"tt":1,"bb":16,"tb":1}]},{"girders":"G2","on":"","rows":[{"L":116.1,"D":84,"tw":0.5625,"bt":18,"tt":1,"bb":18,"tb":1},{"L":25.14,"D":84,"tw":0.625,"bt":18,"tt":1.25,"bb":19,"tb":1.5},{"L":36,"D":84,"tw":0.625,"bt":18,"tt":2.5,"bb":19,"tb":3},{"L":24.16,"D":84,"tw":0.625,"bt":18,"tt":1.25,"bb":19,"tb":1.5},{"L":125.04,"D":84,"tw":0.5625,"bt":18,"tt":1,"bb":18,"tb":1},{"L":24.16,"D":84,"tw":0.625,"bt":18,"tt":1.25,"bb":19,"tb":1.5},{"L":36,"D":84,"tw":0.625,"bt":18,"tt":2.5,"bb":19,"tb":3},{"L":25.14,"D":84,"tw":0.625,"bt":18,"tt":1.25,"bb":19,"tb":1.5},{"L":115.1,"D":84,"tw":0.5625,"bt":18,"tt":1,"bb":18,"tb":1}]},{"girders":"G3","on":"","rows":[{"L":117.9,"D":84,"tw":0.5625,"bt":18,"tt":1,"bb":18,"tb":1},{"L":25.86,"D":84,"tw":0.625,"bt":20,"tt":1.25,"bb":21,"tb":1.5},{"L":36,"D":84,"tw":0.625,"bt":20,"tt":2.5,"bb":21,"tb":3},{"L":24.84,"D":84,"tw":0.625,"bt":20,"tt":1.25,"bb":21,"tb":1.5},{"L":126.96,"D":84,"tw":0.5625,"bt":18,"tt":1,"bb":20,"tb":1},{"L":24.84,"D":84,"tw":0.625,"bt":20,"tt":1.25,"bb":21,"tb":1.5},{"L":36,"D":84,"tw":0.625,"bt":20,"tt":2.5,"bb":21,"tb":3},{"L":25.86,"D":84,"tw":0.625,"bt":20,"tt":1.25,"bb":21,"tb":1.5},{"L":116.9,"D":84,"tw":0.5625,"bt":18,"tt":1,"bb":18,"tb":1}]},{"girders":"G4","on":"","rows":[{"L":34,"D":84,"tw":0.5625,"bt":20,"tt":1,"bb":21,"tb":1},{"L":85.7,"D":84,"tw":0.5625,"bt":20,"tt":1,"bb":21,"tb":1.625},{"L":26.57,"D":84,"tw":0.625,"bt":28,"tt":1.25,"bb":27,"tb":1.5},{"L":36,"D":84,"tw":0.625,"bt":28,"tt":2.5,"bb":27,"tb":3},{"L":25.43,"D":84,"tw":0.625,"bt":28,"tt":1.25,"bb":27,"tb":1.5},{"L":129.09,"D":84,"tw":0.5625,"bt":20,"tt":1,"bb":21,"tb":1.5},{"L":25.43,"D":84,"tw":0.625,"bt":28,"tt":1.25,"bb":27,"tb":1.5},{"L":36,"D":84,"tw":0.625,"bt":28,"tt":2.5,"bb":27,"tb":3},{"L":26.57,"D":84,"tw":0.625,"bt":28,"tt":1.25,"bb":27,"tb":1.5},{"L":85.7,"D":84,"tw":0.5625,"bt":20,"tt":1,"bb":21,"tb":1.625},{"L":33,"D":84,"tw":0.5625,"bt":20,"tt":1,"bb":21,"tb":1}]}],
    deck: { ts: 9, wear: 0.5, haunch: 4, hw: 20, fc: 4, wc: 0.150, ohL: 3.75, ohR: 3.75, sip: 15, n: 7.56, strips: true },
    loads: { steelExtra: 7, xfWeight: 0, dc2: [{ name: 'L', w: 0.495, to: 'left', at: 0.6 }, { name: 'R', w: 0.495, to: 'right', at: 0.6 }], dw: 30, dwEdge: 1.5 },
    crossframe: { model: 'truss', type: 'X', endType: 'Kinv', h: 85, e: 0, zb: 0.75, top: { A: 5 }, bot: { A: 5 }, diag: { A: 5 }, Rnc: 1, Rc: 1, topChord: true, deckTie: true }, options: { warping: true, h: 2.5 } };
  const R = G.analyze(F, A), L = G.liveLoad(R, { wheels: [{ fL: 1, fR: 1 }, { fL: 0.788, fR: 1.212 }] });
  is('E4 live load: roadway and design lanes', L.W.toFixed(1) + ' ft, ' + L.NL, '37.5 ft, 3');
  const M = (g, i) => L.out.filter(r => r.kind === 'M' && r.g === g)[i];
  near('E4 G4 LL+I positive moment, span 1 point 4, kip-ft', M('G4', 4).max, 5134, 0.04 * 5134, 'E4 Table 8: 5134');
  // G1 band 7%: the truck wheel stays 2 ft from the 37.5 ft roadway's curb (3.6.1.3.1); before December 2026 the grid let it
  // reach 1.5 ft (3115 k-ft). 3043 with the wheel at 2 ft; E4's 3D model gives 3249
  near('E4 G1 LL+I positive moment, span 1 point 4, kip-ft', M('G1', 4).max, 3249, 0.07 * 3249, 'E4 Table 5: 3249');
  near('E4 G1 LL+I positive moment, regression on this model (wheels 2 ft from the curb), kip-ft', M('G1', 4).max, 3042.82, 0.005 * 3042.82, 'December 2026 value');
  near('E4 G2 LL+I positive moment, span 2 point 5, kip-ft', M('G2', 15).max, 2668, 0.04 * 2668, 'E4 Table 6: 2668');
  near('E4 G4 fatigue positive moment, span 1 point 4, kip-ft', M('G4', 4).fatMax, 1611, 0.04 * 1611, 'E4 Table 8: 1611');
  near('E4 G3 fatigue negative moment, pier 1, kip-ft', M('G3', 10).fatMin, -732, 0.06 * 732, 'E4 Table 7: -732');
  const rx = L.out.filter(r => r.kind === 'R');
  near('E4 live load: reactions symmetric about span 2 (G4 abutments), kip', rx.find(r => r.g === 'G4' && r.support === 'Abut 1').max - rx.find(r => r.g === 'G4' && r.support === 'Abut 2').max, 0, 1);
  near('E4 G1 LL+I end shear, kip', L.out.filter(r => r.kind === 'V' && r.g === 'G1')[0].max, 109, 0.06 * 109, 'E4 Table 1: 109');

  // phase 5: G4 through the Steel Line Girder check engine, with the grid's forces. Example 4 checks G4 by its own 3D
  // analysis (stiffeners at 82 in., (ADTT)SL 1,000), so the ratios agree to a few hundredths, not exactly
  const ctx = load('steel-2d-grillage'), LG = ctx.LGCheck, gm = G.girderModel(R, L, 'G4', { adtt: 1000, lanes: 1, do: 82 });
  is('checks: the grillage page carries the Steel Line Girder engine unchanged', (() => {
    const blk = f => [...fs.readFileSync(path.join(ROOT, 'site', f, 'index.html'), 'utf8').matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).filter(b => b.includes('root.LGCheck = api'));
    const a = blk('steel-line-girder'), b = blk('steel-2d-grillage'); return a.length === 1 && b.length === 1 && a[0] === b[0]; })(), true);
  is('checks: E4 G4 is curved (6.10.6.2.2)', gm.m.options.curved, true);
  const r = LG.run(gm.m), S1 = gm.m.spans[0], top = (f) => r.checks.filter(f).reduce((a, c) => (!a || c.ratio > a.ratio ? c : a), null);
  const pos = top(c => c.lim === 'Strength I' && c.what === 'Positive moment, bottom flange (+LL)' && c.x > 0.3 * S1 && c.x < 0.5 * S1);
  is('checks: E4 G4-1 positive flexure is noncompact (fbu + fℓ/3 ≤ RhFyt)', /fbu \+ fℓ\/3/.test(pos.note), true);
  near('checks: E4 G4-1 Strength I bottom flange ratio', pos.ratio, 0.953, 0.07, 'E4 8.1: 0.953');
  const fat = top(c => c.lim === 'Fatigue I' && c.what === 'Cross-frame connection plate weld toe, bottom flange' && c.x > 0.3 * S1 && c.x < 0.6 * S1);
  is('checks: fatigue at the connection plate includes lateral bending', /with lateral bending/.test(fat.note), true);
  near('checks: E4 G4-1 Fatigue I connection plate ratio', fat.ratio, 0.990, 0.07, 'E4 8.1: 1.75(5.86 + 0.93)/12.0 = 0.990');
  const neg = top(c => c.lim === 'Strength I' && /^Negative moment, bottom flange/.test(c.what) && Math.abs(c.x - S1) < 0.6);
  near('checks: E4 G4-2 Strength I bottom flange ratio at the pier', neg.ratio, 0.92, 0.12, 'E4 8.2: 0.92 to 0.95');
});

// ---------- Audit batch 1 (December 2026): the cases the independent audit found unconservative ----------
guard('Audit batch 1: grillage lanes and axles', () => {
  const G = load('steel-2d-grillage').G2D, opt = { IM: 0.33, spacings: [14, 18, 22, 26, 30], defl: true };
  const flat = w => G.llPlace(Array.from({ length: 51 }, () => Array(w + 1).fill(1)), 2, w + 1, opt)[1];
  const w10 = flat(10), w22 = flat(22), w35 = flat(35), w36 = flat(36);
  is('lanes: 10 ft roadway carries one lane (3.6.1.1.1)', w10.NL, 1);
  is('lanes: 10 ft roadway is loaded', w10.v > 0, true);
  const w9 = flat(9); is('lanes: 9 ft roadway is loaded with the truck centred', w9.NL === 1 && w9.v > 0 && w9.narrow === true, true);
  is('lanes: 22 ft roadway carries two lanes, each half the roadway (3.6.1.1.1)', w22.NL, 2);
  near('lanes: 22 ft roadway lane width, ft', G.llLanes(23, 22).wl, 11, 1e-9);
  near('lanes: two 11 ft lanes on a flat surface carry what two 12 ft lanes do', w22.v, w35.v, 1e-9, '35 ft roadway: ' + w35.v.toFixed(2));
  is('lanes: 36 ft roadway carries three lanes', w36.NL, 3);
  const edge = Array.from({ length: 51 }, () => Array.from({ length: 13 }, (_, j) => j === 11 ? 1 : 0));
  near('lanes: no wheel within 2 ft of the lane edge (3.6.1.3.1)', G.llPlace(edge, 2, 13, opt)[1].v, 0, 1e-9);
  const col = j => Array.from({ length: 51 }, () => Array.from({ length: 13 }, (_, k) => k === j ? 1 : 0));
  near('lanes: 12.5 ft roadway, nothing reaches a point 0.5 ft from the curb', G.llPlace(col(12), 2, 13, Object.assign({ W: 12.5 }, opt))[1].v, 0, 1e-9);
  is('lanes: 12.5 ft roadway, a wheel reaches 2 ft from the curb, between grid columns', G.llPlace(col(11), 2, 13, Object.assign({ W: 12.5 }, opt))[1].v > 0, true);
  const signIL = Array.from({ length: 51 }, (_, j) => Array(13).fill(j === 20 || j === 27 ? 1 : -1));
  near('axles: an axle on the opposite sign is neglected, not subtracted (3.6.1.3.1)', G.llPlace(signIL, 2, 13, opt)[1].v, 105.216, 1e-3, 'audit reproduction');
  // a girder that starts on a diaphragm takes no deck beyond its first bearing
  const W = G.build({ mode: 'alignment', ext: 0, alignment: { sta0: 0, x0: 0, y0: 0, dir0: 0, elements: [{ type: 'line', L: 200 }] },
    girders: [-15, -6, 0, 6, 15].map((y, i) => ({ id: 'G' + (1 + i), offsets: [[i === 2 ? 50 : 0, y], [200, y]], ...(i === 2 ? { startOn: 'D1' } : {}) })),
    supports: [{ id: 'A', sta: 0, skew: 0, kind: 'abutment' }, { id: 'P', sta: 100, skew: 0 }, { id: 'B', sta: 200, skew: 0, kind: 'abutment' }],
    diaphragms: [{ id: 'D1', sta: 50, skew: 0, from: 'G2', to: 'G4' }], crossframes: { spacing: 20 } });
  const WR = G.analyze(W, { deck: { ts: 8, wear: 0, haunch: 0, sip: 0, ohL: 3, ohR: 3, wc: 0.15 }, loads: { dw: 20, dwEdge: 0 } });
  const sumR = k => WR.res[k].reac.reduce((a, r) => a + r.R, 0);
  near('partial girder: deck weight = 36 ft x 200 ft x 8 in x 0.150 kcf, kip', sumR('deck'), 36 * 200 * 8 / 12 * 0.15, 1e-6);
  near('partial girder: DW = 36 ft x 200 ft x 20 psf, kip', sumR('dw'), 36 * 200 * 0.02, 1e-6);
  const S = G.build({ mode: 'alignment', ext: 0, alignment: { sta0: 0, x0: 0, y0: 0, dir0: 0, elements: [{ type: 'line', L: 120 }] }, girders: [-12, -4, 4, 12].map((y, i) => ({ id: 'G' + (1 + i), offsets: [[0, y], [120, y]] })),
    supports: [{ id: 'A', sta: 0, skew: 40, kind: 'abutment' }, { id: 'B', sta: 120, skew: 40, kind: 'abutment' }], crossframes: { spacing: 20 } });
  const SR = G.analyze(S, { deck: { ts: 8, wear: 0, haunch: 0, sip: 0, ohL: 3, ohR: 3, wc: 0.15 }, loads: { dw: 0, dwEdge: 0 } });
  near('skewed bridge: deck weight unchanged = 30 ft x 120 ft x 8 in x 0.150 kcf, kip', SR.res.deck.reac.reduce((a, r) => a + r.R, 0), 30 * 120 * 8 / 12 * 0.15, 1e-6);
  // cross-frame diagonal L6x6x1/2: shear lag from the bolts in a line (Table 6.8.2.2-1)
  const F = G.build({ mode: 'concentric', concentric: { R: 450, turn: 'L', nG: 3, spacing: 9, spans: [90], skews: [0, 0], ext: 0, crossframes: { spacing: 18 } } });
  const R = G.analyze(F, { crossframe: { diag: { shape: 'L6X6X1/2' } } }), U = nb => G.xfDesign(R, null, { nb }).rows.find(q => q.member.startsWith('diagonal')).check.U;
  near('bolts: 2 in a line, U = 1 - x/L = 1 - 1.67/3', U(2), 0.4433, 1e-3, 'Table 6.8.2.2-1 case 2');
  near('bolts: 3 in a line, U = 0.60', U(3), 0.6, 1e-9, 'Table 6.8.2.2-1 case 8');
  near('bolts: 4 in a line, U = 0.80', U(4), 0.8, 1e-9, 'Table 6.8.2.2-1 case 8');
});

guard('Audit batch 1: steel line girder', () => {
  const sc = load('steel-line-girder'), S = sc.LGCheck, m = structuredClone(sc.LG_EXAMPLES.nsba2);
  m.sections.length = 1; m.pour.on = false; m.loads = { dc1: 1, dc2: 0.25, dw: 0.125, selfWeight: false, misc: 0, steelAdd: 0 };
  m.spans = [90]; m.ranges = [{ from: 0, to: 90, sec: 'S1' }]; m.bracing.locs = '0 15 30 45 60 75 90';
  Object.assign(m.df, { roadway: 22, overrideM: 0, overrideV: 0, S: 6, Ng: 4, de: 2, skew: 45 });
  const t = sc.MDXWrite.write(m, S.run(structuredClone(m)), {}).text, kw = k => ((t.match(new RegExp('^ *' + k + ' +(.*)$', 'm')) || [])[1] || '').trim();
  is('MDX file: 22 ft roadway, lane width half the roadway', kw('LANEW'), '11.');
  is('MDX file: 22 ft roadway, two lanes', kw('NL'), '2');
  // a cover-plated girder: the stud force uses the whole steel section (6.10.10.4.2)
  Object.assign(m.sections[0], { cpbB: 12, cpbT: 0.75 }); m.deck.beff = 132; m.fatigue.adtt = 0; Object.assign(m.df, { roadway: 40, S: 11, skew: 0, overrideM: 1, overrideV: 1 });
  const st = sc.LGElev.studs(m, S.run(structuredClone(m)), {}), reg = st.regions[0];
  near('studs: P = Fy (bf tf + D tw + bf tf + cover plate) = 50 x 60.5, kip', reg.P, 50 * (16 * 1.25 + 42 * 0.5 + 14 * 0.75 + 12 * 0.75), 1e-6, 'hand');
  near('studs: n = P / Qr', reg.nReq, reg.P / st.Qr, 1e-9);
  is('studs: the layout provides at least n', st.regions.every(q => q.nProv >= q.nReq - 1e-9), true);
  // a hybrid girder: each web run carries its own yield strength into the MDX file
  const hy = structuredClone(m); hy.sections = [{ ...m.sections[0], cpbB: 0, cpbT: 0 }, { ...m.sections[0], id: 'S2', cpbB: 0, cpbT: 0, Fyw: 36 }];
  hy.ranges = [{ from: 0, to: 45, sec: 'S1' }, { from: 45, to: 90, sec: 'S2' }];
  const th = sc.MDXWrite.write(hy, S.run(structuredClone(hy)), {}).text;
  is('MDX file: web yield by run, 50 then 36 ksi', ((th.match(/^ *FYW +(.*)$/m) || [])[1] || '').trim(), '50. 36.');
});

guard('Audit batch 1: Just Live Load permit input', () => {
  const E = load('just-live-load', true).module.exports;
  const run = (w, s) => { const r = E.analyze({ spans: [100], segments: [{ len: 100, E: 29000, I1: 50000, I2: '' }], divisions: 10, segPts: false, extraPts: '',
    options: { step: 0.25, varInc: 1, hl93: { on: false, im: 33, lane: 0.64, dual: 'spec', dfM: 1, dfV: 1 }, hs: { on: false }, legal: { on: false }, permits: [{ on: true, name: 'P', weights: w, spacings: s }] } });
    const k = r.model.resp.findIndex(q => q.type === 'M' && Math.abs(r.model.sections[q.sec].x - 50) < 1e-6), f = r.families.find(q => q.id === 'permit0'); return { r, M: f ? f.max[k] : null }; };
  const bad = run('10 40k 10', '10ft 10');
  is('permit with "40k" and "10ft": skipped, not read as a lighter vehicle', bad.M, null);
  is('permit with "40k" and "10ft": warns which entries are not numbers', /axle weight 2 \("40k"\), spacing 1 \("10ft"\)/.test(bad.r.warnings.join(' ')), true);
  near('permit 10-40-10 kip at 10 ft, 100 ft span: midspan moment, k-ft', run('10 40 10', '10 10').M, 40 * 25 + 2 * 10 * 20, 1e-6, 'hand');
  near('single 40 kip axle, blank spacing: midspan moment, k-ft', run('40', '').M, 40 * 25, 1e-6, 'hand');
});

guard('Audit batch 1: concrete slab edge strip', () => {
  const S = load('concrete-slab-bridge').SlabCheck, run = n => S.run({ spans: [40], width: 36, h: 20, fc: 4, parapet: { n, base: 19 }, reinf: { bot: [{ from: 0, to: 40, bar: '#8', s: 6 }] } });
  const r0 = run(0), r2 = run(2);
  near('no parapets: roadway is the full 36 ft width', r0.road, 36, 1e-9);
  is('no parapets: three lanes', r0.NL, 3);
  near('no parapets: edge strip has no parapet base (4.6.2.1.4b), in.', r0.strip.Eedge, 12 + r0.strip.Es1 / 4, 1e-9, '12 + E/4');
  near('no parapets: edge LL+IM moment, k-ft/ft', r0.pts.find(p => p.x === 20).LLp.edge, 74.927, 0.01, 'audit reproduction');
  near('no parapets: inventory rating', r0.rating.inventory.inv, 0.436, 0.002);
  near('two parapets: edge strip with the 19 in. base, in. (unchanged)', r2.strip.Eedge, 72, 1e-9, '12 + 19 + E/4, capped at 72');
});

guard('Audit batch 1: concrete line girder', () => {
  const P = load('concrete-line-girder').PPCHECK, m = clgEngineModel(fixture('clg-dg34.json')), r = P.run(m), p = r.pois[1];
  is('flexure near the end: the strand force is capped at what is developed', p.flex.capped, true);
  near('flexure near the end: developed force T = Σ n A fx, kip', p.flex.T, 1541.55, 0.05, 'audit reproduction');
  near('flexure near the end: fps = T / Aps', p.flex.fps * p.flex.Aeff, p.flex.T, 1e-6);
  near('flexure near the end: φMn, k-ft', p.Mr, 8367.54, 0.5, 'audit reproduction');
  const un = P.run({ ...m, spans: [80, 159.125] }), eq = P.run({ ...m, spans: [80, 80] });
  near('unequal spans: the 80 ft beam keeps its own losses (prestress force at 40 ft, kip)', un.pois.find(q => q.x === 40).Fs, eq.pois.find(q => q.x === 40).Fs, 1e-6, 'same beam in an 80-80 bridge');
  is('unequal spans: the beams get their own losses and a note says so', un.losses.byBeam.length === 2 && un.losses.byBeam[0].fpe < un.losses.byBeam[1].fpe && un.warn.some(w => /differ between beams/.test(w)), true);
  is('equal spans: no note', eq.warn.some(w => /differ between beams/.test(w)), false);
});

// ---------- Audit batch 2 (December 2026) ----------
guard('Audit batch 2: lap splices', () => {
  const L = load('just-lap-splices').LapCheck, base = { clearCover: 0.5, roundUp: false };
  const r0 = L.compute('10', '#8', base);
  near('lap: #8, 0.5 in. cover, 10th edition, Class B lap, in.', r0.lapReq, 102.502, 0.01, 'audit reproduction');
  near('lap: a saved confinement override of -2 no longer shortens the lap, in.', L.compute('10', '#8', Object.assign({ cbOverride: -2 }, base)).lapReq, r0.lapReq, 1e-9);
  near('lap: nor an override of 100 in. (8th edition), in.', L.compute('8', '#8', Object.assign({ cbOverride: 100 }, base)).lapReq, 93.6, 0.01, 'audit: 93.60');
  is('lap: λer on laps is reported as the user\'s choice', L.compute('10', '#8', Object.assign({ asRatio: 2, pctSpliced: 50, erOnLaps: true }, base)).warnings.some(w => /by your choice/.test(w)), true);
});

guard('Back-check 03-9: culvert solvers refuse an unstable frame', () => {
  const M = load('concrete-box-culvert').CulvMulti, err = f => { try { f(); return ''; } catch (e) { return e.message; } };
  const nodes = [[0, 0], [10, 0]], mems = [{ i: 0, j: 1, h: 12, name: 'm' }], sets = [{ loads: {}, nodal: [{ node: 1, fy: -1 }] }];
  is('a member pinned at one end only (free to spin) is refused as not stable', /not stable as entered/.test(err(() => M.solveGen(nodes, mems, [0, 1], 500000, sets))), true);
  is('the same member fixed at that end solves', err(() => M.solveGen(nodes, mems, [0, 1, 2], 500000, sets)), '');
});
guard('Audit batch 2: culvert detailing in the verdict', () => {
  const B = load('concrete-box-culvert').CulvCheck, z = { bar: '#6', s: 6 };
  const run = (Tb, h) => { const reinf = Object.assign({}, B.defaults().reinf, { a1: z, v: z }); if (h) reinf.h = h;
    return B.run({ span: 8, rise: 6, T: 12, Tb, W: 12, fills: [3], method: 'cm2017', reinf }).checks.filter(c => !c.advisory && c.ratio > 1 + 1e-9).map(c => c.id + '/' + c.mem).join(','); };
  is('culvert: 10 in. bottom under a 12 in. top slab fails (CM 3.5.3)', run(10), 'thick/bot');
  is('culvert: #8 longitudinal bars over #6 main bars fail (CM 3.5.11)', run(13, { bar: '#8', s: 12 }), 'lbar/h');
  is('culvert: longitudinal bars at 14 in. fail (CM 3.5.11)', run(13, { bar: '#6', s: 14 }), 'smax/h');
  is('culvert: the same culvert detailed to the manual passes', run(13), '');
});

guard('Audit batch 2: concrete girder shear rated both ways', () => {
  const P = load('concrete-line-girder').PPCHECK, r = P.run(clgEngineModel(fixture('clg-dg34.json'))), rows = r.rating.rows.filter(q => / shear$/.test(q.lim));
  const both = rows.filter(q => rows.some(o => o !== q && Math.abs(o.x - q.x) < 1e-6));
  is('shear rating: rows in both directions where live load acts both ways', both.length > 0 && both.every(q => q.dir === '+V' || q.dir === '−V'), true);
  const s = r.rating.summary.find(q => / shear$/.test(q.lim));
  near('shear rating: the summary takes the lower of the two directions', s.inv.inv, Math.min(...rows.map(q => q.inv)), 1e-9);
});

guard('Audit batch 2: steel', () => {
  const G = load('steel-2d-grillage').G2D, opt = { IM: 0.33, spacings: [14, 18, 22, 26, 30], defl: true };
  const tri = Array.from({ length: 11 }, (_, i) => Array(13).fill(5 - Math.abs(i - 5)));
  near('deflection: the design truck alone, not the tandem (3.6.1.3.2), 32 x 5 x 1.33 x 1.2', G.llPlace(tri, 2, 13, opt)[1].defl, 32 * 5 * 1.33 * 1.2, 1e-6, 'hand: 255.36');
  // permit: its own bimoment and factors for lateral bending
  const F = G.build({ mode: 'concentric', concentric: { R: 450, turn: 'L', nG: 3, spacing: 9, spans: [90], skews: [0, 0], ext: 0, crossframes: { spacing: 18 } } });
  const R = G.analyze(F, { crossframe: { diag: { shape: 'L6X6X1/2' } } });
  const LL = G.liveLoad(R, { permit: { vehicles: [{ name: 'P', w: [60, 60, 60], s: [14, 14] }], single: true, lane: false, gDesign: 1.35 } });
  const other = structuredClone(LL); for (const q of other.out) if (q.kind === 'B') { q.max = q.pMax * 1.35 / 1.75; q.min = q.pMin * 1.35 / 1.75; }
  near('permit lateral bending: 1.35 x the permit bimoment, G1 segment 3, ksi', G.girderModel(R, LL, 'G1', {}).m.ext.flPermit.str[2], G.girderModel(R, other, 'G1', {}).m.ext.fl.str[2], 1e-9, 'audit replay');
  // Steel Line Girder
  const sc = load('steel-line-girder'), S = sc.LGCheck, m = structuredClone(sc.LG_EXAMPLES.nsba2);
  m.sections.length = 1; m.pour.on = false; m.loads = { dc1: 1, dc2: 0.25, dw: 0.125, selfWeight: false, misc: 0, steelAdd: 0 };
  m.spans = [90]; m.ranges = [{ from: 0, to: 90, sec: 'S1' }]; m.bracing.locs = '0 15 30 45 60 75 90';
  Object.assign(m.df, { roadway: 22, overrideM: 0, overrideV: 0, S: 6, Ng: 4, de: 2, skew: 45 });
  const off = S.run(structuredClone(m));
  near('skew 45°: support LL shear without the correction, kip', off.pois[0].VLL[1][0], 75.708, 0.01, 'audit S11');
  is('skew 45°: the shear correction left off is flagged', off.dfSpan[0].pos.warn.some(w => /^Skewed supports/.test(w)), true);
  m.df.skewShear = true; near('skew 45°: with the correction, kip', S.run(structuredClone(m)).pois[0].VLL[1][0], 91.060, 0.01, 'audit S11');
  m.df.skewShear = false; Object.assign(m.df, { roadway: 40, S: 11, skew: 0, overrideM: 1, overrideV: 1 }); m.deck.beff = 132;
  const cp = structuredClone(m); Object.assign(cp.sections[0], { cpbB: 12, cpbT: 0.75 }); cp.sections.push(Object.assign({}, cp.sections[0], { id: 'plain', cpbB: 0, cpbT: 0 }));
  cp.ranges = [{ from: 0, to: 22.5, sec: 'plain' }, { from: 22.5, to: 67.5, sec: 'S1' }, { from: 67.5, to: 90, sec: 'plain' }]; cp.fatigue.adtt = 1000;
  const cr = S.run(structuredClone(cp)), end = cr.checks.filter(c => c.cat === 'fatigue' && c.x === 22.5 && /End of bottom cover plate/.test(c.what));
  is('fatigue: the end of a welded cover plate is a Category E′ detail (1.25 in. flange)', end.length > 0 && end.every(c => /Category E'/.test(c.note)), true);
  is('MDX file: cover plates left out are named', sc.MDXWrite.write(cp, cr, {}).notes.some(t => /Cover plates are not written \(22\.5–67\.5 ft\)/.test(t)), true);
});


guard('Audit back-check (December 2026)', () => {
  const G = load('steel-2d-grillage').G2D, opt = { IM: 0.33, spacings: [14], defl: true };
  const flat = W => { const nt = Math.floor(W) + 1; return G.llPlace(Array.from({ length: 51 }, () => Array(nt).fill(1)), 2, nt, Object.assign({ W }, opt))[1]; };
  for (const W of [20.25, 20.5, 22.25, 23.75]) {
    const r = flat(W);
    near('lanes: a ' + W + ' ft roadway carries two half-width lanes, 2 x (72 x 1.33 + 64)', r.v, 2 * (72 * 1.33 + 64), 1e-6, 'back-check 08-1');
    is('lanes: and its deflection is a number', Number.isFinite(r.defl) && r.defl > 0, true);
  }
  near('fatigue: a 9 ft roadway takes the fatigue truck centred, 72 x 1.15', flat(9).fat, 72 * 1.15, 1e-6, 'back-check 08-2');
  let err = ''; try { flat(5); } catch (e) { err = e.message; }
  is('a 5 ft roadway is refused for highway loading (narrower than the wheel gauge)', /narrower than a truck’s 6 ft wheel gauge/.test(err), true);
  const F = G.build({ mode: 'concentric', concentric: { R: 450, turn: 'L', nG: 3, spacing: 9, spans: [90], skews: [0, 0], ext: 0, crossframes: { spacing: 18 } } }), R = G.analyze(F, {});
  const d22 = G.deflectionChecks(R, G.liveLoad(R, { curbs: { L: 1.5, R: 1.5 } }), 800);
  is('curved 22 ft roadway: every girder has a deflection (not zero)', d22.length > 0 && d22.every(q => q.defl > 0), true);
  const L9 = G.liveLoad(R, { curbs: { L: 8, R: 8 } });
  is('curved 9 ft roadway: the fatigue truck is placed', L9.out.some(q => Math.abs(q.fatMax || 0) > 1), true);
  // Steel Line Girder studs: whole rows counted; a plate end inside a region gets its own force check
  const sc = load('steel-line-girder'), S = sc.LGCheck, m = structuredClone(sc.LG_EXAMPLES.nsba2);
  m.sections.length = 1; m.pour.on = false; m.loads = { dc1: 1, dc2: 0.25, dw: 0.125, selfWeight: false, misc: 0, steelAdd: 0 };
  m.spans = [90]; m.bracing.locs = '0 15 30 45 60 75 90'; Object.assign(m.df, { roadway: 40, overrideM: 1, overrideV: 1, S: 11, Ng: 4, de: 2, skew: 0 }); m.deck.beff = 132; m.fatigue.adtt = 0;
  Object.assign(m.sections[0], { cpbB: 12, cpbT: 0.75 }); m.sections.push(Object.assign({}, m.sections[0], { id: 'plain', cpbB: 0, cpbT: 0 }));
  m.ranges = [{ from: 0, to: 22.5, sec: 'plain' }, { from: 22.5, to: 67.5, sec: 'S1' }, { from: 67.5, to: 90, sec: 'plain' }];
  const st = sc.LGElev.studs(m, S.run(structuredClone(m)), {});
  is('studs: provided counts are whole rows times studs per row', st.regions.every(r => r.nProv % st.n === 0), true);
  const sub = st.regions.filter(r => r.at === 22.5 || r.at === 67.5);
  near('studs: from the plate end to the support, the plain section force / Qr', sub.length === 2 ? sub[0].nReq : 0, 50 * (16 * 1.25 + 42 * 0.5 + 14 * 0.75) / st.Qr, 1e-6, 'back-check S03');
  is('studs: and those are met', sub.every(r => r.ok), true);
});
(async () => {
  // the .xlsx writer (stored, as Node's VM here has no CompressionStream): a zip the platform's own reader opens
  if (globalThis.__csi) await (async () => { try {
    const { G, T } = globalThis.__csi, b = await G.csiWorkbook(T), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let e = b.length - 22; while (e > 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const names = [];
    for (let k = 0; k < n; k++) { const L = dv.getUint16(p + 28, true), x = dv.getUint16(p + 30, true), c = dv.getUint16(p + 32, true); names.push(new TextDecoder().decode(b.subarray(p + 46, p + 46 + L))); p += 46 + L + x + c; }
    is('CSiBridge workbook: a zip with the workbook, its sheets and shared strings', ['[Content_Types].xml', 'xl/workbook.xml', 'xl/sharedStrings.xml'].every(f => names.includes(f)) && names.filter(f => /worksheets\/sheet/.test(f)).length === Object.keys(T).length, true);
    const wb = new TextDecoder().decode(b), i = wb.indexOf('<sheets>');
    is('CSiBridge workbook: joint coordinates sheet present', wb.slice(i, wb.indexOf('</sheets>')).includes('name="Joint Coordinates"'), true);
  } catch (err) { is('CSiBridge workbook', err.message, 'no error'); } })();
  // elevation drawings: the page's SVG read back into primitives, and DXF coordinates through the drawing's map
  if (globalThis.__book) { const G = globalThis.__book.G, P = G.svgPrims('<svg viewBox="0 0 200 100"><rect class="xe-g" x="10" y="20" width="30" height="5"/><line x1="10" y1="90" x2="110" y2="90" stroke="var(--ink)"/><text class="xe-t" transform="translate(50,40) rotate(-90)" text-anchor="middle">A &amp; B</text><path d="M60 80l-6 10h12z" fill="#000"/></svg>');
    is('elevation drawings: SVG read into primitives (rect, line, text, path)', P.prims.map(q => q.t).join(','), 'poly,line,text,poly');
    is('elevation drawings: text keeps its transform and entities', [P.prims[2].p.join(','), P.prims[2].rot, P.prims[2].s].join('|'), '50,40|-90|A & B');
    const dx = G.primsDXF([{ P, map: { ox: 10, oy: 90, k: 2 }, layer: () => 'L' }], 'in').split('\n'), i = dx.indexOf('LINE');
    is('elevation drawings: DXF line in drawing units (px = ox + x k, py = oy - y k)', [dx[i + 4], dx[i + 6], dx[i + 10], dx[i + 12]].map(Number).join(','), '0,0,50,0');
    is('elevation drawings: the path closes as a polygon', P.prims[3].close && P.prims[3].pts.length === 3, true); }
  // CSiBridge Companion: the grillage's map of names and grid results, read back against a results workbook made here
  if (globalThis.__csi) await (async () => { try {
    const { G, RT, F, AT } = globalThis.__csi, files = ['steel', 'long', 'short'].map(w => ({ name: w + '.xlsx', model: G.csiModel(F, AT, RT, w, {}) }));
    const map = JSON.parse(JSON.stringify(G.companionMap(F, AT, RT, files, { name: 'T' })));
    is('companion map: every CSiBridge cross-frame member named, with its grid frame', map.frames.length === files[0].model.XF.length && map.frames.every(f => F.crossframes.some(c => c.id === f.cf)), true);
    is('companion map: a map the grillage writes passes the Companion checks', (() => { try { load('csi-companion').CSC.checkMap(map); return ''; } catch (e) { return e.message; } })(), '');
    const sumR = c => Object.values(map.grid[c].reac).reduce((s, v) => s + v, 0);
    is('companion map: the grid carries each test truck whole (72 kip)', Object.keys(map.grid).filter(c => /^TR_/.test(c)).every(c => Math.abs(sumR(c) - 72) < 0.01), true);
    near('companion map: DC1 steel reactions are the grid stage\'s, kip', sumR('DC1_STEEL'), RT.res.steel.reac.reduce((s, r) => s + r.R, 0), 0.01);
    const C = load('csi-companion').CSC, cut = map.models[0].cuts.find(c => c.label === '1.5'), fr = map.frames[0], b0 = map.bearings[0];
    const shells = []; cut.segs.forEach(s => s.areas.forEach(a => [s.a, s.b].forEach(j => shells.push(['A', a, j, 'DC1_STEEL', 2, 2, 0]))));
    const sheets = [{ name: 'a', rows: [['TABLE:  Element Forces - Frames'], ['Frame', 'Station', 'OutputCase', 'P'], ['Text', 'ft', 'Text', 'Kip'], [fr.name, 0, 'DC1_STEEL', 0.8 * map.grid.DC1_STEEL.frames[fr.name]]] },
      { name: 'b', rows: [['TABLE:  Joint Reactions'], ['Joint', 'OutputCase', 'F3'], ['Text', 'Text', 'Kip'], [b0.joint, 'DC1_STEEL', map.grid.DC1_STEEL.reac[b0.joint]]] },
      { name: 'c', rows: [['TABLE:  Element Forces - Area Shells'], ['Area', 'Joint', 'OutputCase', 'F11', 'F22', 'F12'], ['Text', 'Text', 'Text', 'Kip/ft', 'Kip/ft', 'Kip/ft'], ...shells.map(r => r.slice(1))] }];
    const D = C.newData(); await C.addWorkbook(D, map, await G.xlsxSheets(sheets), 'r.xlsx'); const K = C.compare(map, D), c1 = K.byCase.DC1_STEEL;
    near('companion: a member read by its CSiBridge name (CSi / grid)', c1.frames[0].csi / c1.frames[0].grid, 0.8, 1e-9);
    near('companion: a reaction read by its joint (CSi / grid)', c1.reac[0].csi / c1.reac[0].grid, 1, 1e-9);
    const x = c1.cuts.find(q => q.c === cut), L = cut.segs.map(s => { const a = cut.joints[s.a], b = cut.joints[s.b]; return { l: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), z: (a[2] + b[2]) / 2 - cut.zNA }; });
    near('companion: a section cut with 2 kip/ft along the girder everywhere carries N = 2 x its edge lengths', x.Nc, 2 * L.reduce((s, q) => s + q.l, 0), 1e-9);
    near('companion: and M = -2 x the first moment of its edges about the neutral axis', x.Mc, -2 * L.reduce((s, q) => s + q.l * q.z, 0), 1e-9);
    is('companion: cuts with no shell results report no moment (not a partial one)', c1.cuts.filter(q => q.c !== cut).every(q => q.Mc == null), true);
    // a pedestrian bridge: the maintenance vehicle in place of the HL-93 truck, and 90 psf between the railings on every span
    const AP = JSON.parse(JSON.stringify(AT)); AP.ll = { design: 'ped', clear: 12, curbL: 1.5, curbR: 1.5 };
    const MP = G.csiModel(F, AP, RT, 'short', {}), names = MP.CASES.map(c => c.name);
    is('pedestrian bridge: H10 vehicles (clear width 12 ft) and no HL-93 truck', names.some(n => /^H10_S1_/.test(n)) && !names.some(n => /^TR_/.test(n)) && names.includes('PED_90PSF'), true);
    is('pedestrian bridge: each H10 test vehicle weighs 20 kip', MP.CASES.filter(c => /^H10_/.test(c.name)).every(c => Math.abs(c.joints.reduce((s, q) => s + q.P, 0) - 20) < 1e-6), true);
    const PJ2 = new Map(MP.J.map(j => [j.id, j])); let dA = 0; MP.SH.filter(q => q.part === 'deck').forEach(q => { const p = q.j.map(j => PJ2.get(j)), tri = (a, b, c) => Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2; dA += tri(p[0], p[1], p[2]) + tri(p[0], p[2], p[3]); });
    const ped = MP.CASES.find(c => c.name === 'PED_90PSF'), Ped = 0.09 * dA + ped.joints.reduce((s, q) => s + q.P, 0);
    const mapP = G.companionMap(F, AP, RT, [{ name: 'n.xlsx', model: MP }], {}), gP = Object.values(mapP.grid.PED_90PSF.reac).reduce((s, v) => s + v, 0);
    near('pedestrian load: the grid carries what CSiBridge is given (90 psf less the edge strips), kip', gP / Ped, 1, 0.005);
    const Lg = F.girders.find(g => g.id === F.order[0]).L; near('pedestrian load: about 90 psf over the deck less 1.5 ft at each edge, kip', Ped / (0.09 * (dA - 3 * Lg)), 1, 0.05);
  } catch (err) { is('CSiBridge companion', err.message, 'no error'); } })();
  if (globalThis.__book) await (async () => { try {
    const { G, ctx } = globalThis.__book, txt = u => Buffer.from(u).toString('latin1');
    const sm = txt(await G.calcBook(Object.assign({}, ctx, { mode: 'summary' }))), fb = txt(await G.calcBook(Object.assign({}, ctx, { mode: 'full' })));
    const pages = t => (t.match(/\/Type\s*\/Page[^s]/g) || []).length;
    is('calculation book: summary and full book are PDFs', /^%PDF-1\.4/.test(sm) && /%%EOF\s*$/.test(sm) && /^%PDF-1\.4/.test(fb), true);
    is('calculation book: the full book is longer than the summary (pages)', pages(fb) > pages(sm) && pages(sm) >= 2, true);
  } catch (err) { is('calculation book', err.message, 'no error'); } })();
  // audit batch 3 (December 2026): Companion imports are checked whole (units, columns, numbers), conflicts held out,
  // incomplete cases and sign reversals reported
  await (async () => { try {
    const G = load('steel-2d-grillage').G2D, C = load('csi-companion').CSC, k = 'DC1_STEEL';
    const cut = { t: [1, 0], g: 'G1', label: 'mid', dj: 'J', zNA: 0, joints: { a: [0, 0, -1], b: [0, 0, 2] }, segs: [{ kind: 'v', a: 'a', b: 'b', areas: ['A'] }] };
    const map = { frames: [{ name: 'F' }, { name: 'F2' }], bearings: [{ joint: 'J' }, { joint: 'J2' }], models: [{ which: 'steel', el: {}, cuts: [cut], cases: [k, 'DW'] }], grid: {} };
    for (const c of [k, 'DW']) map.grid[c] = { frames: { F: 10, F2: 10 }, reac: { J: 5, J2: 5 }, M: {}, w: {} };
    const T = (name, f, u, rows) => ({ name: name.slice(0, 20), rows: [['TABLE:  ' + name], f, u, ...rows] }), wb = s => G.xlsxSheets(s);
    const fail = async (D, sheets, p) => { try { await C.addWorkbook(D, map, await wb(sheets), 'x.xlsx', p); return ''; } catch (e) { return e.message; } };
    let D = C.newData();
    await C.addWorkbook(D, map, await wb([T('Joint Displacements', ['Joint', 'OutputCase', 'U3'], ['Text', 'Text', 'in'], [['J', k, -1]]), T('Joint Reactions', ['Joint', 'OutputCase', 'F3'], ['Text', 'Text', 'KN'], [['J', k, 100], ['J2', k, 100]])]), 'u.xlsx');
    let K = C.compare(map, D);
    near('companion units: a 1 in. deflection read in inches stays 1 in.', K.byCase[k].cuts[0].wc, 1, 1e-9, 'audit S08: was 12');
    near('companion units: 100 kN reads as 22.48 kip', K.byCase[k].reac[0].csi, 100 / 4.4482216, 1e-6, 'audit 03-2');
    D = C.newData();
    is('companion: a #VALUE! cell rejects the workbook', /could not be read: Joint Reactions, row 5: F3 "#VALUE!"/.test(await fail(D, [T('Joint Reactions', ['Joint', 'OutputCase', 'F3'], ['Text', 'Text', 'Kip'], [['J', 'D', 100], ['Z', 'E', '#VALUE!']])])), true);
    is('companion: and leaves nothing of it behind', D.reac.size + D.files.length + D.cases.size, 0);
    is('companion: a unit it does not read rejects the workbook', /not a unit this page reads/.test(await fail(D, [T('Joint Reactions', ['Joint', 'OutputCase', 'F3'], ['Text', 'Text', 'kN-m'], [['J', 'D', 100]])])), true);
    is('companion: a table without OutputCase is rejected', /no OutputCase column/.test(await fail(D, [T('Joint Reactions', ['Joint', 'F3'], ['Text', 'Kip'], [['J', 100]])])), true);
    let once = true; await fail(D, [T('Joint Reactions', ['Joint', 'OutputCase', 'F3'], ['Text', 'Text', 'Kip'], [['J', 'D', 50]])], () => { if (once) { once = false; throw new Error('stop'); } });
    is('companion: a read that fails part way keeps nothing', D.reac.size, 0);
    D = C.newData(); for (const v of [100, 200]) await C.addWorkbook(D, map, await wb([T('Joint Reactions', ['Joint', 'OutputCase', 'F3'], ['Text', 'Text', 'Kip'], [['J', k, v], ['J2', k, v]])]), 'c' + v + '.xlsx');
    K = C.compare(map, D); is('companion: two workbooks with different results hold the case out', K.cases[0].conflict && !K.cases[0].have && D.conflicts.length === 2, true);
    D = C.newData(); await C.addWorkbook(D, map, await wb([T('Element Forces - Frames', ['Frame', 'OutputCase', 'P'], ['Text', 'Text', 'Kip'], [['F', k, 10], ['F2', k, 10], ['F', 'DW', 5]])]), 'f.xlsx');
    K = C.compare(map, D); is('companion: no factored dead load while a member force is missing (not zero)', K.comb === null && K.deadMissing.join() === 'DW', true);
    D = C.newData(); await C.addWorkbook(D, map, await wb([T('Element Forces - Frames', ['Frame', 'OutputCase', 'P'], ['Text', 'Text', 'Kip'], [['F', k, -20], ['F2', k, 10]])]), 'r.xlsx');
    K = C.compare(map, D); is('companion: a force reversed in sign is counted apart, not in the ratio', K.cases[0].rev === 1 && K.cases[0].med === 1, true);
    D = C.newData(); await C.addWorkbook(D, map, await wb([T('Joint Reactions', ['Joint', 'OutputCase', 'F3'], ['Text', 'Text', 'Kip'], [['J', k, 5]])]), 'p.xlsx');
    is('companion: ΣR is not shown from part of the bearings', C.compare(map, D).cases[0].Rc, null);
    // back-check 03-2 and 03-10: a blank name rejects the workbook; a map with an empty dictionary, a repeated name or a joint it does not list is refused
    D = C.newData();
    is('companion: a blank joint name rejects the workbook', /Joint Reactions, row 5: Joint is blank/.test(await fail(D, [T('Joint Reactions', ['Joint', 'OutputCase', 'F3'], ['Text', 'Text', 'Kip'], [['J', k, 5], ['', k, 5]])])), true);
    is('companion: a blank load case name rejects the workbook', /row 4: OutputCase is blank/.test(await fail(D, [T('Element Forces - Frames', ['Frame', 'OutputCase', 'P'], ['Text', 'Text', 'Kip'], [['F', ' ', 10]])])), true);
    const bad = f => { const m = JSON.parse(JSON.stringify(map)); f(m); try { C.checkMap(m); return ''; } catch (e) { return e.message; } };
    is('companion map: a null grid dictionary is refused', /grid results for DW are not complete/.test(bad(m => { m.grid.DW.reac = null; })), true);
    is('companion map: a cross-frame listed twice is refused', /cross-frame F is listed twice/.test(bad(m => { m.frames[1].name = 'F'; })), true);
    is('companion map: a shell edge on a joint the cut does not list is refused', /names a joint it does not list/.test(bad(m => { m.models[0].cuts[0].segs[0].b = 'zz'; })), true);
    is('companion map: the test map itself is accepted', bad(() => {}), '');
  } catch (err) { is('Audit batch 3: Companion', err.message, 'no error'); } })();
  // audit batch 4 (December 2026): file readers fail fast and whole on damaged or crafted input
  await (async () => { try {
    const G = load('steel-2d-grillage').G2D, C = load('csi-companion').CSC;
    // DXF: an arc to 1e9 degrees is one turn, not 500 million points; missing or infinite coordinates are named
    const dxf = ents => ['0', 'SECTION', '2', 'ENTITIES', ...ents.flat(), '0', 'ENDSEC', '0', 'EOF'].join('\n');
    const t0 = Date.now(), arc = G.readDXF(dxf([['0', 'ARC', '8', 'G', '10', '0', '20', '0', '40', '1', '50', '0', '51', '1000000000']]));
    is('DXF: an arc of 1e9 degrees reads as at most one turn, quickly', arc.entities[0].pts.length <= 182 && Date.now() - t0 < 2000, true);
    const err = t => { try { G.readDXF(t); return ''; } catch (e) { return e.message; } };
    is('DXF: a LINE without its end point is refused by entity', /Entity 1 \(LINE\) has no finite value for group code 11/.test(err(dxf([['0', 'LINE', '8', 'G', '10', '0', '20', '0', '21', '5']]))), true);
    is('DXF: an ARC with a radius of 1e309 is refused', /no finite value for group code 40/.test(err(dxf([['0', 'ARC', '8', 'G', '10', '0', '20', '0', '40', '1e309', '50', '0', '51', '90']]))), true);
    is('DXF: layer names are plain keys (a layer called constructor counts once)', G.readDXF(dxf([['0', 'LINE', '8', 'constructor', '10', '0', '20', '0', '11', '1', '21', '0']])).layers.constructor, 1);
    // Companion: a map is checked whole before it is used
    const mapErr = j => { try { C.checkMap(j); return ''; } catch (e) { return e.message; } };
    is('companion: a map with only its kind is refused before it replaces anything', /no cross-frame list/.test(mapErr({ kind: 'bridge-se-csi-companion-map' })), true);
    // Companion: damaged workbooks
    const good = await G.xlsxSheets([{ name: 'a', rows: [['TABLE:  Joint Reactions'], ['Joint', 'OutputCase', 'F3'], ['Text', 'Text', 'Kip'], ['J', 'D', 1]] }]);
    const zerr = b => { try { C.zipEntries(b); return ''; } catch (e) { return e.message; } };
    const bad = good.slice(); const e = bad.length - 22, cd = bad[e + 16] | bad[e + 17] << 8 | bad[e + 18] << 16 | bad[e + 19] << 24; bad[cd] = 0;
    is('workbook: a zip directory entry without its signature is refused', /damaged/.test(zerr(bad)), true);
    const m9 = good.slice(); m9[cd + 10] = 9; is('workbook: a compression method other than stored or deflate is refused', /compression this page does not read/.test(zerr(m9)), true);
    // a sheet cut off inside its last row is refused rather than read without that row
    const cut = good.slice(), txt = new TextDecoder('latin1').decode(cut), at = txt.lastIndexOf('</row>');
    new TextEncoder().encode('<row >').forEach((c, i) => { cut[at + i] = c; });
    let msg = ''; try { await C.readTables(cut, () => () => {}); } catch (e) { msg = e.message; }
    is('workbook: a part whose bytes no longer match its check value is refused as damaged (back-check 03-5)', /damaged: xl\/worksheets\/sheet1\.xml does not match/.test(msg), true);
    // the same cut with its check values made to match (as a writer that stopped part way might leave it): the row check still holds
    const r16 = (b, o) => b[o] | b[o + 1] << 8, r32 = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0, w32 = (b, o, v) => { for (let k = 0; k < 4; k++) b[o + k] = v >>> (8 * k) & 255; };
    const crc = u => { let c = 0xFFFFFFFF; for (const x of u) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; } return (c ^ 0xFFFFFFFF) >>> 0; };
    for (let k = 0, q = r32(cut, cut.length - 6); k < r16(cut, cut.length - 12); k++) { const cs = r32(cut, q + 20), off = r32(cut, q + 42), lo = off + 30 + r16(cut, off + 26) + r16(cut, off + 28);
      if (r16(cut, q + 10) === 0) { const v = crc(cut.subarray(lo, lo + cs)); w32(cut, q + 16, v); w32(cut, off + 14, v); } q += 46 + r16(cut, q + 28) + r16(cut, q + 30) + r16(cut, q + 32); }
    msg = ''; try { await C.readTables(cut, () => () => {}); } catch (e) { msg = e.message; }
    is('workbook: a sheet that ends part way through a row is refused', /ends part way through a row/.test(msg), true);
    // compressed parts (Excel's usual form): the workbook rezipped with deflate; then one byte of the sheet's check value changed
    const zlib = require('zlib'), stored = await G.xlsxSheets([{ name: 'a', rows: [['TABLE:  Joint Reactions'], ['Joint', 'OutputCase', 'F3'], ['Text', 'Text', 'Kip'], ...Array.from({ length: 4000 }, (_, i) => ['J' + i, 'D', i])] }]);
    const rezip = ents => { const loc = [], dir = []; let at = 0;
      ents.forEach(x => { const nm = Buffer.from(x.name), z = zlib.deflateRawSync(x.data), h = Buffer.alloc(30), d = Buffer.alloc(46);
        h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc(x.data), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(x.data.length, 22); h.writeUInt16LE(nm.length, 26);
        d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(20, 4); d.writeUInt16LE(20, 6); d.writeUInt16LE(8, 10); d.writeUInt32LE(crc(x.data), 16); d.writeUInt32LE(z.length, 20); d.writeUInt32LE(x.data.length, 24); d.writeUInt16LE(nm.length, 28); d.writeUInt32LE(at, 42);
        loc.push(h, nm, z); dir.push(d, nm); at += 30 + nm.length + z.length; });
      const cdb = Buffer.concat(dir), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(ents.length, 8); end.writeUInt16LE(ents.length, 10); end.writeUInt32LE(cdb.length, 12); end.writeUInt32LE(at, 16);
      return new Uint8Array(Buffer.concat([...loc, cdb, end])); };
    const big = rezip(C.zipEntries(stored));
    let nBig = 0; await C.readTables(big, () => () => { nBig++; });
    is('workbook: a compressed sheet passes its size and check value and is read whole', C.zipEntries(big).every(x => x.method === 8) && nBig === 4000, true);
    const bigBad = big.slice(), sheet = C.zipEntries(bigBad).findIndex(x => /sheet1\.xml$/.test(x.name)); let q = r32(bigBad, bigBad.length - 6);
    for (let k = 0; k < sheet; k++) q += 46 + r16(bigBad, q + 28) + r16(bigBad, q + 30) + r16(bigBad, q + 32);
    bigBad[q + 16] ^= 1; msg = ''; try { await C.readTables(bigBad, () => () => {}); } catch (e) { msg = e.message; }
    is('workbook: a compressed sheet whose check value does not match is refused as damaged', /damaged: xl\/worksheets\/sheet1\.xml/.test(msg), true);
  } catch (err) { is('Audit batch 4: file readers', err.message, 'no error'); } })();
  // back-check (December 2026): equal-length beams keep their own refined LFD losses; reverse shear without Vp
  await (async () => { try {
    const P = load('concrete-line-girder').PPCHECK, m = clgEngineModel(fixture('clg-dg34.json'));
    m.code = 'lfd'; m.continuous = true; m.spans = [80, 100, 100, 160]; m.lfd = Object.assign({}, m.lfd, { losses: 'refined' });
    const r = P.run(m), b = r.losses.byBeam, at = x => r.pois.find(q => Math.abs(q.x - x) < 1e-6).Fs;
    is('refined LFD: the two 99 ft beams have different losses', Math.abs(b[1].fpe - b[2].fpe) > 0.5, true);
    near('refined LFD: prestress force in the second 99 ft beam uses its own f_pe, kip', at(230), 1572.432, 0.01, 'back-check 08-3: was 1582.506');
    near('refined LFD: the first keeps its own, kip', at(130), 1582.506, 0.01);
    const L = P.run(clgEngineModel(fixture('clg-dg34.json'))), rows = L.rating.rows.filter(q => / shear$/.test(q.lim));
    const pair = [...new Set(rows.map(q => q.x))].map(x => rows.filter(q => q.x === x)).find(g => g.length === 2);
    is('shear rating: the reverse direction has the smaller resistance (Vp works against it)', !!pair && pair[1].cap < pair[0].cap, true);
    // Companion: a repeated result inside one workbook with a different value holds the case out
    const G = load('steel-2d-grillage').G2D, C = load('csi-companion').CSC, k = 'DC1_STEEL';
    const map = { frames: [{ name: 'F' }], bearings: [{ joint: 'J' }, { joint: 'J2' }], models: [{ which: 'steel', el: {}, cuts: [], cases: [k] }], grid: { [k]: { frames: { F: 10 }, reac: { J: 5, J2: 5 }, M: {}, w: {} } } };
    const T = (name, f, u, rows) => ({ name: name.slice(0, 20), rows: [['TABLE:  ' + name], f, u, ...rows] });
    const D = C.newData(); await C.addWorkbook(D, map, await G.xlsxSheets([T('Joint Reactions', ['Joint', 'OutputCase', 'F3'], ['Text', 'Text', 'Kip'], [['J', k, 100], ['J', k, 200], ['J2', k, 5]])]), 'in.xlsx');
    is('companion: a repeated reaction with a different value in one workbook is a conflict', C.compare(map, D).cases[0].conflict, true);
  } catch (err) { is('Audit back-check: concrete and Companion', err.message, 'no error'); } })();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
