/* Bullpen rankings: every reliever, every spot in the opposing order.

   For reliever r and hitter h, runs saved per PA vs an average arsenal come from the matchup model (projected
   arsenal: Stuff + Location shrunk by his pitch count, shrunk results, Binder plan vs that hitter), split into
   three parts and recalibrated on 2026 second-half pitches the model never saw (study G):
     between-pitcher quality  x lambda_B   (his average over a neutral right- and left-handed hitter)
     his own platoon split    x lambda_D   (that side minus his average)
     hitter x pitch-mix fit   x lambda_I   (this hitter's group adjustments under his plan)
     + gamma x same-handed     (league platoon advantage the model under-predicts)
   A unit then adds those up over the hitters he would face from a lineup spot:
     inning: a fresh inning, each hitter weighted by the chance he comes up (base-out chain), with
             within-outing fatigue and his pitch limit (after the three-batter minimum he isn't sent out for a
             batter he can't finish);
     three:  the three-batter minimum, hitters j, j+1, j+2;
     one:    hitter j alone.
   Uncertainty: each arm's true per-pitch value has posterior SD sqrt(tau_p^2 k_p/(n+k_p) + tau_r^2 k_r/(n+k_r));
   P(best) at a spot is estimated by drawing those offsets jointly (the same draw applies at every spot). */
(function (root) {
  'use strict';
  const MIN_ENTRY = 10;
  const UNITS = { inning: 'A full inning from this spot', three: 'The next three hitters (three-batter minimum)', one: 'This hitter only' };

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(u) { const a = Math.max(1e-12, u()); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * u()); }
  const Phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2));
  function erf(x) {
    const s = Math.sign(x);
    const a = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * a);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
    return s * y;
  }

  // ---------- tables ----------
  function LIat(D, inn, half, s, diff) {
    const dm = D.LI.dmax;
    const i = Math.min(Math.max(inn, 1), 10) - 1;
    return D.LI.tab[i][half][s][Math.max(-dm, Math.min(dm, diff)) + dm];
  }
  function WEat(D, inn, half, s, diff) {
    const dm = D.WE.dmax;
    const i = Math.min(Math.max(inn, 1), 10) - 1;
    return D.WE.tab[i][half][s][Math.max(-dm, Math.min(dm, diff)) + dm];
  }
  // within-outing Stuff change by pitch count (study B, relievers), runs per pitch
  function trajFn(D) {
    const tr = D.studies.traj.RP;
    const edges = [10, 15, 20, 25, 30, 40, 999];
    const vals = [0].concat(tr.labels.slice(1).map((l) => tr.stuff[l][0]));
    return (k) => { for (let i = 0; i < edges.length; i++) if (k < edges[i]) return vals[i]; return vals[vals.length - 1]; };
  }
  // next-day Stuff penalty by yesterday's pitches (study C), runs per pitch
  function b2bPenalty(D, y) {
    if (!y) return 0;
    const s = D.studies.dose.stuff;
    return s[y <= 15 ? 'b_le15' : y <= 25 ? 'b_16_25' : 'b_26p'][0];
  }
  // calibration from study G (point estimates; the interaction slope is capped at 1)
  function calib(D) {
    const m = D.studies.match;
    if (!m) return { B: 1, Dside: 1, I: 1, g: 0 };
    return { B: m.between[0], Dside: m.side[0], I: Math.min(1, m.inter[0]), g: m.same[0] };
  }
  // posterior SD of an arm's true per-pitch value (runs/pitch)
  function postSD(D, n) {
    const p = D.studies.proc;
    const r = D.studies.results;
    const kp = D.cons.kProc || 141.3;
    const vp = p.tau2 * kp / (n + kp);
    const vr = r.tau2 * r.k / (n + r.k);
    return Math.sqrt(vp + vr);
  }

  const NEUTRAL = (b) => ({ id: 0, nm: 'neutral', b, pp: 0, a: { o: 0, R: [0, 0, 0, 0, 0], L: [0, 0, 0, 0, 0] } });

  // per-PA pieces for one arm vs one lineup
  function armRows(D, E, r, lineup) {
    const C = calib(D);
    const pa = E.projected(r.ars);
    const pen = b2bPenalty(D, r.y);
    const mu = E.ARS()[0];
    const wR = E.matchup(pa, NEUTRAL('R')).rv;
    const wL = E.matchup(pa, NEUTRAL('L')).rv;
    const wBar = (wR + wL) / 2;
    const row = lineup.map((h) => {
      const m = E.matchup(pa, h);
      const s = m.side;
      const ws = s === 'L' ? wL : wR;
      const inter = m.rv - h.a.o - E.matchup(pa, NEUTRAL(h.b)).rv;
      const same = s === r.hand ? 1 : 0;
      const raw = ws + inter;
      const wc = mu + C.B * (wBar - mu) + C.Dside * (ws - wBar) + C.I * inter + C.g * (same - 0.5);
      const ppa = E.ppa(r.pid, h);
      return {
        rs: (mu - (wc + pen)) * ppa, // runs saved this PA (positive = better than an average arsenal)
        rsRaw: (mu - (raw + pen)) * ppa,
        ppa, side: s, same, best: m.best,
        parts: { quality: (mu - wBar) * ppa * C.B, split: -(ws - wBar) * ppa * C.Dside, fit: -inter * ppa * C.I, platoon: -C.g * (same - 0.5) * ppa, b2b: -pen * ppa },
      };
    });
    return { row, pen, rel: pa.rel, n: pa.nPitches, sd: postSD(D, pa.nPitches), wBar, mu };
  }

  // value of a unit starting at lineup spot j
  function unitValue(D, traj, a, j, unit) {
    const row = a.row;
    if (unit === 'one') {
      const c = row[j];
      return { v: c.rs, pitches: c.ppa, bf: 1, capped: false, faces: [{ slot: j, reach: 1, rs: c.rs }] };
    }
    if (unit === 'three') {
      let v = 0;
      let cond = 0;
      const faces = [];
      for (let k = 0; k < 3; k++) {
        const c = row[(j + k) % 9];
        const x = c.rs - traj(Math.round(cond)) * c.ppa;
        v += x;
        cond += c.ppa;
        faces.push({ slot: (j + k) % 9, reach: 1, rs: x });
      }
      return { v, pitches: cond, bf: 3, capped: false, faces };
    }
    // a fresh inning: chance each hitter comes up from the base-out chain
    const G = D.chain.G[0];
    let v = 0;
    let pit = 0;
    let bf = 0;
    let cond = 0;
    let capped = false;
    const faces = [];
    for (let k = 1; k < G.length; k++) {
      const reach = G[k];
      if (reach < 0.005) break;
      const c = row[(j + k - 1) % 9];
      if (k > 3 && cond + c.ppa > a.budget) { capped = reach >= 0.25; break; } // flag only if the inning is still likely going
      const x = c.rs - traj(Math.round(cond)) * c.ppa;
      v += reach * x;
      pit += reach * c.ppa;
      bf += reach;
      cond += c.ppa;
      if (reach >= 0.05) faces.push({ slot: (j + k - 1) % 9, reach, rs: x });
    }
    return { v, pitches: pit, bf, capped, faces };
  }

  // league plate appearances per inning (from the chain), to put every unit on a runs-per-9-innings scale
  const pa9 = (D) => 9 * D.chain.G[0].reduce((s, x, k) => (k ? s + x : s), 0);

  /* rel: [{pid, nm, hand, ars, budget, y, why, ...}]; lineup: 9 hitters.
     opts: {unit, includeDown, draws}. Returns arms with per-spot cells and per-spot rank orders. */
  function rank(D, E, rel, lineup, opts) {
    opts = opts || {};
    const unit = opts.unit || 'inning';
    const traj = trajFn(D);
    const PA9 = pa9(D);
    const arms = rel.map((r) => {
      const a = armRows(D, E, r, lineup);
      const avail = r.budget >= MIN_ENTRY;
      const arm = { ...a, pid: r.pid, nm: r.nm, hand: r.hand, budget: r.budget, avail, src: r };
      arm.cells = Array.from({ length: 9 }, (_, j) => {
        const c = unitValue(D, traj, { ...arm, budget: avail ? r.budget : 999 }, j, unit);
        c.r9 = (c.v / c.bf) * PA9; // runs per 9 innings better than an average arsenal, against these hitters
        c.k9 = (c.pitches / c.bf) * PA9; // pitch-to-rate factor: a per-pitch offset z moves r9 by z * k9
        return c;
      });
      return arm;
    });
    const pool = arms.map((a, i) => i).filter((i) => arms[i].avail || opts.includeDown);
    // ranks and edges at each spot
    const spots = Array.from({ length: 9 }, (_, j) => {
      const order = pool.slice().sort((x, y) => arms[y].cells[j].r9 - arms[x].cells[j].r9);
      order.forEach((i, k) => { arms[i].cells[j].rank = k + 1; });
      // edge: his value minus the best other arm's value (positive only for the top arm)
      order.forEach((i, k) => {
        const other = order[k === 0 ? 1 : 0];
        arms[i].cells[j].edge = other == null ? null : arms[i].cells[j].r9 - arms[other].cells[j].r9;
        arms[i].cells[j].vs = other == null ? null : other;
        if (other != null) {
          const ci = arms[i].cells[j];
          const co = arms[other].cells[j];
          const s = Math.hypot(arms[i].sd * ci.k9, arms[other].sd * co.k9);
          ci.pOver = s > 0 ? Phi((ci.r9 - co.r9) / s) : 0.5; // P(he is truly better than that arm)
        }
      });
      return { order };
    });
    // P(best) at each spot: joint draws of each arm's true per-pitch offset
    const nDraw = opts.draws || 3000;
    const u = rng(20261221);
    const wins = spots.map(() => new Float64Array(arms.length));
    const z = new Float64Array(arms.length);
    for (let d = 0; d < nDraw; d++) {
      for (const i of pool) z[i] = gauss(u) * arms[i].sd;
      for (let j = 0; j < 9; j++) {
        let best = -1;
        let bv = -Infinity;
        for (const i of pool) { const c = arms[i].cells[j]; const v = c.r9 - z[i] * c.k9; if (v > bv) { bv = v; best = i; } }
        if (best >= 0) wins[j][best]++;
      }
    }
    for (let j = 0; j < 9; j++) for (const i of pool) arms[i].cells[j].pBest = wins[j][i] / nDraw;
    // per-arm summary for the manager: where he matters most, where he is replaceable
    for (const i of pool) {
      const a = arms[i];
      const tops = a.cells.map((c, j) => ({ j, c })).filter((x) => x.c.rank === 1).sort((p, q) => q.c.edge - p.c.edge);
      const near = a.cells.map((c, j) => ({ j, c })).filter((x) => x.c.rank > 1 || (x.c.edge != null && x.c.edge < 0.1));
      a.mean = a.cells.reduce((s, c) => s + c.r9, 0) / 9;
      a.tops = tops.map((x) => x.j);
      a.replaceable = near.map((x) => x.j);
    }
    return { unit, arms, spots, pool };
  }

  const api = { rank, pa9, armRows, unitValue, trajFn, b2bPenalty, calib, postSD, LIat, WEat, MIN_ENTRY, UNITS, Phi };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PWRank = api;
})(this);
