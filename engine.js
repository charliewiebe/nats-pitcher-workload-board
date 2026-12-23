/* Arsenal engine: Stuff model (exported LightGBM trees), trait->movement deltas, Arsenal+, Mix+,
   matchups and Binder-style pitch calling. Pure functions; loaded by the page and by node tests. */
(function (root) {
  'use strict';
  let D = null;
  let MODEL = null;
  const CG_LABEL = { F: 'First pitch', E: 'Even 1-1', A: 'Ahead 0-1', K: 'Two strikes', B: 'Behind', X: 'Full 3-2' };
  const CG_COUNTS = { F: '0-0', E: '1-1', A: '0-1', K: '0-2 · 1-2 · 2-2', B: '1-0 · 2-0 · 2-1 · 3-0 · 3-1', X: '3-2' };
  const PT_NAME = { FF: 'Four-seam', SI: 'Sinker', FC: 'Cutter', SL: 'Slider', ST: 'Sweeper', SV: 'Slurve', CU: 'Curveball', KC: 'Knuckle curve', CS: 'Slow curve', CH: 'Change-up', FS: 'Splitter', FO: 'Forkball', SC: 'Screwball' };
  const GROUP = { FF: 'FB', SI: 'FB', FC: 'CT', SL: 'BR', ST: 'BR', SV: 'BR', CU: 'CB', KC: 'CB', CS: 'CB', CH: 'OS', FS: 'OS', FO: 'OS', SC: 'OS' };
  const TRAITS = ['velo', 'spin', 'axis', 'relh', 'rels', 'ext'];

  function init(data, model) {
    D = data;
    MODEL = model;
  }

  const plus = (x, ms) => 100 - (10 * (x - ms[0])) / ms[1];
  // Arsenal+ scale: process + results when the results term is on (2025 pitcher-sides), process only otherwise.
  const ARS = () => (D.cons.useRes !== false && D.cons.arsenalR ? D.cons.arsenalR : D.cons.arsenal);

  function treeEval(f) {
    const x = MODEL.features.map((k) => f[k]);
    let s = 0;
    for (const t of MODEL.trees) {
      let n = t[0];
      while (n[0] !== -1) n = x[n[0]] <= n[1] ? t[n[2]] : t[n[3]];
      s += n[1];
    }
    return s;
  }

  function moveRow(c) {
    const ph = ((c.axis - 180) * Math.PI) / 180;
    return [1, (c.spin * Math.cos(ph)) / 1000, (c.spin * Math.sin(ph)) / 1000, Math.cos(ph), Math.sin(ph), c.velo, c.relh, c.rels, c.ext];
  }
  function movePred(g, c) {
    const m = D.move[g];
    const x = moveRow(c);
    const dot = (b) => b.reduce((s, v, i) => s + v * x[i], 0);
    return { ivb: dot(m.ivb), hb: dot(m.hb) };
  }

  // Weekly snapshot as of the morning of `date` (latest Monday on or before it).
  function snapKey(date) {
    const keys = Object.keys(D.ars).sort();
    let k = keys[0];
    for (const x of keys) if (x <= date) k = x;
    return k;
  }

  function optMix(v0, u, gamma, kappa) {
    let lo = -10;
    let hi = 10;
    let p = u.slice();
    for (let it = 0; it < 80; it++) {
      const lam = (lo + hi) / 2;
      p = v0.map((v, i) => Math.max(0, (2 * kappa * u[i] - v - lam) / (2 * (gamma + kappa))));
      const s = p.reduce((a, b) => a + b, 0);
      if (s > 1) lo = lam;
      else hi = lam;
    }
    const s = p.reduce((a, b) => a + b, 0) || 1;
    return p.map((x) => x / s);
  }
  const mixValue = (p, v0, gamma) => p.reduce((s, x, i) => s + x * (v0[i] + gamma * x), 0);

  function defaultsForNew(t, fbc) {
    const tr = D.traits[t];
    const ff = D.traits.FF || D.traits.SI;
    const m = (k) => tr[k][0];
    return { velo: fbc.velo + (m('velo') - ff.velo[0]), spin: m('spin'), axis: m('axis'), ivb: m('ivb'), hb: m('hb'), relh: fbc.relh, rels: fbc.rels, ext: fbc.ext };
  }

  /* Arsenal for pitcher pid as of `date`, with optional player-development mods:
     mods = { t: {velo, spin, axis, relh, rels, ext}, add: [t...], drop: [t...] } */
  function arsenal(pid, date, mods) {
    mods = mods || {};
    const key = snapKey(date);
    const snap = D.ars[key] && D.ars[key][pid];
    const P = D.pitchers[pid];
    if (!snap) return null;
    const C = D.cons;
    const hand = P.t;
    const drop = new Set(mods.drop || []);
    const types = [];
    for (const [t, a] of Object.entries(snap.t)) {
      if (drop.has(t)) continue;
      const useRes = C.useRes !== false && a.r;
      types.push({ t, g: a.g, n: a.n, base: { ...a.c }, use: { R: a.u[0], L: a.u[1] }, loc: { R: a.l[0], L: a.l[1] }, useC: { R: a.uc[0], L: a.uc[1] }, locC: { R: a.lc[0], L: a.lc[1] }, zone: { R: a.z[0], L: a.z[1] }, obs: { R: a.o[0], L: a.o[1] },
        res: { R: useRes ? a.r[0] : 0, L: useRes ? a.r[1] : 0 }, resN: { R: a.rw ? a.rw[0] : 0, L: a.rw ? a.rw[1] : 0 }, resRaw: { R: a.rr ? a.rr[0] : null, L: a.rr ? a.rr[1] : null }, added: false });
    }
    const fbBase = snap.t[snap.fb] ? snap.t[snap.fb].c : types[0].base;
    for (const t of mods.add || []) {
      if (types.some((x) => x.t === t) || !D.traits[t]) continue;
      const c = defaultsForNew(t, fbBase);
      const share = 0.1;
      // A new pitch is assumed to be located like his other pitches in each count, not at league average.
      const avgLoc = (s) => { const w = types.reduce((a, x) => a + x.use[s], 0) || 1; return types.reduce((a, x) => a + x.use[s] * x.loc[s], 0) / w; };
      const avgLocC = (s) => Array.from({ length: 6 }, (_, j) => { const w = types.reduce((a, x) => a + x.useC[s][j], 0) || 1; return types.reduce((a, x) => a + x.useC[s][j] * x.locC[s][j], 0) / w; });
      const nl = { R: avgLoc('R'), L: avgLoc('L') };
      const nlc = { R: avgLocC('R'), L: avgLocC('L') };
      for (const x of types) for (const s of ['R', 'L']) {
        x.use[s] *= 1 - share;
        x.useC[s] = x.useC[s].map((v) => v * (1 - share));
      }
      types.push({ t, g: GROUP[t], n: 0, base: c, use: { R: share, L: share }, loc: nl, useC: { R: Array(6).fill(share), L: Array(6).fill(share) }, locC: nlc, zone: null, obs: { R: 0, L: 0 }, res: { R: 0, L: 0 }, resN: { R: 0, L: 0 }, resRaw: { R: null, L: null }, added: true });
    }
    // apply trait mods, move the pitch with the movement model's delta
    for (const x of types) {
      const m = mods[x.t] || {};
      const c = { ...x.base };
      for (const k of TRAITS) if (m[k] != null) c[k] = m[k];
      const d0 = movePred(x.g, x.base);
      const d1 = movePred(x.g, c);
      c.ivb = x.base.ivb + (d1.ivb - d0.ivb);
      c.hb = x.base.hb + (d1.hb - d0.hb);
      x.c = c;
      x.changed = TRAITS.some((k) => Math.abs(c[k] - x.base[k]) > 1e-9);
    }
    const fb = types.find((x) => x.t === snap.fb) || types[0];
    for (const x of types) {
      const f = { ...x.c, d_velo: x.c.velo - fb.c.velo, d_ivb: x.c.ivb - fb.c.ivb, d_hb: x.c.hb - fb.c.hb };
      const sSame = treeEval({ ...f, same: 1 });
      const sOpp = treeEval({ ...f, same: 0 });
      x.stuff = { R: hand === 'R' ? sSame : sOpp, L: hand === 'L' ? sSame : sOpp };
      x.stuff.avg = (x.stuff.R + x.stuff.L) / 2;
      x.stuffPlus = { R: plus(x.stuff.R, C.stuff), L: plus(x.stuff.L, C.stuff), avg: plus(x.stuff.avg, C.stuff) };
      x.locAvg = (x.loc.R + x.loc.L) / 2;
      x.locPlus = plus(x.locAvg, C.loc);
      // a trait change moves Stuff; the results term belongs to the pitch as thrown, so it is dropped once the pitch is changed
      const rk = x.changed ? 0 : 1;
      x.resUsed = { R: x.res.R * rk, L: x.res.L * rk };
      x.v = { R: x.stuff.R + x.loc.R + x.resUsed.R, L: x.stuff.L + x.loc.L + x.resUsed.L };
    }
    const obsR = types.reduce((s, x) => s + x.obs.R, 0);
    const obsL = types.reduce((s, x) => s + x.obs.L, 0);
    const wR = obsR + obsL > 0 ? obsR / (obsR + obsL) : 0.55;
    const sides = {};
    for (const s of ['R', 'L']) {
      const tot = types.reduce((a, x) => a + x.use[s], 0) || 1;
      const u = types.map((x) => x.use[s] / tot);
      const v = types.map((x) => x.v[s]);
      const v0 = v.map((vi, i) => vi - C.gamma * u[i]);
      const pstar = optMix(v0, u, C.gamma, C.kappa);
      const rv = u.reduce((a, ui, i) => a + ui * v[i], 0);
      const gap = mixValue(u, v0, C.gamma) - mixValue(pstar, v0, C.gamma);
      const S = u.reduce((a, ui, i) => a + ui * types[i].stuff[s], 0);
      const L = u.reduce((a, ui, i) => a + ui * types[i].loc[s], 0);
      const Rz = u.reduce((a, ui, i) => a + ui * types[i].resUsed[s], 0);
      sides[s] = { u, v, pstar, rv, gap, S, L, Rz, plus: plus(rv, ARS()) };
    }
    const mix = (k) => wR * sides.R[k] + (1 - wR) * sides.L[k];
    const rv = mix('rv');
    const gap = mix('gap');
    return {
      pid, date, key, hand, fb: snap.fb, n26: snap.n26, types, sides, wR,
      rv, arsenalPlus: plus(rv, ARS()), potentialPlus: plus(rv - gap, ARS()), gap, mixPlus: plus(gap, C.gapK || C.gap),
      stuffPlus: plus(mix('S'), C.stuffP), locPlus: plus(mix('L'), C.locP), resPlus: plus(mix('Rz'), C.resP || [0, 0.002]), res: mix('Rz'),
    };
  }

  function sideVs(hitter, hand) {
    if (hitter.b === 'S') return hand === 'R' ? 'L' : 'R';
    return hitter.b === 'L' ? 'L' : 'R';
  }
  function hitterAdj(hitter, hand, g) {
    const j = D.meta.groups.indexOf(g);
    return hitter.a.o + (hitter.a[hand] ? hitter.a[hand][j] : 0);
  }

  // Matchup: values vs this hitter, Binder-policy mix (trust region kappa), Matchup+ on the Arsenal+ scale.
  function matchup(ars, hitter) {
    const C = D.cons;
    const s = sideVs(hitter, ars.hand);
    const T = ars.types;
    const tot = T.reduce((a, x) => a + x.use[s], 0) || 1;
    const u = T.map((x) => x.use[s] / tot);
    const adj = T.map((x) => hitterAdj(hitter, ars.hand, x.g));
    const v = T.map((x, i) => x.v[s] + adj[i]);
    const v0 = v.map((vi, i) => vi - C.gamma * u[i]);
    const p = optMix(v0, u, C.gamma, C.kappa);
    const rv = mixValue(p, v0, C.gamma);
    const rvUsual = mixValue(u, v0, C.gamma);
    const order = T.map((x, i) => i).sort((a, b) => v[a] - v[b]);
    return { side: s, u, p, v, adj, rv, rvUsual, plus: plus(rv, ARS()), best: T[order[0]].t, worst: T[order[order.length - 1]].t, gain100: (rvUsual - rv) * 100 };
  }

  /* Projected arsenal for decisions: the process part (Stuff + Location) is shrunk toward the league mean by its
     pitcher-level reliability n / (n + k), k = 141 pitches from 2025 split halves; results are already shrunk. */
  const projCache = new WeakMap();
  function projected(ars) {
    if (projCache.has(ars)) return projCache.get(ars);
    const k = D.cons.kProc || 141;
    const n = ars.types.reduce((s, x) => s + (x.n || 0), 0);
    const rel = n / (n + k);
    const P0 = D.cons.arsenal[0];
    const types = ars.types.map((x) => ({ ...x, v: { R: P0 + rel * (x.stuff.R + x.loc.R - P0) + x.resUsed.R, L: P0 + rel * (x.stuff.L + x.loc.L - P0) + x.resUsed.L } }));
    const out = { ...ars, types, rel, nPitches: n };
    projCache.set(ars, out);
    return out;
  }

  // Expected pitches in this PA: league + pitcher and hitter adjustments (shrunk, studies F).
  function ppa(pid, hitter) {
    const lg = D.cons.ppaLg || 3.888;
    const p = D.pitchers[pid] ? D.pitchers[pid].pp || 0 : 0;
    return Math.max(2.6, lg + p + (hitter.pp || 0));
  }
  // Runs per PA this arsenal saves vs an average arsenal against the same hitter (positive = better than average).
  function runsSavedPA(ars, hitter, penalty) {
    const m = matchup(ars, hitter);
    const mu = ARS()[0] + hitter.a.o;
    return { rs: (mu - (m.rv + (penalty || 0))) * ppa(ars.pid, hitter), m, ppa: ppa(ars.pid, hitter) };
  }

  const SLOT_PA_SP = [3.0, 3.0, 2.9, 2.8, 2.7, 2.6, 2.5, 2.4, 2.3];
  function lineupArsenal(ars, lineup, role) {
    const C = D.cons;
    const rows = lineup.map((h, k) => ({ h, slot: k + 1, m: matchup(ars, h) }));
    let num = 0;
    let den = 0;
    for (const r of rows) {
      if (role === 'SP') {
        const pa = SLOT_PA_SP[r.slot - 1];
        const tto = (C.tto['2'] + Math.max(0, pa - 2) * C.tto['3']) / pa;
        num += pa * (r.m.rv + tto);
        den += pa;
      } else {
        num += r.m.rv;
        den += 1;
      }
    }
    const rv = num / den;
    return { rows, rv, plus: plus(rv, ARS()) };
  }

  // Binder-style page for one hitter: by count group, recommended range vs usual share; lean cells.
  function pitchCalling(ars, hitter, opts) {
    opts = opts || {};
    const C = D.cons;
    const half = opts.half ?? 0.05;
    const leanAt = opts.lean ?? 0.1;
    const s = sideVs(hitter, ars.hand);
    const T = ars.types;
    const adj = T.map((x) => hitterAdj(hitter, ars.hand, x.g));
    const rows = D.meta.cgs.map((cg, j) => {
      const tot = T.reduce((a, x) => a + x.useC[s][j], 0) || 1;
      const u = T.map((x) => x.useC[s][j] / tot);
      const v = T.map((x, i) => x.stuff[s] + x.locC[s][j] + x.resUsed[s] + adj[i]);
      const v0 = v.map((vi, i) => vi - C.gamma * u[i]);
      const p = optMix(v0, u, C.gamma, C.kappaCount ?? C.kappa);
      const cells = T.map((x, i) => ({ t: x.t, u: u[i], p: p[i], lo: Math.max(0, p[i] - half), hi: Math.min(1, p[i] + half), lean: p[i] - u[i] >= leanAt ? 'up' : u[i] - p[i] >= leanAt ? 'down' : null, v: v[i] }));
      return { cg, label: CG_LABEL[cg], counts: CG_COUNTS[cg], cells, gain100: (mixValue(u, v0, C.gamma) - mixValue(p, v0, C.gamma)) * 100 };
    });
    // where each pitch did best as thrown vs this side (reference, not a model call)
    const areas = T.map((x) => {
      if (!x.zone) return { t: x.t, z: null, best: [] };
      const z = x.zone[s];
      const idx = z.map((v, i) => i).sort((a, b) => z[a] - z[b]);
      return { t: x.t, z, best: idx.slice(0, 2) };
    });
    return { side: s, rows, areas, m: matchup(ars, hitter) };
  }

  const api = { init, treeEval, movePred, snapKey, optMix, mixValue, arsenal, matchup, lineupArsenal, pitchCalling, sideVs, plus, ppa, runsSavedPA, projected, ARS, PT_NAME, GROUP, CG_LABEL, CG_COUNTS, TRAITS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PWEngine = api;
})(typeof self !== 'undefined' ? self : this);
