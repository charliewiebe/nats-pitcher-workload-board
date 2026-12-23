/* Internal data the club would have once this is live. Everything from generate() is SIMULATED: seeded per
   pitcher, shaped by his real workload so it moves plausibly, and labelled SIM wherever it is drawn. It exists
   to show where each stream plugs in and how its published threshold would read; it never describes a real
   player's health. travel() is real: it comes from the public schedule. */
(function (root) {
  'use strict';
  // Standard-time UTC offsets of each club's home park (Arizona keeps MST, equal to Pacific during the season).
  const TZ = { ATL: -5, BAL: -5, BOS: -5, CIN: -5, CLE: -5, DET: -5, MIA: -5, NYM: -5, NYY: -5, PHI: -5, PIT: -5, TB: -5, TOR: -5, WSH: -5,
    CHC: -6, CWS: -6, HOU: -6, KC: -6, MIL: -6, MIN: -6, STL: -6, TEX: -6, COL: -7, AZ: -8, LAD: -8, LAA: -8, SD: -8, SF: -8, SEA: -8, ATH: -8 };

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const gauss = (u) => { let s = 0; for (let i = 0; i < 6; i++) s += u(); return (s - 3) * Math.SQRT2; };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
  const sd = (a) => { if (a.length < 2) return NaN; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };

  /* Real: body-clock misalignment from the schedule. Venue = home park of that day's game. Re-entrainment is
     taken as one hour per day (the convention Song et al. 2017 used). Positive = shifted east. */
  function travel(D, W) {
    const days = new Map();
    let prevTz = -5;
    let m = 0;
    let lastDay = W.dayIdx(D.games[0].d) - 1;
    for (const g of D.games) {
      const d = W.dayIdx(g.d);
      if (days.has(d)) continue;
      for (let k = lastDay + 1; k < d; k++) { m = Math.sign(m) * Math.max(0, Math.abs(m) - 1); }
      const tz = g.h ? TZ.WSH : TZ[g.opp] ?? -5;
      const shift = tz - prevTz;
      m = Math.sign(m) * Math.max(0, Math.abs(m) - 1) + shift;
      days.set(d, { day: d, venue: g.h ? 'WSH' : g.opp, tz, shift, mis: m });
      prevTz = tz;
      lastDay = d;
    }
    return days;
  }

  /* SIMULATED streams for one pitcher. ser = his real daily series (load, app, pitches, throws). */
  function generate(pid, role, ser, nDays, trav) {
    const u = rng(+pid * 7919 + 17);
    const typical = role === 'SP' ? 26 : 12;
    // pitcher-level baselines
    const B = {
      sleep: 7.6 + 0.4 * gauss(u), cmj: 38 + 4 * gauss(u), erT: 124 + 6 * gauss(u), erGain: 11 + 2.5 * gauss(u), irT: 50 + 6 * gauss(u),
      irLoss: 0, trm: 1.2 * gauss(u), flexT: 168 + 5 * gauss(u), flexDef: 1 + 1.3 * gauss(u), erN: 180 + 20 * gauss(u), ratio: 0.8 + 0.035 * gauss(u),
      torque: 72 + 8 * gauss(u), slot: 45 + 8 * gauss(u), mer: 176 + 6 * gauss(u), sep: 44 + 5 * gauss(u),
    };
    const fat = new Array(nDays).fill(0);
    let a = 0;
    for (let d = 0; d < nDays; d++) {
      const L = ser[d] ? ser[d].load : 0;
      a = a * 0.5 + L;
      fat[d] = clamp(a / (typical * 2.2), 0, 2);
    }
    const out = { sim: true, base: B, wellness: [], srpe: [], cmj: [], rom: [], str: [], torque: [], biom: [], updown: [] };
    for (let d = 14; d < nDays; d++) {
      const f = d > 0 ? fat[d - 1] : 0;
      const tr = trav && trav.get(d - 1);
      const lag = tr && tr.mis > 0 ? Math.min(1.2, tr.mis * 0.3) : 0;
      const sleep = clamp(B.sleep - lag - 0.25 * f + 0.55 * gauss(u), 4.5, 10);
      const sore = clamp(Math.round(2 + 2.6 * f + 0.9 * gauss(u)), 1, 10);
      const fatigue = clamp(Math.round(2 + 2.2 * f + (7.6 - sleep) * 0.6 + 0.9 * gauss(u)), 1, 10);
      out.wellness.push({ day: d, sleep: +sleep.toFixed(1), sore, fatigue });
      const s = ser[d];
      if (s && s.throws > 0) {
        const game = s.app;
        const rpe = clamp(Math.round((game ? (s.start ? 8.2 : 7.6) : 5) + 0.7 * gauss(u)), 2, 10);
        const min = game ? (s.start ? Math.round(s.pitches * 0.9) : 15 + Math.round(s.pitches / 2)) : 18;
        out.srpe.push({ day: d, rpe, min, load: rpe * min, game });
        const velo = 0.86 + (game ? 0.12 : 0.04) + 0.01 * gauss(u);
        const torque = B.torque * velo * (1 + 0.02 * f) * (1 + 0.025 * gauss(u));
        out.torque.push({ day: d, torque: +torque.toFixed(1), velo: +velo.toFixed(3), tpm: +(torque / velo).toFixed(1), game });
        if (game) out.biom.push({ day: d, mer: +(B.mer - 1.2 * f + 2 * gauss(u)).toFixed(1), slot: +(B.slot - 0.9 * f + 1.2 * gauss(u)).toFixed(1), sep: +(B.sep - 1.5 * f + 3 * gauss(u)).toFixed(1) });
      } else if (role === 'RP' && trav && trav.has(d) && u() < 0.12) {
        out.updown.push({ day: d, throws: 12 + Math.round(u() * 10) });
      }
      const wd = new Date(Date.UTC(2026, 1, 15) + d * 864e5).getUTCDay();
      if (wd === 1 || wd === 4) {
        const reps = [0, 1, 2].map(() => B.cmj * (1 - 0.035 * f) * (1 + 0.035 * gauss(u)));
        out.cmj.push({ day: d, h: +mean(reps).toFixed(1), reps: reps.map((x) => +x.toFixed(1)) });
      }
      if (wd === 1) {
        const post = f * 1.5;
        // adaptive pattern: more ER and less IR on the throwing side, total arc about equal (B.irGap = B.erGain)
        const erT = B.erT - 0.4 * post + 1 * gauss(u);
        const erN = B.erT - B.erGain + 1.2 * gauss(u);
        const irT = B.irT - 0.6 * post + 1 * gauss(u);
        const irN = B.irT + B.erGain + 1.2 * gauss(u);
        const tr2 = erN + irN - (erT + irT) + B.trm;
        const flexT = B.flexT - 0.5 * post + 1 * gauss(u);
        const flexN = B.flexT + B.flexDef + 1 * gauss(u);
        out.rom.push({ day: d, erT: +erT.toFixed(0), erN: +erN.toFixed(0), irT: +irT.toFixed(0), irN: +irN.toFixed(0), flexT: +flexT.toFixed(0), flexN: +flexN.toFixed(0), trmDef: +tr2.toFixed(1), erGain: +(erT - erN).toFixed(1), flexDef: +(flexN - flexT).toFixed(1) });
        if (Math.floor(d / 7) % 2 === 0) {
          const er = B.erN * (1 - 0.03 * f) * (1 + 0.03 * gauss(u));
          const ir = er / clamp(B.ratio + 0.02 * gauss(u), 0.55, 0.95);
          out.str.push({ day: d, er: Math.round(er), ir: Math.round(ir), ratio: +(er / ir).toFixed(2) });
        }
      }
    }
    return out;
  }

  // Thresholds: each points to its evidence; 'practice' marks a working cut-off where no study sets one.
  function evaluate(sim, t) {
    const flags = [];
    const before = (arr) => arr.filter((x) => x.day < t);
    const add = (id, title, detail, ev) => flags.push({ id, level: 1, title, detail, ev, sim: true });
    const w = before(sim.wellness);
    if (w.length > 28) {
      const last = w.slice(-3);
      const base = w.slice(-31, -3);
      const z = (k, sign) => (mean(last.map((x) => x[k])) - mean(base.map((x) => x[k]))) / (sd(base.map((x) => x[k])) || 1) * sign;
      const zs = z('sore', -1);
      const zf = z('fatigue', -1);
      const zsl = z('sleep', 1);
      const comp = (zs + zf + zsl) / 3;
      if (comp <= -1) add('well', `Wellness ${comp.toFixed(1)} SD below his baseline`, 'Three-day average of soreness, fatigue and sleep vs his previous four weeks. Self-reports track load changes better than most objective markers.', ['saw2016']);
      const sl = mean(last.map((x) => x.sleep));
      if (sl < 6.5) add('sleep', `Sleeping ${sl.toFixed(1)} h (3-day average)`, 'Chronically short sleep is associated with more injuries in athletes (adolescent evidence; direction only).', ['milewski2014']);
    }
    const c = before(sim.cmj);
    if (c.length >= 6) {
      const last = c[c.length - 1];
      const base = mean(c.slice(-9, -1).map((x) => x.h));
      const dpct = (last.h / base - 1) * 100;
      if (dpct <= -8) add('cmj', `Jump height ${dpct.toFixed(0)}% vs his average`, 'Average of three countermovement jumps vs his last eight tests. Cut-off ≈ 2× the typical test-to-test variation (practice); the average, not the best jump, is the sensitive measure.', ['claudino2017', 'practice']);
    }
    const r = before(sim.rom);
    if (r.length) {
      const x = r[r.length - 1];
      if (x.trmDef > 5) add('trm', `Total rotation ${x.trmDef.toFixed(0)}° short of the other side`, 'A total-rotation deficit over 5° predicted shoulder and elbow injury in professional pitchers.', ['wilk2011', 'wilk2014']);
      if (x.erGain < 5) add('er', `External rotation only ${x.erGain.toFixed(0)}° above the other side`, 'Under 5° more external rotation in the throwing shoulder: 2.2× shoulder IL placement and 4× shoulder surgery in one organization.', ['wilk2015']);
      if (x.flexDef >= 5) add('flex', `Shoulder flexion ${x.flexDef.toFixed(0)}° short`, 'A flexion deficit of 5° or more predicted elbow injury (about 2.8×).', ['wilk2014']);
    }
    const s = before(sim.str);
    if (s.length >= 2) {
      const x = s[s.length - 1];
      const d0 = (x.er / s[0].er - 1) * 100;
      if (d0 <= -10 || x.ratio < 0.7) add('str', `ER strength ${d0.toFixed(0)}% vs preseason, ER:IR ${x.ratio.toFixed(2)}`, 'Preseason external-rotation weakness and the ER:IR ratio were associated with throwing injuries. The 10% and 0.70 cut-offs are working thresholds.', ['byram2010', 'practice']);
    }
    const tq = before(sim.torque);
    if (tq.length >= 8) {
      const last = tq.slice(-2);
      const base = tq.slice(-14, -2);
      const dp = (mean(last.map((x) => x.tpm)) / mean(base.map((x) => x.tpm)) - 1) * 100;
      if (dp >= 6) add('tq', `Elbow torque per unit of velocity up ${dp.toFixed(0)}%`, 'Within-pitcher change only: the arm sensor reads low in absolute terms but is consistent for one thrower. Torque rises with fatigue at the same effort.', ['camp2017', 'okoroha2018', 'camp2021']);
    }
    const b = before(sim.biom);
    if (b.length >= 5) {
      const last = b[b.length - 1];
      const base = mean(b.slice(-8, -1).map((x) => x.slot));
      if (last.slot - base <= -3) add('slot', `Arm slot ${(last.slot - base).toFixed(1)}° lower last outing`, 'Arm slot drops with fatigue across a game. In-stadium markerless capture is about 5–6 cm from marker-based joint centres, so trends within a pitcher, not absolutes.', ['okoroha2018', 'aguinaldo2025']);
    }
    const ud = before(sim.updown).filter((x) => x.day >= t - 4);
    if (ud.length >= 2) add('updown', `Warmed up ${ud.length} times without entering (last 4 days)`, 'Warm-up and pre-entry pitches were about 45% of all pitches in one MLB club; they count as arm load even when nobody sees them.', ['erickson2023', 'zaremski2018']);
    const level = flags.length >= 2 ? 2 : flags.length;
    return { level, flags, label: ['Normal', 'Check', 'Check with staff'][level] };
  }

  const api = { generate, evaluate, travel, TZ };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PWInternal = api;
})(typeof self !== 'undefined' ? self : this);
