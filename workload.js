/* Workload model on real 2026 game data: every game pitch is real Statcast; warm-ups and
   between-game sessions are simulated at typical volumes and marked as such. */
(function (root) {
  'use strict';
  const SETTINGS = ['game', 'bullpen', 'live', 'lab'];
  const SETTING_LABEL = { game: 'In-game', bullpen: 'Bullpen', live: 'Live BP', lab: 'Pitching lab' };
  const START = Date.UTC(2026, 1, 15); // day 0 = Feb 15, 2026
  const OD = 39; // Mar 26
  const DEFAULTS = {
    version: '2.0',
    k: 0.55,
    ptFactor: { FF: 1.0, SI: 1.0, FC: 0.98, SL: 0.973, ST: 0.973, SV: 0.973, CU: 0.971, KC: 0.971, CS: 0.971, CH: 0.902, FS: 0.902, FO: 0.902, SC: 0.902 },
    ctx: { game: 1.0, bullpen: 1.0, live: 1.0, lab: 1.0 },
    warmupIntensity: 0.88,
    method: 'ewma',
    acuteN: 7,
    chronicN: 28,
    acwrHi: 1.3,
    acwrSpike: 1.5,
    acwrLo: 0.7,
    chronicFloor: 0.5,
    typicalChronic: { SP: 26, RP: 12 },
    veloDrop: 1.5,
    veloZ: 2.0,
    relHDrop: 0.17,
    relSShift: 0.2,
    variabilityRatio: 1.5,
    rpHighPitches: 20,
    warmups: { SP: 28, RP: 14 },
  };
  const LEVEL = ['Clear', 'Monitor', 'Limit', 'Rest'];
  const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
  const sd = (a) => {
    if (a.length < 2) return NaN;
    const m = mean(a);
    return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
  };
  const dayIdx = (s) => Math.round((Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) - START) / 864e5);
  const dateOf = (i) => new Date(START + i * 864e5).toISOString().slice(0, 10);
  const relT = (frac, f, P) => f * Math.max(0, 1 - P.k * (1 - Math.max(0.5, Math.min(1.08, frac))));

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function ilDays(D, pid) {
    const out = new Set();
    const id = +pid;
    for (const [d, r] of Object.entries(D.roster)) if (r.il.some((x) => x[0] === id)) out.add(dayIdx(d));
    return out;
  }

  // Real appearances + marked simulated sessions for one pitcher.
  function sessions(D, pid) {
    const apps = D.apps.filter((a) => String(a.p) === String(pid)).map((a) => ({ ...a, day: dayIdx(a.d) })).sort((a, b) => a.day - b.day);
    const il = ilDays(D, pid);
    const out = [];
    const R = rng(+pid % 100000);
    const starts = apps.filter((a) => a.s).length;
    const role = starts >= Math.max(3, apps.length * 0.4) ? 'SP' : 'RP';
    for (const a of apps) out.push({ day: a.day, setting: 'game', real: true, app: true, start: !!a.s, pk: a.pk, tm: a.tm, n: a.n, ty: a.ty, fb: a.fb, wu: a.s ? DEFAULTS.warmups.SP : DEFAULTS.warmups.RP });
    if (!apps.length) return { list: out, role, apps };
    const first = apps[0].day;
    const sim = (day, setting, n, int, note) => {
      if (il.has(day) || day < 0) return;
      out.push({ day, setting, real: false, n, int, note });
    };
    if (first <= OD + 21 && !il.has(OD)) {
      if (role === 'SP') {
        [2, 6, 10, 14].forEach((d, i) => sim(d, 'bullpen', 20 + i * 3, 0.85 + i * 0.015, 'Spring side'));
        sim(17, 'live', 25, 0.965, 'Spring live BP');
        [20, 25, 30, 35].forEach((d, i) => {
          sim(d, 'game', [30, 45, 60, 75][i], 0.975, 'Spring game');
          sim(d + 2, 'bullpen', 25, 0.9, 'Spring side');
        });
      } else {
        [2, 6, 10, 14].forEach((d) => sim(d, 'bullpen', 18, 0.86, 'Spring side'));
        sim(17, 'live', 18, 0.965, 'Spring live BP');
        [20, 23, 26, 29, 32, 35].forEach((d) => sim(d, 'game', 15, 0.975, 'Spring game'));
      }
    }
    const appDays = new Set(apps.map((a) => a.day));
    const last = apps[apps.length - 1].day;
    for (let i = 0; i < apps.length; i++) {
      const a = apps[i];
      const next = i + 1 < apps.length ? apps[i + 1].day : 999;
      if (a.s && next - a.day >= 4 && !appDays.has(a.day + 2)) sim(a.day + 2, 'bullpen', 25, 0.9, 'Side between starts');
    }
    if (role === 'RP') {
      let lastThrow = first;
      for (let d = first; d <= Math.min(last + 3, 225); d++) {
        if (appDays.has(d)) { lastThrow = d; continue; }
        if (il.has(d)) { lastThrow = d; continue; }
        if (d - lastThrow >= 4) {
          sim(d, 'bullpen', 18 + Math.round(R() * 4), 0.88, 'Side on long rest');
          lastThrow = d;
        }
      }
    }
    out.sort((a, b) => a.day - b.day);
    return { list: out, role, apps, il };
  }

  function emptyDay() {
    return { load: 0, sim: 0, by: { game: 0, bullpen: 0, live: 0, lab: 0 }, simBy: { game: 0, bullpen: 0, live: 0, lab: 0 }, throws: 0, pitches: 0, wu: 0, app: false, start: false };
  }

  function dailySeries(pr, S, nDays, P) {
    const days = Array.from({ length: nDays }, emptyDay);
    const ffac = P.ptFactor[pr.fb] ?? 1;
    for (const s of S.list) {
      if (s.day < 0 || s.day >= nDays) continue;
      const d = days[s.day];
      let L = 0;
      if (s.real) {
        for (const [t, v] of Object.entries(s.ty)) L += (P.ptFactor[t] ?? 1) * Math.max(0, v[0] - P.k * v[1]);
        L *= P.ctx.game;
        const wl = s.wu * relT(P.warmupIntensity, ffac, P) * P.ctx.game;
        d.sim += wl;
        d.simBy.game += wl;
        d.wu += s.wu;
        L += wl;
        d.throws += s.n + s.wu;
        d.pitches += s.n;
        d.app = true;
        d.start = d.start || s.start;
      } else {
        L = s.n * relT(s.int, ffac, P) * (P.ctx[s.setting] ?? 1);
        d.sim += L;
        d.simBy[s.setting] += L;
        d.throws += s.n;
      }
      d.load += L;
      d.by[s.setting] += L;
    }
    return days;
  }

  function acuteChronic(loads, P) {
    const n = loads.length;
    const A = new Array(n);
    const C = new Array(n);
    if (P.method === 'ewma') {
      const la = 2 / (P.acuteN + 1);
      const lc = 2 / (P.chronicN + 1);
      let a = 0;
      let c = 0;
      for (let i = 0; i < n; i++) {
        a = loads[i] * la + (1 - la) * a;
        c = loads[i] * lc + (1 - lc) * c;
        A[i] = a;
        C[i] = c;
      }
    } else {
      const pre = [0];
      for (const x of loads) pre.push(pre[pre.length - 1] + x);
      const sum = (from, to) => (to < 0 ? 0 : pre[to + 1] - pre[Math.max(0, from)]);
      for (let i = 0; i < n; i++) {
        A[i] = sum(i - P.acuteN + 1, i) / P.acuteN;
        if (P.method === 'rolling') C[i] = sum(i - P.chronicN + 1, i) / P.chronicN;
        else {
          const w = P.chronicN - P.acuteN;
          const end = i - P.acuteN;
          C[i] = sum(end - w + 1, end) / w;
        }
      }
    }
    return { A, C, R: A.map((a, i) => (C[i] > 1e-9 ? a / C[i] : null)) };
  }

  function startDays(series, t) {
    const out = [];
    for (let d = 0; d < Math.min(t, series.length); d++) if (series[d].start) out.push(d);
    return out;
  }
  function turnToDate(series, t) {
    const st = startDays(series, t).filter((d) => d >= OD);
    if (st.length < 4) return null;
    const last = st[st.length - 1];
    const k = t - last;
    if (k > 8) return null;
    const sum = (a, b) => { let x = 0; for (let d = a; d < b; d++) x += series[d].load; return x; };
    const prev = st.slice(-5, -1);
    const base = mean(prev.map((s, j) => sum(s, Math.min(s + k, st[st.length - prev.length + j]))));
    const cur = sum(last, t);
    return { ratio: base > 0 ? cur / base : null, cur, base, k, last };
  }
  function turnSeries(loads, starts) {
    const out = [];
    for (let j = 0; j < starts.length; j++) {
      const a = starts[j];
      const b = j + 1 < starts.length ? starts[j + 1] : Math.min(loads.length, a + 5);
      let L = 0;
      for (let d = a; d < b; d++) L += loads[d] || 0;
      const prev = out.slice(-4).filter((x) => x.full).map((x) => x.load);
      out.push({ start: a, end: b, load: L, full: j + 1 < starts.length, ratio: prev.length >= 3 ? L / mean(prev) : null });
    }
    return out;
  }

  function usage(series, t) {
    let consec = 0;
    for (let i = t - 1; i >= 0 && series[i].app; i--) consec++;
    const last4 = [1, 2, 3, 4].filter((k) => t - k >= 0 && series[t - k].app).length;
    let lastApp = null;
    for (let i = t - 1; i >= 0; i--) if (series[i].app) { lastApp = i; break; }
    return { consec, last4, lastApp, daysSinceApp: lastApp == null ? null : t - lastApp };
  }

  function performance(S, pr, t) {
    const outs = S.apps.filter((a) => a.day < t && a.fb && a.fb[6] >= 3).map((a) => ({ day: a.day, velo: a.fb[0], veloSD: a.fb[1], relH: a.fb[2], relS: a.fb[3], relSSD: a.fb[4], spin: a.fb[5], n: a.fb[6], arm: a.fb[7] ?? null, start: !!a.s }));
    const nR = S.role === 'SP' ? 2 : 3;
    const recent = outs.slice(-nR);
    const base = outs.slice(0, -nR).filter((o) => o.day >= t - 60);
    if (recent.length < nR || base.length < 4) return { outings: outs, ok: false, nRecent: nR };
    const bv = base.map((o) => o.velo);
    const dv = mean(recent.map((o) => o.velo)) - mean(bv);
    const sdv = sd(bv);
    const vr = (k) => mean(recent.map((o) => o[k]).filter((x) => x > 0)) / mean(base.map((o) => o[k]).filter((x) => x > 0));
    return {
      outings: outs, ok: true, nRecent: nR,
      base: { velo: mean(bv), veloSD: sdv, from: base[0].day, relH: mean(base.map((o) => o.relH)), relS: mean(base.map((o) => o.relS)), arm: base.every((o) => o.arm != null) ? mean(base.map((o) => o.arm)) : null },
      dVelo: dv, zVelo: sdv > 0 ? dv / sdv : 0,
      dRelH: mean(recent.map((o) => o.relH)) - mean(base.map((o) => o.relH)),
      dRelS: mean(recent.map((o) => o.relS)) - mean(base.map((o) => o.relS)),
      varVelo: vr('veloSD'), varRelS: vr('relSSD'),
    };
  }

  function recommend(level, role) {
    const rp = role === 'RP';
    return [
      rp ? 'Available for normal use.' : 'On schedule.',
      rp ? 'Available. Check the flags with staff before using him.' : 'On schedule. Review the flags with staff this week.',
      rp ? '15 pitches at most today.' : 'Modify the next outing: lower the pitch target to 80 or add a day.',
      rp ? 'Down today.' : 'Push the next outing and recheck tomorrow.',
    ][level];
  }

  function evaluate(pr, S, series, ac, t, P, fmt) {
    fmt = fmt || ((d) => 'day ' + d);
    const i = t - 1;
    const u = usage(series, t);
    const acute = ac.A[i];
    const chronic = ac.C[i];
    const turn = S.role === 'SP' ? turnToDate(series, t) : null;
    const inTurn = !!turn;
    const ratio = inTurn ? turn.ratio : ac.R[i];
    const lowBase = chronic < P.chronicFloor * P.typicalChronic[S.role];
    const perf = performance(S, pr, t);
    const flags = [];
    const add = (id, level, title, detail, ev) => flags.push({ id, level, title, detail, ev });
    const rp = S.role === 'RP';
    if (ratio != null && !lowBase) {
      if (ratio > P.acwrSpike) add('spike', 2, `Load spike: ratio ${ratio.toFixed(2)}`, `His last week is running ${Math.round((ratio - 1) * 100)}% above his base. Ratios above ${P.acwrSpike} preceded more injuries in throwing and bowling cohorts; treat it as a load-change signal, not a prediction.`, ['hulin2014', 'murray2017', 'reinold2024', 'impellizzeri2020']);
      else if (ratio > P.acwrHi) add('high', 1, `Load climbing: ratio ${ratio.toFixed(2)}`, `Above the ${P.acwrHi} upper edge used in workload-based throwing programs.`, ['reinold2024', 'hulin2014']);
      else if (ratio < P.acwrLo && !inTurn) add('low', 1, `Load falling: ratio ${ratio.toFixed(2)}`, `His last week is ${Math.round((1 - ratio) * 100)}% below his base. He may need work.`, ['slowikr2021', 'reinold2024']);
    }
    if (lowBase && acute > 0.05) add('lowbase', 1, 'Low chronic base: ratio not trusted', `Chronic load is ${chronic.toFixed(1)}/day, under ${Math.round(P.chronicFloor * 100)}% of a typical ${S.role}. Public data has no workload from before his first 2026 MLB outing or from the minors.`, ['impellizzeri2020', 'lolli2019', 'wang2019']);
    if (u.consec >= 2) add('consec', 3, `${u.consec} straight days pitched`, 'Today would be a third straight day. Fewer days between appearances predicted UCL reconstruction in MLB pitchers.', ['whiteside2016']);
    else if (rp && u.last4 >= 3) add('three4', 3, 'Pitched 3 of the last 4 days', 'Fewer days between appearances predicted UCL reconstruction in MLB pitchers.', ['whiteside2016']);
    if (rp && u.lastApp != null) {
      const a = S.apps.filter((x) => x.day === u.lastApp).reduce((s, x) => s + x.n, 0);
      const back = t - u.lastApp;
      if (a > P.rpHighPitches && back === 1) add('carry', 2, `${a} pitches yesterday`, `Relievers who throw more than ${P.rpHighPitches} pitches show a velocity dip the next game; the effect roughly halves each day.`, ['burris2018']);
      else if (a > P.rpHighPitches + 10 && back === 2) add('carry', 1, `${a} pitches two days ago`, 'The next-game velocity dip after long outings fades over about two days.', ['burris2018']);
    }
    if (perf.ok) {
      const veloHit = perf.dVelo <= -P.veloDrop || perf.zVelo <= -P.veloZ;
      const relHHit = perf.dRelH <= -P.relHDrop;
      const relSHit = Math.abs(perf.dRelS) >= P.relSShift;
      const varHit = perf.varVelo >= P.variabilityRatio || perf.varRelS >= P.variabilityRatio;
      const n = perf.nRecent;
      if (veloHit) add('velo', 1, `Fastball down ${Math.abs(perf.dVelo).toFixed(1)} mph`, `Last ${n} outings vs his baseline (z = ${perf.zVelo.toFixed(1)}). Velocity declined over the games before UCL reconstruction in MLB pitchers.`, ['mayo2021', 'cohen2022', 'escamilla2007']);
      if (relHHit) add('relh', 1, `Release ${Math.abs(perf.dRelH * 12).toFixed(1)} in lower`, 'Arm-slot and trunk changes accompany fatigue in game settings.', ['grantham2014']);
      if (relSHit) add('rels', 1, `Release moved ${Math.abs(perf.dRelS * 12).toFixed(1)} in ${perf.dRelS > 0 ? 'toward his arm side' : 'toward his glove side'}`, 'Shifts in horizontal release preceded UCL surgery in pitch-tracking studies. Direction differs between studies, so this flags change from his own baseline.', ['portney2019', 'cohen2022', 'ajsm2026']);
      if (varHit) add('var', 1, 'Less repeatable delivery', `Within-outing spread is up (velo ×${perf.varVelo.toFixed(1)}, release side ×${perf.varRelS.toFixed(1)} vs baseline). Higher variability in fastball velocity and release preceded UCL injury.`, ['ajsm2026']);
      const hits = [veloHit, relHHit, relSHit, varHit].filter(Boolean).length;
      const loadFlag = flags.some((f) => ['spike', 'high', 'carry'].includes(f.id));
      if (hits >= 2 || (hits >= 1 && loadFlag)) add('combo', 2, 'Stuff and delivery are changing together', 'Several pitch-tracking signals moved at once. Review with medical and biomechanics before his next outing.', ['ajsm2026', 'mayo2021']);
    }
    const level = flags.reduce((m, f) => Math.max(m, f.level), 0);
    flags.sort((a, b) => b.level - a.level);
    return { level, label: LEVEL[level], rec: recommend(level, S.role), flags, acute, chronic, ratio, ratioDaily: ac.R[i], turn, inTurn, lowBase, usage: u, perf };
  }

  function planLoad(item, pr, role, P) {
    const ffac = P.ptFactor[pr.fb] ?? 1;
    let L = item.throws * relT(item.rx, ffac * 0.97, P) * (P.ctx[item.setting] ?? 1);
    if (item.setting === 'game') L += P.warmups[role] * relT(P.warmupIntensity, ffac, P) * P.ctx.game;
    return L;
  }
  function project(pr, role, series, plans, t, horizon, P, extra) {
    const hist = series.slice(0, t).map((d) => d.load);
    const fut = new Array(horizon).fill(0);
    const futBy = Array.from({ length: horizon }, () => ({ game: 0, bullpen: 0, live: 0, lab: 0 }));
    for (const pl of plans.concat(extra || [])) {
      const k = pl.day - t;
      if (k < 0 || k >= horizon) continue;
      const L = planLoad(pl, pr, role, P);
      fut[k] += L;
      futBy[k][pl.setting] += L;
    }
    return { loads: fut, by: futBy, ac: acuteChronic(hist.concat(fut), P) };
  }
  function ifUsedToday(pr, role, series, plans, t, P) {
    const pj = project(pr, role, series, plans.filter((p) => p.day >= t), t, 1, P, [{ day: t, setting: 'game', throws: 15, rx: 0.985 }]);
    return { ratio: pj.ac.R[t] };
  }
  function plannedTurns(pr, role, series, plans, t, horizon, P) {
    const pj = project(pr, role, series, plans, t, horizon, P);
    const loads = series.slice(0, t).map((d) => d.load).concat(pj.loads);
    const past = startDays(series, t).filter((d) => d >= OD);
    const fut = plans.filter((p) => p.setting === 'game' && p.day >= t && p.day < t + horizon).map((p) => p.day);
    const starts = past.concat(fut).sort((a, b) => a - b);
    return { turns: turnSeries(loads, starts), inRotation: past.length >= 4 && t - past[past.length - 1] <= 8 };
  }
  function scheduleWarnings(pr, role, series, plans, t, horizon, P, fmt) {
    const out = [];
    const gameDays = new Set();
    for (let i = Math.max(0, t - 3); i < t; i++) if (series[i].app) gameDays.add(i);
    for (const pl of plans) if (pl.setting === 'game' && pl.day >= t) gameDays.add(pl.day);
    for (const pl of plans) {
      if (pl.day < t || pl.day >= t + horizon) continue;
      if (pl.setting !== 'game' && pl.rx >= 0.85 && gameDays.has(pl.day - 1)) out.push({ day: pl.day, planId: pl.id, text: 'High-intensity session the day after a game. Shoulder and elbow range of motion is still down 24 hours after pitching.', ev: ['reinold2008'] });
    }
    const pj = project(pr, role, series, plans, t, horizon, P);
    const floor = P.chronicFloor * P.typicalChronic[role];
    const ts = role === 'SP' ? plannedTurns(pr, role, series, plans, t, horizon, P) : null;
    if (ts && ts.inRotation) {
      const hit = ts.turns.find((x) => x.start >= t && x.ratio != null && x.ratio > P.acwrHi);
      if (hit) out.push({ day: hit.start, text: `This turn projects to ${hit.ratio.toFixed(2)}× his recent turns, above ${P.acwrHi}.`, ev: ['reinold2024'] });
    } else {
      const planned = plans.filter((p) => p.day >= t && p.day < t + horizon).map((p) => p.day);
      for (let k = 0; k < horizon; k++) {
        const r = pj.ac.R[t + k];
        if (r != null && pj.ac.C[t + k] >= floor && r > P.acwrHi) {
          if (planned.some((d) => d <= t + k)) out.push({ day: t + k, text: `Projected ratio reaches ${r.toFixed(2)}, above ${P.acwrHi}.`, ev: ['reinold2024'] });
          else {
            let e = k;
            while (e + 1 < horizon && pj.ac.R[t + e + 1] > P.acwrHi) e++;
            out.push({ day: t + k, text: `Even with no throwing, his ratio stays above ${P.acwrHi} through ${fmt(t + e)}.`, ev: ['reinold2024'] });
          }
          break;
        }
      }
    }
    let run = 0;
    for (let k = -2; k < horizon; k++) {
      const d = t + k;
      const has = d < t ? series[d] && series[d].app : plans.some((p) => p.day === d && p.setting === 'game');
      run = has ? run + 1 : 0;
      if (run >= 3 && d >= t) { out.push({ day: d, text: 'Three straight game days in the plan.', ev: ['whiteside2016'] }); break; }
    }
    return out.sort((a, b) => a.day - b.day);
  }

  /* ---------- Pitch budgets (relievers) ----------
     Max pitches today = the tightest of: status, schedule (third straight day; second day of a back-to-back,
     scaled by yesterday's pitches), the projected acute:chronic ratio after today's outing, and his own usual
     longest relief outing. Every cap carries its reason and evidence. */
  // Cap on the ratio right after today's outing. One relief outing lifts a 7-day average by design, so the cap is
  // calibrated on 11,191 2025 MLB relief outings (same load model): median 1.24, 75th pct 1.36, 90th 1.49, 95th 1.58.
  // Normal = the spike value (1.5, ~90th pct); high caution = midway to the high flag (1.4, ~80th); low = 1.6 (~95th).
  function ratioCapValue(P, caution) {
    const c = caution || 'normal';
    return c === 'high' ? (P.acwrHi + P.acwrSpike) / 2 : c === 'low' ? P.acwrSpike + 0.1 : P.acwrSpike;
  }
  function roleCap(S, t) {
    const n = S.apps.filter((a) => !a.s && a.day < t && a.day >= t - 120).map((a) => a.n).sort((a, b) => a - b);
    if (n.length < 4) return { cap: 30, why: 'Default relief cap (fewer than 4 relief outings in the last 120 days)' };
    const q = n[Math.min(n.length - 1, Math.floor(0.9 * (n.length - 1) + 0.5))];
    const cap = Math.max(20, Math.min(60, Math.round(q / 5) * 5));
    return { cap, why: `His usual longest relief outing (90th percentile of his last ${n.length}): ${q}` };
  }
  // Ratio at day t if he throws p game pitches on day t (and any planned work), plus warm-up.
  function ratioIf(pr, role, series, plans, t, P, p, pastExtra) {
    const ex = [];
    if (p > 0) ex.push({ day: t, setting: 'game', throws: p, rx: 0.985 });
    for (const e of pastExtra || []) ex.push(e);
    const startT = pastExtra && pastExtra.length ? Math.min(t, ...pastExtra.map((e) => e.day)) : t;
    const pj = project(pr, role, series, plans.filter((x) => x.day >= startT), startT, t - startT + 1, P, ex);
    return { r: pj.ac.R[t], c: pj.ac.C[t] };
  }
  function b2bCap(y) {
    if (y <= 0) return null;
    if (y > 30) return { cap: 0, why: `${y} pitches yesterday: no back-to-back after 30+` };
    if (y > 20) return { cap: 15, why: `${y} pitches yesterday: second day capped at 15` };
    return { cap: 20, why: `Pitched yesterday (${y}): second day capped at 20` };
  }
  function budgetRP(pr, S, series, ev, t, P, opts) {
    opts = opts || {};
    const plans = opts.plans || [];
    const cap = ratioCapValue(P, opts.caution);
    const caps = [];
    const rc = roleCap(S, t);
    caps.push({ cap: rc.cap, kind: 'role', why: rc.why, ev: ['practice'] });
    const lv = ev.level;
    if (lv >= 3) caps.push({ cap: 0, kind: 'status', why: `Rest: ${ev.flags[0] ? ev.flags[0].title : 'status'}`, ev: ev.flags[0] ? ev.flags[0].ev : [] });
    else if (lv === 2) caps.push({ cap: 15, kind: 'status', why: `Limit: ${ev.flags.find((f) => f.level === 2).title}`, ev: ev.flags.find((f) => f.level === 2).ev });
    else if (lv === 1) caps.push({ cap: 25, kind: 'status', why: `Monitor: ${ev.flags.find((f) => f.level === 1).title}`, ev: ev.flags.find((f) => f.level === 1).ev });
    const y = t > 0 ? series[t - 1].pitches : 0;
    if (ev.usage.consec >= 2) caps.push({ cap: 0, kind: 'schedule', why: 'Would be a third straight day', ev: ['whiteside2016'] });
    const bb = b2bCap(y);
    if (bb) caps.push({ ...bb, kind: 'schedule', ev: ['burris2018', 'own_dose'] });
    if (!ev.lowBase) {
      const r0 = ratioIf(pr, 'RP', series, plans, t, P, 0).r;
      if (r0 != null && r0 > cap) caps.push({ cap: 0, kind: 'ratio', why: `Ratio already ${r0.toFixed(2)} without pitching (cap ${cap.toFixed(2)})`, ev: ['hulin2014', 'reinold2024'] });
      else {
        let lo = 0;
        let hi = 80;
        if (ratioIf(pr, 'RP', series, plans, t, P, hi).r <= cap) lo = hi;
        else {
          while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (ratioIf(pr, 'RP', series, plans, t, P, mid).r <= cap) lo = mid;
            else hi = mid;
          }
        }
        if (lo < 80) caps.push({ cap: lo, kind: 'ratio', why: lo < 10 ? `Any outing would push his ratio past ${cap.toFixed(2)}` : `Keeps his ratio at or under ${cap.toFixed(2)}`, ev: ['hulin2014', 'reinold2024', 'impellizzeri2020'] });
      }
    }
    let max = Math.min(...caps.map((c) => c.cap));
    if (max > 0 && max < 10) max = 0; // not enough to face three batters
    const binding = caps.filter((c) => c.cap === Math.min(...caps.map((x) => x.cap)));
    return { max, caps, binding, ratioCap: cap, y };
  }
  // Budget tomorrow if he throws p today. Non-usage flags (velocity, release) carry over; usage rules are recomputed.
  function tomorrowRP(pr, S, series, ev, t, P, p, opts) {
    opts = opts || {};
    const plans = opts.plans || [];
    const gap = opts.gap || 1; // days until the next game
    const day = t + gap;
    const cap = ratioCapValue(P, opts.caution);
    const caps = [roleCap(S, day).cap];
    const persist = ev.flags.filter((f) => !['consec', 'three4', 'carry', 'spike', 'high', 'low', 'lowbase'].includes(f.id)).reduce((m, f) => Math.max(m, f.level), 0);
    if (persist >= 3) caps.push(0);
    else if (persist === 2) caps.push(15);
    else if (persist === 1) caps.push(25);
    if (p > 0 && gap === 1) {
      if (ev.usage.consec >= 1) caps.push(0); // yesterday + today: the next day would be a third straight day
      caps.push(b2bCap(p).cap);
    }
    if (!ev.lowBase) {
      // project from this morning: today's work is only what we plan (p), never what actually happened
      const past = [{ day: t, setting: p > 0 ? 'game' : 'bullpen', throws: p, rx: 0.985 }];
      const r0 = ratioIf(pr, 'RP', series, plans, day, P, 0, past).r;
      if (r0 != null && r0 > cap) caps.push(0);
      else {
        let lo = 0;
        let hi = 80;
        if (ratioIf(pr, 'RP', series, plans, day, P, hi, past).r <= cap) lo = hi;
        else while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ratioIf(pr, 'RP', series, plans, day, P, mid, past).r <= cap) lo = mid; else hi = mid; }
        caps.push(lo);
      }
    }
    let m = Math.min(...caps);
    if (m > 0 && m < 10) m = 0;
    return m;
  }
  // Starter: pitch target for his next outing from status and the turn ratio.
  function targetSP(ev) {
    const base = 95;
    if (ev.level >= 3) return { target: 0, why: 'Push the start and recheck tomorrow' };
    if (ev.level === 2) return { target: 80, why: 'Limit: lower the target to 80' };
    if (ev.level === 1) return { target: 90, why: 'Monitor: 90, review flags with staff' };
    return { target: base, why: 'Normal target' };
  }

  // Default plan: his actual future starts (the rotation as it happened) plus sides between them.
  function defaultPlans(S, t, horizon) {
    const out = [];
    let id = 0;
    for (const s of S.list) {
      if (s.day < t || s.day >= t + horizon) continue;
      if (s.real && s.start) out.push({ id: `a${s.day}`, day: s.day, setting: 'game', throws: 95, rx: 0.985, note: 'Start (rotation as scheduled; 95-pitch target)' });
      else if (!s.real && s.note === 'Side between starts') out.push({ id: `b${s.day}`, day: s.day, setting: 'bullpen', throws: s.n, rx: s.int, note: 'Side between starts' });
      id++;
    }
    return out;
  }

  const api = { SETTINGS, SETTING_LABEL, DEFAULTS, LEVEL, OD, dayIdx, dateOf, sessions, dailySeries, acuteChronic, evaluate, project, ifUsedToday, plannedTurns, scheduleWarnings, defaultPlans, planLoad, relT, mean, sd, budgetRP, tomorrowRP, targetSP, ratioCapValue, roleCap };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PWWork = api;
})(typeof self !== 'undefined' ? self : this);
