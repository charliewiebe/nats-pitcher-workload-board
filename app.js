/* Nationals pitching: workload + arsenal dashboard on real 2026 public data. Vue 3 global build. */
{
  const { createApp, reactive, computed, nextTick } = Vue;
  const W = PWWork;
  const E = PWEngine;
  const EV = PWEvidence;
  const H = 14;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const f1 = (x) => (x == null || isNaN(x) ? '—' : x.toFixed(1));
  const f2 = (x) => (x == null || isNaN(x) ? '—' : x.toFixed(2));
  const f0 = (x) => (x == null || isNaN(x) ? '—' : Math.round(x).toString());
  const signed = (x, d = 1) => {
    if (x == null || isNaN(x)) return '—';
    const r = Math.round(x * 10 ** d) / 10 ** d;
    return r === 0 ? (0).toFixed(d) : (r > 0 ? '+' : '−') + Math.abs(r).toFixed(d);
  };
  const dShort = (s) => new Date(s + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const dLong = (s) => new Date(s + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const dIdx = (i) => dShort(W.dateOf(i));
  const dIdxLong = (i) => dLong(W.dateOf(i));
  const LABEL = W.SETTING_LABEL;
  const ROLE_TXT = { SP: 'Starter', RP: 'Reliever' };
  const lastName = (n) => n.split(' ').slice(1).join(' ') || n;

  // Diverging grade colour: blue = good for the pitcher, red = bad, grey at 100.
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mixc = (a, b, t) => 'rgb(' + a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(',') + ')';
  const darkMode = () => document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  const gradeColor = (p, span = 25) => {
    if (p == null || isNaN(p)) return 'var(--zone)';
    const t = Math.max(-1, Math.min(1, (p - 100) / span));
    const mid = hex(darkMode() ? '#3a3a3a' : '#f2f2f2');
    return t >= 0 ? mixc(mid, hex('#2166ac'), t) : mixc(mid, hex('#b2182b'), -t);
  };
  const gradeInk = (p, span = 25) => (Math.abs((p - 100) / span) > 0.55 ? '#fff' : 'var(--ink)');
  const zoneColor = (v) => gradeColor(100 - v * 1000, 25);

  const ROLES = {
    'Director of Pitching': { schedule: true, notes: true, model: false, medical: true },
    'S&C': { schedule: true, notes: true, model: true, medical: true },
    'Athletic trainer': { schedule: true, notes: true, model: false, medical: true },
    'Pitching coach': { schedule: false, notes: true, model: false, medical: false },
    GM: { schedule: false, notes: false, model: false, medical: false },
  };
  const NOTE_ROLES = ['Director of Pitching', 'Pitching coach', 'S&C', 'Athletic trainer', 'Biomechanics', 'Analyst'];
  const KEY = 'nats-pitching-workload.v2';
  const readSaved = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };
  const mergeParams = (p) => {
    const d = clone(W.DEFAULTS);
    if (!p) return d;
    for (const k of Object.keys(d)) if (p[k] != null) d[k] = typeof d[k] === 'object' && !Array.isArray(d[k]) ? { ...d[k], ...p[k] } : p[k];
    return d;
  };

  const DATA_ROADMAP = [
    { s: 'Game pitch tracking', src: 'Statcast / Hawk-Eye (Baseball Savant)', here: 'Real', adds: 'Every MLB pitch: velocity, movement, release, location, outcome', plug: 'Stuff, Location, results, matchups; game load per throw', own: 'Baseball Systems · nightly', ev: ['own_results'] },
    { s: 'Bullpen and mound sessions', src: 'Club Trackman / Hawk-Eye in bullpens, pitching lab', here: 'SIM', adds: 'Measured throws and intensity off the field (sides, live BP, lab)', plug: 'Load per throw replaces simulated sides; intensity = velocity ÷ his max', own: 'PD / BPE · per session', ev: ['melugin2019', 'reinold2024'] },
    { s: 'Warm-ups without entering', src: "Bullpen coach's log", here: 'SIM', adds: 'Hidden pitches: up-and-downs, pre-entry throws', plug: 'Load series and the warm-up flag', own: 'Bullpen coach · per game', ev: ['erickson2023', 'zaremski2018'] },
    { s: 'Minor-league and rehab tracking', src: 'MiLB Statcast (AAA), Trackman (lower levels)', here: 'Not here', adds: 'Chronic load before an MLB call-up or return', plug: 'Ends the low-base withholding of the ratio', own: 'Baseball Systems · nightly', ev: ['impellizzeri2020'] },
    { s: 'Markerless biomechanics', src: 'Hawk-Eye skeletal data, KinaTrax', here: 'SIM', adds: 'Kinematics per pitch: arm slot, layback, trunk timing', plug: 'Delivery flags; flagged outings open in the skeletal viewer', own: 'Baseball Sciences · per game', ev: ['aguinaldo2025', 'okoroha2018'] },
    { s: 'Arm sensors', src: 'Approved wearables (e.g. elbow sleeve IMU)', here: 'SIM', adds: 'Throw counts and torque for catch, long toss and drills', plug: 'Load for throws no camera sees; torque-per-velocity trend', own: 'S&C / PD · daily', ev: ['camp2017', 'camp2021', 'cba56'] },
    { s: 'Force plates', src: 'Countermovement jump on dual plates', here: 'SIM', adds: 'Neuromuscular readiness', plug: 'Readiness flag; opt-in pitch-limit cap', own: 'S&C · twice a week', ev: ['claudino2017'] },
    { s: 'Range of motion and strength', src: 'Goniometry, hand-held dynamometry', here: 'SIM', adds: 'Shoulder ROM deficits, rotator-cuff strength', plug: 'Medical-only flags', own: 'Medical · weekly', ev: ['wilk2014', 'wilk2015', 'byram2010'] },
    { s: 'Wellness and session RPE', src: 'Athlete-management system check-in', here: 'SIM', adds: 'Soreness, fatigue, sleep; internal load', plug: 'Readiness flag; second load series beside throws', own: 'S&C · daily', ev: ['saw2016', 'foster2001'] },
    { s: 'Injury and medical records', src: 'Club EMR', here: 'Real (IL status only)', adds: 'Diagnoses, return-to-throw progressions', plug: 'Medical-owned status override; the model never infers health', own: 'Medical · as updated', ev: ['practice'] },
    { s: 'Travel', src: 'Schedule (public); team travel office', here: 'Real', adds: 'Time zones crossed, arrival times, sleep opportunity', plug: 'Body-clock context on Today', own: 'Performance staff · per trip', ev: ['song2017', 'winter2009'] },
    { s: 'Lineups and advance scouting', src: 'MLB Stats API; club advance reports', here: 'Real (lineups)', adds: 'Posted lineups, probable bench use, hitter plans', plug: 'Lineup matchups and the bullpen ranks', own: 'Analytics / advance · daily', ev: ['tango2007'] },
  ];

  async function loadJSON(url, onProgress) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(url + ' ' + r.status);
    const reader = r.body.getReader();
    const chunks = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      onProgress(got);
    }
    const buf = new Uint8Array(got);
    let o = 0;
    for (const c of chunks) { buf.set(c, o); o += c.length; }
    return JSON.parse(new TextDecoder().decode(buf));
  }

  async function boot(hotData) {
    const prog = document.getElementById('load-prog');
    let got = 0;
    const tick = (n) => { got = n; if (prog) prog.textContent = `${(got / 1e6).toFixed(1)} MB of public 2026 data loaded`; };
    let DATA, MODEL;
    try {
      [DATA, MODEL] = await Promise.all([loadJSON('data/data.json', tick), loadJSON('data/stuff_model.json', () => {})]);
    } catch (e) {
      if (prog) prog.textContent = 'Could not load the data files: ' + e.message;
      return;
    }
    E.init(DATA, MODEL);
    start(Vue.markRaw(DATA), hotData);
  }

  function start(DATA, hotData) {
    const GAMES = DATA.games;
    const GAME_BY_DATE = Object.fromEntries(GAMES.map((g) => [g.d, g]));
    const GAME_BY_PK = Object.fromEntries(GAMES.map((g) => [g.pk, g]));
    const PIDS = Object.keys(DATA.pitchers);
    const SESS = Vue.markRaw(Object.fromEntries(PIDS.map((p) => [p, W.sessions(DATA, p)])));
    const saved = (hotData && hotData.date ? hotData : null) || readSaved() || {};
    const store = reactive({
      date: saved.date && GAME_BY_DATE[saved.date] ? saved.date : '2026-06-22',
      role: saved.role && ROLES[saved.role] ? saved.role : 'Director of Pitching',
      params: mergeParams(saved.params),
      mods: {},
      plans: saved.plans || {},
      notes: saved.notes || {},
      flagged: saved.flagged || {},
      sel: {},
      ptab: {},
      bp: { caution: (saved.bp && saved.bp.caution) || 'normal' },
      sim: { show: true, use: false, ...(saved.sim || {}) },
      history: [],
      audit: saved.audit || [],
      refHl: null,
    });
    const persist = () => {
      const st = { date: store.date, role: store.role, params: store.params, mods: store.mods, plans: store.plans, notes: store.notes, flagged: store.flagged, bp: store.bp, sim: store.sim, audit: store.audit.slice(0, 300) };
      try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {}
      return clone(st);
    };
    const hot = window.claude && window.claude.hot;
    if (hot && hot.snapshot) hot.snapshot(persist);

    const route = reactive({ view: 'today', pid: null });
    const readHash = () => {
      const h = decodeURIComponent(location.hash.slice(1));
      if (h.startsWith('p-') && DATA.pitchers[h.slice(2)]) Object.assign(route, { view: 'pitcher', pid: h.slice(2) });
      else if (['model', 'methods', 'ranks', 'data'].includes(h)) Object.assign(route, { view: h, pid: null });
      else if (h === 'bullpen') Object.assign(route, { view: 'ranks', pid: null });
      else Object.assign(route, { view: 'today', pid: null });
    };
    readHash();
    addEventListener('hashchange', () => {
      readHash();
      if (!(route.view === 'methods' && store.refHl)) window.scrollTo(0, 0);
    });

    const T = computed(() => W.dayIdx(store.date));
    const game = computed(() => GAME_BY_DATE[store.date]);
    const series = computed(() => {
      const P = store.params;
      const out = {};
      for (const p of PIDS) {
        const pr = DATA.pitchers[p];
        const ser = W.dailySeries(pr, SESS[p], 245, P);
        out[p] = { ser, ac: W.acuteChronic(ser.map((d) => d.load), P) };
      }
      return Vue.markRaw(out);
    });
    const planKey = (pid) => `${pid}|${store.date}`;
    const plansFor = (pid) => store.plans[planKey(pid)] || W.defaultPlans(SESS[pid], T.value, H);
    const ilInfo = (pid) => {
      const r = DATA.roster[store.date];
      const x = r && r.il.find((i) => String(i[0]) === String(pid));
      if (!x) return null;
      let since = store.date;
      const dates = Object.keys(DATA.roster).sort();
      for (let i = dates.indexOf(store.date); i >= 0; i--) {
        const y = DATA.roster[dates[i]].il.find((q) => String(q[0]) === String(pid));
        if (!y || y[1] !== x[1]) break;
        since = dates[i];
      }
      return { status: x[1], since };
    };
    function computePitcher(pid) {
      const P = store.params;
      const t = T.value;
      const pr = DATA.pitchers[pid];
      const S = SESS[pid];
      const { ser, ac } = series.value[pid];
      const plans = plansFor(pid);
      const ev = W.evaluate(pr, S, ser, ac, t, P, dIdx);
      const proj = W.project(pr, S.role, ser, plans, t, H, P);
      const used = S.role === 'RP' ? W.ifUsedToday(pr, S.role, ser, plans, t, P) : null;
      const warn = W.scheduleWarnings(pr, S.role, ser, plans, t, H, P, dIdxLong);
      const turns = S.role === 'SP' ? W.plannedTurns(pr, S.role, ser, plans, t, H, P) : null;
      const floor = P.chronicFloor * P.typicalChronic[S.role];
      const ars = E.arsenal(pid, store.date);
      const ars0 = ars;
      const g = game.value;
      const lu = ars && g ? E.lineupArsenal(ars, g.lu, S.role) : null;
      const lu0 = lu;
      const il = ilInfo(pid);
      const sim = store.sim.show && !il ? simFor(pid) : null;
      const simEv = sim ? PWInternal.evaluate(sim, t) : null;
      let budget = null;
      let keep = null;
      if (S.role === 'RP' && !il) {
        budget = W.budgetRP(pr, S, ser, ev, t, P, { caution: store.bp.caution, plans });
        if (openerNext.value === pid) {
          budget.caps.push({ cap: 0, kind: 'schedule', why: 'Opens tomorrow, so held tonight', ev: ['practice'] });
          budget.max = 0;
          budget.binding = budget.caps.filter((c) => c.cap === 0);
        }
        if (store.sim.use && simEv && simEv.level) {
          budget.caps.push({ cap: simEv.level >= 2 ? 15 : 25, kind: 'sim', why: `Simulated internal data: ${simEv.flags[0].title}`, ev: simEv.flags[0].ev });
          const m = Math.min(...budget.caps.map((c) => c.cap));
          budget.max = m > 0 && m < 10 ? 0 : m;
          budget.binding = budget.caps.filter((c) => c.cap === m);
        }
        if (budget.max > 0) {
          keep = 0;
          for (let p = 5; p <= budget.max; p += 5) if (W.tomorrowRP(pr, S, ser, ev, t, P, p, { caution: store.bp.caution, plans }) >= 10) keep = p; else break;
        }
      }
      const target = S.role === 'SP' && !il ? W.targetSP(ev) : null;
      return { pid, pr, S, role: S.role, ser, ac, ev, proj, used, warn, turns, floor, plans, ars: il ? null : ars, arsHealthy: ars, ars0, lu: il ? null : lu, lu0, il, budget, keep, target, sim, simEv };
    }
    // tomorrow's announced opener (a reliever starting a bullpen game the next calendar day) is held tonight
    const openerNext = computed(() => {
      const i = GAMES.findIndex((g) => g.d === store.date);
      const n = GAMES[i + 1];
      if (!n || W.dayIdx(n.d) - T.value !== 1 || n.pp == null) return null;
      const sp = String(n.pp);
      const ss = SESS[sp];
      if (!ss) return null;
      const day = W.dayIdx(n.d);
      const recent = ss.apps.filter((x) => x.day < day && x.day >= day - 30);
      const starts = recent.filter((x) => x.s && x.n >= 45);
      return !starts.length && recent.length >= 2 ? sp : null;
    });
    const simCache = new WeakMap();
    function simFor(pid) {
      const sv = series.value;
      let m = simCache.get(sv);
      if (!m) { m = {}; simCache.set(sv, m); }
      if (!m[pid]) m[pid] = Vue.markRaw(PWInternal.generate(pid, SESS[pid].role, sv[pid].ser, 245, TRAV));
      return m[pid];
    }
    const travelNow = computed(() => {
      const t = T.value;
      const x = TRAV.get(t);
      const prev = TRAV.get(t - 1);
      return x ? { ...x, prev } : null;
    });
    const board = computed(() => {
      const r = DATA.roster[store.date] || { a: [], il: [] };
      const active = r.a.map(String).filter((p) => DATA.pitchers[p]);
      const rows = active.map(computePitcher);
      const il = r.il.map((x) => String(x[0])).filter((p) => DATA.pitchers[p]).map(computePitcher);
      return { rows, il };
    });
    const one = computed(() => (route.pid ? computePitcher(route.pid) : null));
    const can = computed(() => ROLES[store.role]);
    // change log: who changed what, under which role (no note text, so medical-only content never leaks into it)
    const audit = (pid, what) => {
      store.audit.unshift({ ts: Date.now(), role: store.role, pid, nm: DATA.pitchers[pid] ? DATA.pitchers[pid].nm : '', date: store.date, what });
      if (store.audit.length > 300) store.audit.length = 300;
    };

    const evLabel = (id) => {
      const special = { ajsm2026: 'AJSM 2026', ajsm2025: 'AJSM 2025', mlb2024: 'MLB report 2024', slowikr2021: 'Slowik R 2021', practice: 'Working rule', own: 'This build', tango2007: 'The Book 2007',
        own_dose: 'This build: next-day study', own_traj: 'This build: pitch-count study', own_results: 'This build: results test', own_chain: 'This build: game model', own_match: 'This build: matchup test', own_famil: 'This build: familiarity study', own_backtest: 'This build: season backtest', mlb2020: 'MLB rule 5.10(g)', cba56: 'MLB CBA, Att. 56' };
      if (special[id]) return special[id];
      const m = id.match(/^([a-z]+)(\d{4})$/);
      return m ? m[1][0].toUpperCase() + m[1].slice(1) + ' ' + m[2] : id;
    };
    const goRef = (id) => {
      store.refHl = id;
      if (route.view !== 'methods') location.hash = 'methods';
      nextTick(() => setTimeout(() => { const el = document.getElementById('ref-' + id); if (el) el.scrollIntoView({ block: 'center' }); }, 40));
    };
    const open = (id) => { location.hash = 'p-' + id; };
    const nextStart = (pid) => {
      const s = SESS[pid].list.find((x) => x.real && x.start && x.day >= T.value);
      return s ? (s.day === T.value ? 'Today' : dIdxLong(s.day)) : '—';
    };
    const lastStart = (d) => {
      const s = [...d.S.list].reverse().find((x) => x.real && x.start && x.day < T.value);
      return s ? `${dIdx(s.day)} · ${s.n}` : '—';
    };
    const lastOuting = (pid) => {
      const s = [...SESS[pid].list].reverse().find((x) => x.real && x.day < T.value);
      return s ? `${dIdx(s.day)} · ${s.n} pitches` : 'None in 2026';
    };
    const oppOf = (pk, tm) => {
      const g = GAME_BY_PK[pk];
      if (g) return (g.h ? 'vs ' : '@ ') + g.opp;
      return tm ? `with ${tm}` : '';
    };


    // ---------- bullpen rankings (rank.js) ----------
    const TRAV = Vue.markRaw(PWInternal.travel(DATA, W));
    // relievers eligible tonight: active roster, reliever role, not tonight's probable starter
    const rankRel = computed(() => {
      const g = game.value;
      if (!g) return null;
      const sp = g.pp != null ? String(g.pp) : null;
      const rel = [];
      const out = [];
      for (const x of board.value.rows) {
        if (x.role !== 'RP' || x.pid === sp) continue;
        if (!x.ars) { out.push({ x, why: 'No grade: too few pitches in the trailing year' }); continue; }
        const why = x.budget.binding[0] ? x.budget.binding[0].why : '';
        rel.push({ pid: x.pid, nm: x.pr.nm, hand: x.pr.t, ars: x.ars, budget: x.budget.max, why, y: x.budget.y, keep: x.keep, level: x.ev.level, x });
      }
      return { rel, out, g };
    });
    const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] || 'th');

    // ---------- small pieces ----------
    const StatusPill = {
      props: { level: Number, big: Boolean, icon: Boolean, count: Number },
      computed: { label() { return W.LEVEL[this.level]; } },
      template: `<span class="pill" :class="['l'+level, big && 'big', icon && 'icon']" :role="icon ? 'img' : null" :aria-label="icon ? label : null"><svg class="ico" viewBox="0 0 20 20" aria-hidden="true">
        <g v-if="level===0"><circle cx="10" cy="10" r="9" fill="var(--ok)"/><path d="M5.5 10.4l3 3 6-6.4" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
        <g v-else-if="level===1"><path d="M10 1.8l8.6 15.4H1.4z" fill="var(--warn)"/><rect x="9" y="7" width="2" height="5.4" rx="1" fill="#0b0b0b"/><circle cx="10" cy="14.6" r="1.2" fill="#0b0b0b"/></g>
        <g v-else-if="level===2"><circle cx="10" cy="10" r="9" fill="var(--ser)"/><rect x="5" y="8.8" width="10" height="2.4" rx="1.2" fill="#fff"/></g>
        <g v-else><path d="M6.3 1h7.4L19 6.3v7.4L13.7 19H6.3L1 13.7V6.3z" fill="var(--crit)"/><path d="M6.6 6.6l6.8 6.8M13.4 6.6l-6.8 6.8" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></g>
      </svg><template v-if="!icon">{{ label }}<template v-if="count != null"> · {{ count }}</template></template></span>`,
    };
    const EvChips = {
      props: { ids: Array },
      methods: { evLabel, goRef },
      computed: { refs() { return EV.REFS; } },
      template: `<span class="evs"><button v-for="id in ids" :key="id" class="chip ev" @click.stop="goRef(id)" :title="refs[id] ? refs[id].cite : ''">{{ evLabel(id) }}</button></span>`,
    };
    const Grade = {
      props: { v: Number, span: { type: Number, default: 25 } },
      methods: { gradeColor, gradeInk, f0 },
      template: `<span class="grade" :style="{background: gradeColor(v, span), color: gradeInk(v, span)}">{{ f0(v) }}</span>`,
    };

    // ---------- charts ----------
    const niceMax = (m) => {
      const p = Math.pow(10, Math.floor(Math.log10(Math.max(m, 1e-9))));
      for (const k of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (k * p >= m) return k * p;
      return 10 * p;
    };
    const ChartBase = {
      data: () => ({ w: 720, hov: null }),
      mounted() {
        this.ro = new ResizeObserver((es) => { this.w = Math.max(300, es[0].contentRect.width); });
        this.ro.observe(this.$el);
      },
      beforeUnmount() { if (this.ro) this.ro.disconnect(); },
    };
    const windowMixin = {
      props: { d: Object, days: { type: Number, default: 42 } },
      computed: {
        T() { return T.value; },
        x0() { return this.T - this.days; },
        n() { return this.days + H; },
        bw() { return (this.w - this.m.l - this.m.r) / this.n; },
        xTicks() {
          const out = [];
          const step = this.w < 600 ? 14 : 7;
          for (let i = 0; i < this.n; i++) if ((this.x0 + i - this.T) % step === 0) out.push({ i, label: dIdx(this.x0 + i) });
          return out;
        },
        tipX() {
          if (this.hov == null) return 0;
          const x = this.X(this.hov);
          return x > this.w - 210 ? x - 206 : x + 12;
        },
        todayX() { return this.m.l + (this.T - this.x0) * this.bw; },
      },
      methods: { X(i) { return this.m.l + (i + 0.5) * this.bw; } },
    };

    const LoadChart = {
      mixins: [ChartBase, windowMixin],
      data: () => ({ h: 250, m: { l: 40, r: 10, t: 14, b: 26 } }),
      computed: {
        cols() {
          const out = [];
          for (let i = 0; i < this.n; i++) {
            const day = this.x0 + i;
            if (day < this.T) {
              const s = this.d.ser[day];
              const real = {};
              for (const k of W.SETTINGS) real[k] = s.by[k] - s.simBy[k];
              out.push({ i, day, real, sim: s.simBy, total: s.load, fut: false, s });
            } else {
              const k = day - this.T;
              out.push({ i, day, real: { game: 0, bullpen: 0, live: 0, lab: 0 }, sim: this.d.proj.by[k], total: this.d.proj.loads[k], fut: true });
            }
          }
          return out;
        },
        ac() { return this.d.proj.ac; },
        yMax() {
          let m = 10;
          for (const c of this.cols) m = Math.max(m, c.total, this.ac.A[c.day] || 0, this.ac.C[c.day] || 0);
          return niceMax(m * 1.05);
        },
        yTicks() {
          const raw = this.yMax / 4;
          const p = Math.pow(10, Math.floor(Math.log10(raw)));
          const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((v) => v >= raw);
          const out = [];
          for (let v = 0; v <= this.yMax + 1e-9; v += step) out.push(Math.round(v));
          return out;
        },
        rects() {
          const out = [];
          const bw = Math.min(14, this.bw * 0.72);
          for (const c of this.cols) {
            let y0 = this.Y(0);
            for (const kind of ['real', 'sim']) for (const s of W.SETTINGS) {
              const v = c[kind][s];
              if (!(v > 0.01)) continue;
              const hh = this.Y(0) - this.Y(v);
              const top = y0 - hh;
              out.push({ k: c.day + kind + s, x: this.X(c.i) - bw / 2, y: top + 1, w: bw, h: Math.max(1, hh - 2), fill: kind === 'real' ? `var(--s-${s})` : `url(#h-${s})`, op: c.fut ? 0.5 : 1 });
              y0 = top;
            }
          }
          return out;
        },
        paths() {
          const line = (arr, from, to) => {
            let s = '';
            for (let i = from; i <= to; i++) {
              const v = arr[this.x0 + i];
              if (v == null) continue;
              s += (s ? 'L' : 'M') + this.X(i).toFixed(1) + ',' + this.Y(v).toFixed(1);
            }
            return s;
          };
          const split = this.T - this.x0 - 1;
          return { aPast: line(this.ac.A, 0, split), aFut: line(this.ac.A, split, this.n - 1), cPast: line(this.ac.C, 0, split), cFut: line(this.ac.C, split, this.n - 1) };
        },
        tip() {
          if (this.hov == null) return null;
          const c = this.cols[this.hov];
          const parts = [];
          for (const s of W.SETTINGS) {
            if (c.real[s] > 0.01) parts.push({ s, v: c.real[s], lab: LABEL[s] + (s === 'game' ? ' (real pitches)' : '') });
            if (c.sim[s] > 0.01) parts.push({ s, v: c.sim[s], lab: c.fut ? LABEL[s] + ' (planned)' : (s === 'game' && c.real.game > 0 ? 'Warm-ups (est.)' : LABEL[s] + ' (simulated)') });
          }
          return { c, a: this.ac.A[c.day], ch: this.ac.C[c.day], parts };
        },
      },
      methods: { Y(v) { return this.m.t + (1 - v / this.yMax) * (this.h - this.m.t - this.m.b); }, f1, dIdxLong },
      template: `<div class="chart" @mouseleave="hov=null">
        <svg :viewBox="'0 0 '+w+' '+h" :height="h" role="img" :aria-label="'Daily arm load for '+d.pr.nm">
          <defs><pattern v-for="s in ['game','bullpen','live','lab']" :key="s" :id="'h-'+s" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" :fill="'var(--s-'+s+')'" opacity=".28"/><rect width="2.2" height="5" :fill="'var(--s-'+s+')'"/></pattern></defs>
          <g v-for="t in yTicks" :key="t"><line :x1="m.l" :x2="w-m.r" :y1="Y(t)" :y2="Y(t)" :stroke="t===0?'var(--axis)':'var(--line)'"/><text :x="m.l-6" :y="Y(t)+4" text-anchor="end" font-size="12" fill="var(--ink2)" class="tab">{{t}}</text></g>
          <rect :x="todayX" :y="m.t" :width="w-m.r-todayX" :height="h-m.t-m.b" fill="var(--zone)" opacity=".6"/>
          <rect v-for="r in rects" :key="r.k" :x="r.x" :y="r.y" :width="r.w" :height="r.h" :fill="r.fill" :opacity="r.op" rx="2"/>
          <path :d="paths.cPast" stroke="var(--chronic)" stroke-width="2" fill="none"/><path :d="paths.cFut" stroke="var(--chronic)" stroke-width="2" fill="none" opacity=".45"/>
          <path :d="paths.aPast" stroke="var(--acute)" stroke-width="2" fill="none"/><path :d="paths.aFut" stroke="var(--acute)" stroke-width="2" fill="none" opacity=".45"/>
          <line :x1="todayX" :x2="todayX" :y1="m.t-6" :y2="h-m.b" stroke="var(--ink2)"/><text :x="todayX+4" :y="m.t+2" font-size="12" fill="var(--ink2)">Today · plan →</text>
          <text v-for="t in xTicks" :key="'x'+t.i" :x="X(t.i)" :y="h-6" text-anchor="middle" font-size="12" fill="var(--ink2)">{{t.label}}</text>
          <rect v-for="c in cols" :key="'h'+c.i" :x="X(c.i)-bw/2" :y="m.t" :width="bw" :height="h-m.t-m.b" fill="transparent" @mouseenter="hov=c.i"/>
          <line v-if="hov!=null" :x1="X(hov)" :x2="X(hov)" :y1="m.t" :y2="h-m.b" stroke="var(--axis)"/>
        </svg>
        <div v-if="tip" class="tip" :style="{left: tipX+'px', top: '8px'}">
          <b>{{ dIdxLong(tip.c.day) }}</b>
          <div class="r"><span>Load</span><b class="tab">{{ f1(tip.c.total) }}</b></div>
          <div v-for="p in tip.parts" :key="p.lab" class="r"><span>{{ p.lab }}</span><span class="tab">{{ f1(p.v) }}</span></div>
          <div v-if="tip.c.s && tip.c.s.pitches" class="r muted"><span>Game pitches</span><span class="tab">{{ tip.c.s.pitches }}</span></div>
          <div class="r"><span>Acute</span><span class="tab">{{ f1(tip.a) }}</span></div><div class="r"><span>Chronic</span><span class="tab">{{ f1(tip.ch) }}</span></div>
        </div>
        <div class="legend"><span v-for="s in ['game','bullpen','live']" :key="s"><i :style="{background:'var(--s-'+s+')'}"></i>{{ LABEL[s] }}</span><span><i class="hatch"></i>Hatched = simulated or estimated (warm-ups, sides, spring)</span><span><i class="ln" style="background:var(--acute)"></i>Acute</span><span><i class="ln" style="background:var(--chronic)"></i>Chronic</span></div>
      </div>`,
      setup() { return { LABEL }; },
    };

    const RatioChart = {
      mixins: [ChartBase, windowMixin],
      data: () => ({ h: 190, m: { l: 40, r: 10, t: 14, b: 26 } }),
      computed: {
        P() { return store.params; },
        turnMode() { return this.d.turns && this.d.turns.inRotation; },
        turnPts() {
          if (!this.turnMode) return [];
          return this.d.turns.turns.filter((t) => t.ratio != null && t.start >= this.x0).map((t) => ({ i: t.start - this.x0, r: t.ratio, fut: t.start >= this.T, start: t.start, load: t.load }));
        },
        yMax() {
          let m = this.P.acwrSpike + 0.3;
          if (this.turnMode) for (const t of this.turnPts) m = Math.max(m, t.r);
          else for (let i = 0; i < this.n; i++) { const day = this.x0 + i; if (this.d.proj.ac.C[day] >= this.d.floor) m = Math.max(m, this.d.proj.ac.R[day] || 0); }
          return Math.min(3, Math.ceil(m * 4) / 4);
        },
        yTicks() { const out = []; for (let v = 0; v <= this.yMax + 1e-9; v += 0.5) out.push(v); return out; },
        segs() {
          if (this.turnMode) return [];
          const ac = this.d.proj.ac;
          const out = [];
          for (let i = 1; i < this.n; i++) {
            const a = this.x0 + i - 1;
            const b = a + 1;
            if (ac.R[a] == null || ac.R[b] == null) continue;
            out.push({ k: i, x1: this.X(i - 1), y1: this.Y(Math.min(this.yMax, ac.R[a])), x2: this.X(i), y2: this.Y(Math.min(this.yMax, ac.R[b])), c: ac.C[b] < this.d.floor ? 'var(--axis)' : 'var(--acute)', op: b >= this.T ? 0.45 : 1 });
          }
          return out;
        },
        turnPath() { return this.turnPts.map((p, k) => (k ? 'L' : 'M') + this.X(p.i).toFixed(1) + ',' + this.Y(p.r).toFixed(1)).join(''); },
      },
      methods: { Y(v) { return this.m.t + (1 - v / this.yMax) * (this.h - this.m.t - this.m.b); } },
      template: `<div class="chart">
        <svg :viewBox="'0 0 '+w+' '+h" :height="h" role="img" :aria-label="turnMode ? 'Turn ratio by start' : 'Acute to chronic ratio by day'">
          <rect :x="m.l" :width="w-m.l-m.r" :y="Y(P.acwrHi)" :height="Y(P.acwrLo)-Y(P.acwrHi)" fill="var(--l0)"/>
          <g v-for="t in yTicks" :key="t"><line :x1="m.l" :x2="w-m.r" :y1="Y(t)" :y2="Y(t)" :stroke="t===0?'var(--axis)':'var(--line)'"/><text :x="m.l-6" :y="Y(t)+4" text-anchor="end" font-size="12" fill="var(--ink2)" class="tab">{{t.toFixed(1)}}</text></g>
          <line :x1="m.l" :x2="w-m.r" :y1="Y(P.acwrSpike)" :y2="Y(P.acwrSpike)" stroke="var(--ink2)" stroke-width="1.5" stroke-dasharray="6 4"/>
          <text :x="w-m.r-4" :y="Y(P.acwrSpike)-5" text-anchor="end" font-size="12" fill="var(--ink2)">Spike {{P.acwrSpike}}</text>
          <line :x1="todayX" :x2="todayX" :y1="m.t-6" :y2="h-m.b" stroke="var(--ink2)"/>
          <line v-for="s in segs" :key="s.k" :x1="s.x1" :y1="s.y1" :x2="s.x2" :y2="s.y2" :stroke="s.c" :opacity="s.op" stroke-width="2" stroke-linecap="round"/>
          <path v-if="turnMode" :d="turnPath" stroke="var(--acute)" stroke-width="2" fill="none"/>
          <circle v-for="p in turnPts" :key="p.start" :cx="X(p.i)" :cy="Y(p.r)" r="5" :fill="p.fut ? 'var(--bg)' : 'var(--acute)'" stroke="var(--acute)" stroke-width="2"><title>{{ p.fut ? 'Planned turn' : 'Turn' }} from {{ p.start }}: {{ p.r.toFixed(2) }}</title></circle>
          <text v-for="t in xTicks" :key="'x'+t.i" :x="X(t.i)" :y="h-6" text-anchor="middle" font-size="12" fill="var(--ink2)">{{t.label}}</text>
        </svg>
        <div class="legend" v-if="turnMode"><span>Each dot is one rotation turn (start to next start) against his previous four. Hollow = planned. Band {{P.acwrLo}}–{{P.acwrHi}}.</span></div>
        <div class="legend" v-else><span><i class="ln" style="background:var(--acute)"></i>7:28 ratio</span><span><i class="ln" style="background:var(--axis)"></i>Base too low to trust</span><span>Band {{P.acwrLo}}–{{P.acwrHi}} · faded = projected</span></div>
      </div>`,
    };

    const StuffChart = {
      mixins: [ChartBase],
      props: { d: Object },
      data: () => ({ rowH: 124, m: { l: 48, r: 10, t: 14, b: 22 } }),
      computed: {
        T() { return T.value; },
        perf() { return this.d.ev.perf; },
        outs() { return (this.perf.outings || []).filter((o) => o.day >= this.T - 60); },
        rows() {
          const p = this.perf;
          const outs = this.outs;
          const nR = p.nRecent || 2;
          const recentFrom = outs.length >= nR ? outs[outs.length - nR].day : this.T;
          const base = p.ok ? p.outings.filter((o) => o.day >= p.base.from && o.day < recentFrom) : [];
          const defs = [{ k: 'velo', label: 'Fastball velo', unit: 'mph', fmt: (v) => v.toFixed(1), pad: 0.8 }, { k: 'relH', label: 'Release height', unit: 'ft', fmt: (v) => v.toFixed(2), pad: 0.12 }, { k: 'relS', label: 'Release side, arm side +', unit: 'ft', fmt: (v) => v.toFixed(2), pad: 0.12 }, { k: 'arm', label: 'Arm angle, Statcast', unit: '°', fmt: (v) => v.toFixed(1), pad: 2 }].filter((df) => outs.every((o) => o[df.k] != null));
          return defs.map((df) => {
            const vals = outs.map((o) => o[df.k]);
            const bv = base.map((o) => o[df.k]);
            const bm = bv.length ? W.mean(bv) : null;
            const bs = bv.length > 1 ? W.sd(bv) : 0;
            let lo = Math.min(...vals, bm != null ? bm - bs : Infinity) - df.pad / 2;
            let hi = Math.max(...vals, bm != null ? bm + bs : -Infinity) + df.pad / 2;
            if (!isFinite(lo)) { lo = 0; hi = 1; }
            return { ...df, lo, hi, bm, bs, recentFrom };
          });
        },
      },
      methods: {
        X(day) { return this.m.l + ((day - (this.T - 60)) / 60) * (this.w - this.m.l - this.m.r); },
        Y(row, v) { return this.m.t + (1 - (v - row.lo) / (row.hi - row.lo)) * (this.rowH - this.m.t - this.m.b); },
        dIdx,
      },
      template: `<div class="chart">
        <p v-if="!outs.length" class="muted small">No MLB outings in the 60 days before this date.</p>
        <template v-else><div v-for="row in rows" :key="row.k">
          <svg :viewBox="'0 0 '+w+' '+rowH" :height="rowH" role="img" :aria-label="row.label+' by outing'">
            <text :x="m.l" :y="m.t+2" font-size="13" fill="var(--ink)">{{row.label}} ({{row.unit}})</text>
            <rect v-if="row.bm!=null" :x="X(T-60)" :width="Math.max(0,X(row.recentFrom)-X(T-60))" :y="Y(row,row.bm+row.bs)" :height="Math.max(1,Y(row,row.bm-row.bs)-Y(row,row.bm+row.bs))" fill="var(--zone)"/>
            <line v-if="row.bm!=null" :x1="X(T-60)" :x2="X(T)" :y1="Y(row,row.bm)" :y2="Y(row,row.bm)" stroke="var(--ink2)" stroke-width="1.5" stroke-dasharray="6 4"/>
            <text v-if="row.bm!=null" :x="X(T-60)+4" :y="Y(row,row.bm)-5" font-size="12" fill="var(--ink2)">Baseline {{ row.fmt(row.bm) }}</text>
            <text v-for="v in [row.lo + (row.hi-row.lo)*0.15, row.hi - (row.hi-row.lo)*0.15]" :key="v" :x="m.l-6" :y="Y(row,v)+4" text-anchor="end" font-size="12" fill="var(--ink2)" class="tab">{{ row.fmt(v) }}</text>
            <line :x1="m.l" :x2="w-m.r" :y1="rowH-m.b" :y2="rowH-m.b" stroke="var(--axis)"/>
            <circle v-for="o in outs" :key="o.day" :cx="X(o.day)" :cy="Y(row,o[row.k])" r="5" fill="var(--s-game)" stroke="var(--bg)" stroke-width="2"><title>{{ dIdx(o.day) }}: {{ row.fmt(o[row.k]) }} {{row.unit}} ({{o.n}} fastballs)</title></circle>
            <text v-for="k in [60,45,30,15,1]" :key="k" :x="X(T-k)" :y="rowH-6" text-anchor="middle" font-size="12" fill="var(--ink2)">{{ dIdx(T-k) }}</text>
          </svg>
        </div></template>
        <div class="legend"><span><i style="background:var(--s-game);border-radius:50%"></i>MLB outing (Statcast)</span><span>Shaded = baseline ±1 SD (outings before the last {{ perf.nRecent || 2 }})</span></div>
      </div>`,
    };

    const ZoneGrid = {
      props: { z: Array, best: Array, title: String },
      methods: { zoneColor },
      computed: {
        cells() {
          if (!this.z) return [];
          const s = 22;
          const o = 14;
          const inner = [];
          for (let i = 0; i < 9; i++) inner.push({ k: i, x: o + (i % 3) * s, y: o + Math.floor(i / 3) * s, w: s, h: s, v: this.z[i] });
          const big = o * 2 + s * 3;
          const outer = [
            { k: 9, x: 0, y: 0, w: big / 2, h: big / 2 }, { k: 10, x: big / 2, y: 0, w: big / 2, h: big / 2 },
            { k: 11, x: 0, y: big / 2, w: big / 2, h: big / 2 }, { k: 12, x: big / 2, y: big / 2, w: big / 2, h: big / 2 },
          ].map((c) => ({ ...c, v: this.z[c.k] }));
          return { inner, outer, big };
        },
      },
      template: `<figure><svg v-if="z" :width="cells.big" :height="cells.big" role="img" :aria-label="title+' zone values'">
        <rect v-for="c in cells.outer" :key="c.k" :x="c.x" :y="c.y" :width="c.w" :height="c.h" :fill="zoneColor(c.v)" :stroke="best.includes(c.k) ? 'var(--ink)' : 'var(--bg)'" :stroke-width="best.includes(c.k) ? 3 : 1"/>
        <rect v-for="c in cells.inner" :key="c.k" :x="c.x" :y="c.y" :width="c.w" :height="c.h" :fill="zoneColor(c.v)" :stroke="best.includes(c.k) ? 'var(--ink)' : 'var(--bg)'" :stroke-width="best.includes(c.k) ? 3 : 1"/>
      </svg><span v-else class="mini">No thrown data</span><figcaption>{{ title }}</figcaption></figure>`,
    };

    // ---------- per-pitch table ----------
    const ArsenalTable = {
      props: { d: Object },
      components: { Grade },
      methods: { f0, f1, pct: (x) => Math.round(x * 100) + '%', res: (v) => signed(-v * 100, 2), raw: (x) => ['R', 'L'].map((s) => (x.resRaw[s] == null ? '—' : signed(-x.resRaw[s] * 100, 1))).join(' / ') },
      computed: { rows() { const a = this.d.ars; return a.types.map((x, i) => ({ x, pR: a.sides.R.pstar[i], pL: a.sides.L.pstar[i] })); } },
      template: `<div class="scroll"><table class="stack"><thead><tr><th>Pitch</th><th>Use vs R / L</th><th>Velo</th><th>IVB</th><th>HB</th><th>Stuff+ vs R / L</th><th>Location+</th><th title="Observed run value beyond Stuff + Location, shrunk by n/(n+598); runs per 100 pitches, + helps the pitcher">Results R / L</th><th>Plan use R / L</th></tr></thead><tbody>
        <tr v-for="r in rows" :key="r.x.t"><td data-l="Pitch"><b>{{ r.x.t }}</b> <span class="mini">{{ r.x.n }} pitches</span></td><td data-l="Use" class="tab">{{ pct(r.x.use.R) }} / {{ pct(r.x.use.L) }}</td><td data-l="Velo" class="tab">{{ f1(r.x.c.velo) }}</td><td data-l="IVB" class="tab">{{ f1(r.x.c.ivb) }}</td><td data-l="HB" class="tab">{{ f1(r.x.c.hb) }}</td><td data-l="Stuff+"><grade :v="r.x.stuffPlus.R"/> <grade :v="r.x.stuffPlus.L"/></td><td data-l="Location+"><grade :v="r.x.locPlus"/></td>
          <td data-l="Results" class="tab" :title="'Raw '+raw(r.x)+' · weighted pitches '+Math.round(r.x.resN.R)+' / '+Math.round(r.x.resN.L)">{{ res(r.x.resUsed.R) }} / {{ res(r.x.resUsed.L) }}</td><td data-l="Plan use" class="tab">{{ pct(r.pR) }} / {{ pct(r.pL) }}</td></tr></tbody></table></div>`,
    };

    // ---------- lineup + Binder-style calling ----------
    const LineupPanel = {
      props: { d: Object },
      components: { Grade, ZoneGrid },
      computed: {
        g() { return game.value; },
        rows() { return this.d.lu ? this.d.lu.rows : []; },
        selId() { const s = store.sel[this.d.pid]; return this.rows.some((r) => r.h.id === s) ? s : this.rows[0] && this.rows[0].h.id; },
        selRow() { return this.rows.find((r) => r.h.id === this.selId); },
        pc() { return this.selRow ? E.pitchCalling(this.d.ars, this.selRow.h) : null; },
        prof() {
          if (!this.selRow) return [];
          const h = this.selRow.h;
          const hand = this.d.pr.t;
          const ty = new Set(this.d.ars.types.map((x) => x.g));
          return [{ g: 'all', v: h.a.o * 100 }].concat(DATA.meta.groups.filter((g) => ty.has(g)).map((g) => ({ g, v: h.a[hand][DATA.meta.groups.indexOf(g)] * 100 })));
        },
        types() { return this.d.ars.types.map((x) => x.t); },
        zones() { return this.pc ? this.pc.areas.filter((a) => this.pc.rows.some((r) => r.cells.find((c) => c.t === a.t && (c.p > 0.03 || c.u > 0.03)))) : []; },
      },
      methods: {
        f0, f2, signed, gradeColor, gradeInk,
        pick(id) { store.sel[this.d.pid] = id; },
        rng(c) { const lo = Math.round(c.lo * 100); const hi = Math.round(c.hi * 100); return hi <= 0 ? '—' : `${lo}–${hi}%`; },
        gname: (g) => ({ FB: 'Fastballs', CT: 'Cutters', BR: 'Sliders/sweepers', CB: 'Curveballs', OS: 'Change-ups/splitters', all: 'Overall' })[g],
      },
      setup() { return { PT: E.PT_NAME }; },
      template: `<div v-if="!g" class="muted">No game on this date.</div><div v-else-if="!d.ars" class="muted">Not enough pitches in the trailing year to grade his arsenal.</div>
      <div v-else class="lu">
        <div>
          <p class="mini" style="margin:0 0 8px">{{ g.h ? 'vs' : '@' }} {{ g.oppN }} batting order. Number = Matchup+ (100 = average arsenal vs average hitter; blue favours the pitcher). Starters weight each slot by expected plate appearances and the times-through-order penalty.</p>
          <button v-for="r in rows" :key="r.h.id" class="lurow" :class="{on: r.h.id===selId}" @click="pick(r.h.id)" :aria-pressed="r.h.id===selId">
            <span class="slot" :style="{background: gradeColor(r.m.plus), color: gradeInk(r.m.plus)}">{{ r.slot }}</span>
            <span><b>{{ r.h.nm }}</b> <span class="mini">{{ r.h.pos }} · bats {{ r.h.b }}<template v-if="r.h.pa"> · {{ r.h.pa }} PA, {{ r.h.woba!=null ? r.h.woba.toFixed(3).replace(/^0/,'') : '—' }} wOBA</template></span></span>
            <grade :v="r.m.plus"/>
          </button>
        </div>
        <div v-if="pc" class="panel">
          <div class="sec-head" style="margin-bottom:4px"><h3>Pitch calling vs {{ selRow.h.nm }}</h3><span>Matchup+ <grade :v="pc.m.plus"/></span></div>
          <p class="mini" style="margin:0 0 8px">Binder method: in each count, a printed range around the plan's share for each pitch, next to his usual share against {{ pc.side === 'L' ? 'left' : 'right' }}-handed hitters. Shaded cells lean away from his usual mix by 10 points or more; the coach accepts or overrides each one.</p>
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px"><span class="mini" style="align-self:center">Hitter vs expectation, runs/100 pitches (negative helps the pitcher):</span><span v-for="p in prof" :key="p.g" class="chip" :title="p.g==='all' ? 'Overall, shrunk' : 'Extra vs '+gname(p.g)+' from this hand, shrunk'">{{ p.g==='all' ? 'Overall' : gname(p.g) }} {{ signed(p.v,2) }}</span></div>
          <div class="scroll"><table class="binder"><thead><tr><th>Count</th><th v-for="t in types" :key="t" :title="PT[t]">{{ t }}</th><th title="Runs per 100 pitches the plan expects to save vs his usual mix">Gain</th></tr></thead><tbody>
            <tr v-for="r in pc.rows" :key="r.cg"><td><b>{{ r.label }}</b><span class="usual">{{ r.counts }}</span></td>
              <td v-for="c in r.cells" :key="c.t" :class="c.lean ? 'lean-'+c.lean : ''"><span class="rng">{{ rng(c) }}</span><span class="usual">usual {{ Math.round(c.u*100) }}%</span></td>
              <td class="tab">{{ signed(r.gain100, 2) }}</td></tr></tbody></table></div>
          <h3 style="margin-top:14px">Where each pitch did best vs {{ pc.side }}HH</h3>
          <p class="mini" style="margin:2px 0 0">Catcher's view. Run value of his pitches as thrown by zone, shrunk to league; outlined = his two best areas. A reference from his history, not a model call.</p>
          <div class="zones"><zone-grid v-for="a in zones" :key="a.t" :z="a.z" :best="a.best" :title="a.t"/></div>
        </div>
      </div>`,
    };

    // ---------- schedule + notes + outings ----------
    const SchedulePanel = {
      props: { d: Object },
      components: { EvChips },
      data: () => ({ snap: null }),
      computed: {
        key() { return planKey(this.d.pid); },
        list() { return store.plans[this.key] || null; },
        fut() { return (this.list || this.d.plans).slice().sort((a, b) => a.day - b.day); },
        days() { return Array.from({ length: H }, (_, k) => T.value + k); },
        can() { return can.value; },
        undoable() { return store.history.some((h) => h.key === this.key); },
        log() { return store.audit.filter((x) => x.pid === this.d.pid).slice(0, 12); },
      },
      methods: {
        dIdxLong, LABEL: (s) => LABEL[s], f1,
        ensure() { if (!store.plans[this.key]) store.plans[this.key] = clone(this.d.plans); return store.plans[this.key]; },
        load(p) { return W.planLoad(p, this.d.pr, this.d.role, store.params); },
        focus() { this.ensure(); this.snap = JSON.stringify(store.plans[this.key]); },
        changed() {
          if (this.snap && this.snap !== JSON.stringify(store.plans[this.key])) { store.history.push({ key: this.key, plans: JSON.parse(this.snap) }); audit(this.d.pid, 'Edited a session in the schedule'); }
          this.snap = JSON.stringify(store.plans[this.key]);
        },
        add(hyp) {
          const a = this.ensure();
          store.history.push({ key: this.key, plans: clone(a) });
          audit(this.d.pid, hyp ? 'Added a what-if appearance today' : 'Added a bullpen session');
          a.push(hyp ? { id: 'h' + Date.now(), day: T.value, setting: 'game', throws: 15, rx: 0.985, note: 'What-if appearance', hyp: true } : { id: 'u' + Date.now(), day: T.value + 1, setting: 'bullpen', throws: 25, rx: 0.85, note: '' });
        },
        remove(p) { const a = this.ensure(); store.history.push({ key: this.key, plans: clone(a) }); audit(this.d.pid, `Removed ${LABEL[p.setting].toLowerCase()} on ${dIdxLong(p.day)} (${p.throws} pitches)`); a.splice(a.findIndex((x) => x.id === p.id), 1); },
        setRx(p, e) { p.rx = Math.max(50, Math.min(100, +e.target.value || 85)) / 100; },
        undo() { for (let k = store.history.length - 1; k >= 0; k--) if (store.history[k].key === this.key) { store.plans[this.key] = store.history[k].plans; store.history.splice(k, 1); audit(this.d.pid, 'Undid a schedule change'); return; } },
        reset() { delete store.plans[this.key]; audit(this.d.pid, 'Reset the schedule to the default'); },
        when(ts) { return new Date(ts).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); },
      },
      template: `<div class="panel">
        <div class="sec-head" style="margin-bottom:6px"><h3>Throwing schedule, next 14 days</h3><span><button class="btn ghost" :disabled="!undoable" @click="undo">Undo</button><button class="btn ghost" @click="reset" :disabled="!can.schedule || !list">Reset</button></span></div>
        <p class="small muted" style="margin:0 0 8px">Starts default to the rotation as it happened; sides between starts are simulated. Edits redraw the projection.</p>
        <p v-if="!can.schedule" class="small warn">Your role can view the schedule but not edit it.</p>
        <div class="scroll"><table class="sched" @focusin="focus" @change="changed"><thead><tr><th>Day</th><th>Session</th><th>Pitches</th><th>Target %</th><th>Load</th><th></th></tr></thead><tbody>
          <template v-for="p in (list || fut)" :key="p.id"><tr>
            <td class="d"><select v-model.number="p.day" :disabled="!can.schedule" aria-label="Day"><option v-for="dd in days" :key="dd" :value="dd">{{ dIdxLong(dd) }}</option></select></td>
            <td class="s"><select v-model="p.setting" :disabled="!can.schedule" aria-label="Session type"><option v-for="s in ['game','bullpen','live','lab']" :key="s" :value="s">{{ LABEL(s) }}</option></select></td>
            <td class="n"><input type="number" min="5" max="130" v-model.number="p.throws" :disabled="!can.schedule" aria-label="Pitches"></td>
            <td class="n"><input type="number" min="50" max="100" :value="Math.round(p.rx*100)" @change="setRx(p,$event)" :disabled="!can.schedule" aria-label="Target percent of max velocity"></td>
            <td class="tab">{{ f1(load(p)) }}</td>
            <td><button class="btn ghost" @click="remove(p)" :disabled="!can.schedule">Remove</button></td></tr>
            <tr v-if="p.note"><td colspan="6" class="tiny muted" style="border-bottom:1px solid var(--line);padding-top:0">{{ p.hyp ? 'What-if, not a real plan' : p.note }}</td></tr></template>
          <tr v-if="!(list || fut).length"><td colspan="6" class="muted small">Nothing planned. {{ d.role==='RP' ? 'Relief outings are not scheduled; use What if he pitches today? to see one on his load.' : '' }}</td></tr></tbody></table></div>
        <div class="form-row"><button class="btn" @click="add(false)" :disabled="!can.schedule">Add session</button><button v-if="d.role==='RP'" class="btn" @click="add(true)">What if he pitches today?</button></div>
        <details v-if="log.length" class="audit"><summary class="small">Change log for {{ d.pr.nm }} ({{ log.length }})</summary><ul class="small"><li v-for="x in log" :key="x.ts+x.what"><span class="muted">{{ when(x.ts) }} · {{ x.role }} · board date {{ x.date.slice(5) }}</span> {{ x.what }}</li></ul></details>
        <div v-for="w in d.warn" :key="w.day+w.text" class="warn"><svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.8l8.6 15.4H1.4z" fill="var(--warn)"/><rect x="9" y="7" width="2" height="5.4" rx="1" fill="#0b0b0b"/><circle cx="10" cy="14.6" r="1.2" fill="#0b0b0b"/></svg><div><b>{{ dIdxLong(w.day) }}.</b> {{ w.text }} <ev-chips :ids="w.ev"/></div></div>
      </div>`,
    };

    const NotesPanel = {
      props: { d: Object },
      data: () => ({ text: '', role: 'Director of Pitching', vis: 'staff' }),
      computed: {
        can() { return can.value; },
        all() { return (store.notes[this.d.pid] || []).slice().sort((a, b) => b.ts - a.ts); },
        shown() { return this.all.filter((n) => n.vis !== 'medical' || this.can.medical); },
        hidden() { return this.all.length - this.shown.length; },
      },
      methods: {
        add() {
          if (!this.text.trim()) return;
          const a = store.notes[this.d.pid] || (store.notes[this.d.pid] = []);
          a.push({ id: 'n' + Date.now(), ts: Date.now(), when: new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), forDate: store.date, role: this.role, vis: this.vis, text: this.text.trim() });
          audit(this.d.pid, `Added a ${this.vis === 'medical' ? 'medical-only ' : ''}note as ${this.role}`);
          this.text = '';
        },
        del(n) { const a = store.notes[this.d.pid]; a.splice(a.indexOf(n), 1); audit(this.d.pid, 'Deleted a note'); },
        dShort,
      },
      setup() { return { NOTE_ROLES }; },
      template: `<div class="panel"><h3>Notes</h3>
        <form v-if="can.notes" @submit.prevent="add"><label class="small" for="note-text">Add a note</label><textarea id="note-text" v-model="text" placeholder="What did you see, decide or ask for?"></textarea>
          <div class="form-row"><select id="note-role" v-model="role" aria-label="Author role"><option v-for="r in NOTE_ROLES" :key="r">{{ r }}</option></select><select id="note-vis" v-model="vis" aria-label="Who can see it"><option value="staff">Whole staff</option><option value="medical">Medical only</option></select><button class="btn primary" type="submit">Save note</button></div></form>
        <p v-else class="small muted">Your role can read notes but not add them.</p>
        <div v-for="n in shown" :key="n.id" class="note"><div class="meta"><b style="color:var(--ink)">{{ n.role }}</b><span>{{ n.when }} · about {{ dShort(n.forDate) }}</span><span v-if="n.vis==='medical'" class="chip med">Medical only</span><button v-if="can.notes" class="btn ghost tiny" style="min-height:28px" @click="del(n)">Delete</button></div><p>{{ n.text }}</p></div>
        <p v-if="hidden" class="small muted">{{ hidden }} medical-only note{{ hidden>1?'s':'' }} hidden for your role.</p>
        <p v-if="!all.length" class="small muted">No notes yet. Notes stay in this browser.</p>
      </div>`,
    };

    const OutingsPanel = {
      props: { d: Object },
      computed: {
        rows() { return this.d.S.list.filter((s) => s.real && s.day < T.value).slice(-10).reverse(); },
      },
      methods: {
        dIdxLong, oppOf,
        fk(s) { return `${this.d.pid}-${s.pk}`; },
        isF(s) { return !!store.flagged[this.fk(s)]; },
        tog(s) { const k = this.fk(s); if (store.flagged[k]) delete store.flagged[k]; else store.flagged[k] = { name: this.d.pr.nm, label: `${dShort(W.dateOf(s.day))} ${oppOf(s.pk, s.tm)}`, pk: s.pk }; },
      },
      template: `<div class="panel"><div class="sec-head" style="margin-bottom:4px"><h3>Recent MLB outings</h3><span class="mini">Real Statcast. Flag an outing to send its pitches to the biomechanics viewer.</span></div>
        <div class="scroll"><table class="ses stack"><thead><tr><th>Day</th><th>Game</th><th>Role</th><th>Pitches</th><th>FB velo</th><th>Release ht</th><th>Arm angle</th><th>Biomechanics</th></tr></thead><tbody>
          <tr v-for="s in rows" :key="s.pk" :class="{flagged: isF(s)}"><td data-l="Day">{{ dIdxLong(s.day) }}</td><td data-l="Game">{{ oppOf(s.pk, s.tm) }}</td><td data-l="Role">{{ s.start ? 'Start' : 'Relief' }}</td><td data-l="Pitches" class="tab">{{ s.n }}</td><td data-l="FB velo" class="tab">{{ s.fb && s.fb[6] ? s.fb[0].toFixed(1) : '—' }}</td><td data-l="Release ht" class="tab">{{ s.fb && s.fb[6] ? s.fb[2].toFixed(2) + ' ft' : '—' }}</td><td data-l="Arm angle" class="tab">{{ s.fb && s.fb[7] != null ? s.fb[7].toFixed(1) + '°' : '—' }}</td>
            <td data-l="Biomechanics"><button class="chip flagbtn" :class="{on: isF(s)}" @click="tog(s)" :aria-pressed="isF(s)">{{ isF(s) ? 'Sent to viewer' : 'Send to viewer' }}</button></td></tr>
          <tr v-if="!rows.length"><td colspan="8" class="muted small">No MLB outings in 2026 before this date.</td></tr></tbody></table></div></div>`,
    };

    // ---------- views ----------
    const GameLine = {
      computed: { g() { return game.value; } },
      methods: { dLong },
      template: `<div class="gameline" v-if="g"><span><b>{{ dLong(g.d) }}</b> · {{ g.h ? 'vs' : '@' }} {{ g.oppN }}</span><span>Nats starter: <b>{{ g.np.length ? (DATA.pitchers[g.np[0]] ? DATA.pitchers[g.np[0]].nm : 'TBD') : 'TBD' }}</b></span><span>Opposing starter: <b>{{ g.osp || 'TBD' }}</b></span><span class="mini">Final, shown for review: {{ g.w ? 'W' : 'L' }} {{ g.r[0] }}–{{ g.r[1] }}</span></div>`,
      setup() { return { DATA }; },
    };

    // ---------- bullpen rankings ----------
    const listAnd = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
    const r9Color = (x) => gradeColor(100 + x * 18);
    const r9Ink = (x) => gradeInk(100 + x * 18);
    const r9f = (x) => (x == null || isNaN(x) ? '—' : (x > 0.004 ? '+' : x < -0.004 ? '−' : '') + Math.abs(x).toFixed(2));
    const spotsTxt = (js) => {
      // compress consecutive lineup spots: [1,2,3,6] -> "1–3, 6"
      const a = js.map((j) => j + 1).sort((x, y) => x - y);
      const out = [];
      for (let i = 0; i < a.length; i++) {
        let k = i;
        while (k + 1 < a.length && a[k + 1] === a[k] + 1) k++;
        out.push(k > i ? `${a[i]}–${a[k]}` : `${a[i]}`);
        i = k;
      }
      return out.join(', ');
    };
    const RUNS_PER_WIN = 10; // The Book's rule of thumb for converting runs to wins at average leverage
    const rankUI = reactive({ unit: 'inning', includeDown: false, view: 'arms', sel: null });

    const RankView = {
      components: { StatusPill, GameLine, EvChips },
      computed: {
        base() { return rankRel.value; },
        g() { return game.value; },
        lu() { return this.g ? this.g.lu : []; },
        ui() { return rankUI; },
        bp() { return store.bp; },
        R() {
          if (!this.base || !this.base.rel.length) return null;
          return Vue.markRaw(PWRank.rank(DATA, E, this.base.rel, this.lu, { unit: rankUI.unit, includeDown: rankUI.includeDown }));
        },
        rows() {
          if (!this.R) return [];
          const R = this.R;
          const ix = R.arms.map((a, i) => i);
          return ix.sort((x, y) => (R.arms[y].avail - R.arms[x].avail) || (R.arms[y].mean ?? -9) - (R.arms[x].mean ?? -9) || R.arms[y].cells.reduce((s, c) => s + c.r9, 0) - R.arms[x].cells.reduce((s, c) => s + c.r9, 0)).map((i) => ({ i, a: R.arms[i] }));
        },
        nAvail() { return this.R ? this.R.arms.filter((a) => a.avail).length : 0; },
        nAll() { return this.base ? this.base.rel.length + this.base.out.length : 0; },
        down() {
          if (!this.base) return [];
          return this.base.rel.filter((r) => r.budget < PWRank.MIN_ENTRY).map((r) => ({ nm: r.nm, pid: r.pid, why: r.why })).concat(this.base.out.map((o) => ({ nm: o.x.pr.nm, pid: o.x.pid, why: o.why })));
        },
        headline() { return this.g ? `${this.nAvail} of ${this.nAll} relievers can pitch ${this.g.dn === 'day' ? 'today' : 'tonight'}` : 'Bullpen ranks'; },
        spotRows() {
          if (!this.R) return [];
          const R = this.R;
          const n = Math.max(...R.spots.map((s) => s.order.length));
          return Array.from({ length: n }, (_, k) => R.spots.map((s, j) => { const i = s.order[k]; return i == null ? null : { i, a: R.arms[i], c: R.arms[i].cells[j] }; }));
        },
        topSpot() {
          if (!this.R) return [];
          return this.R.spots.map((s, j) => { const i = s.order[0]; return i == null ? null : { i, a: this.R.arms[i], c: this.R.arms[i].cells[j] }; });
        },
        sel() {
          const s = rankUI.sel;
          if (!s || !this.R || !this.R.arms[s.i]) return null;
          const a = this.R.arms[s.i];
          const c = a.cells[s.j];
          const other = c.vs != null ? this.R.arms[c.vs] : null;
          const innRuns = c.edge != null ? (c.edge / 9) * (c.bf / (PWRank.pa9(DATA) / 9)) : null; // edge over this unit, in runs
          const parts = c.faces.map((f) => ({ ...f, h: this.lu[f.slot], p: a.row[f.slot].parts }));
          return { a, c, j: s.j, other, innRuns, parts };
        },
        unitLabel() { return PWRank.UNITS[rankUI.unit]; },
        calib() { return DATA.studies.match; },
        famil() { return DATA.studies.famil; },
        liRows() {
          // fresh inning, Nats pitching, by inning and Nats margin
          if (!this.g) return [];
          const half = this.g.h ? 0 : 1;
          const diffs = [-3, -2, -1, 0, 1, 2, 3, 4];
          return [6, 7, 8, 9].map((inn) => ({ inn, li: diffs.map((d) => PWRank.LIat(DATA, inn, half, 0, this.g.h ? d : -d)) }));
        },
      },
      methods: {
        lastName, f0, f1, f2, signed, r9f, r9Color, r9Ink, spotsTxt, dShort,
        h(j) { return this.lu[j] || { nm: '—', b: '' }; },
        pick(i, j) { rankUI.sel = rankUI.sel && rankUI.sel.i === i && rankUI.sel.j === j ? null : { i, j }; this.$nextTick(() => { const el = document.getElementById('rk-detail'); if (el && rankUI.sel) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }); },
        isSel(i, j) { return rankUI.sel && rankUI.sel.i === i && rankUI.sel.j === j; },
        armNote(a) {
          if (!a.avail && !rankUI.includeDown) return 'Down tonight';
          if (!a.tops.length) {
            const best = a.cells.map((c, j) => ({ c, j })).sort((x, y) => y.c.edge - x.c.edge)[0];
            return best ? `Not first anywhere. Closest vs ${best.j + 1} (${lastName(this.h(best.j).nm)}), ${r9f(best.c.edge)} behind ${lastName(this.R.arms[best.c.vs].nm)}.` : '';
          }
          const tops = a.tops.map((j) => a.cells[j]);
          const big = a.tops[0];
          const lo = Math.min(...tops.map((c) => c.edge));
          const hi = Math.max(...tops.map((c) => c.edge));
          return `First vs ${spotsTxt(a.tops)}. Biggest edge vs ${big + 1} (${lastName(this.h(big).nm)}): ${r9f(a.cells[big].edge)} over ${lastName(this.R.arms[a.cells[big].vs].nm)}${a.tops.length > 1 ? `; range ${r9f(lo)} to ${r9f(hi)}` : ''}.`;
        },
        cellTitle(a, j) {
          const c = a.cells[j];
          const vs = c.vs != null ? lastName(this.R.arms[c.vs].nm) : '';
          return `${a.nm} vs ${j + 1} ${this.h(j).nm}: ${r9f(c.r9)} runs/9 vs an average arm${c.rank ? ` · #${c.rank}` : ''}${c.edge != null && vs ? ` · ${c.rank === 1 ? r9f(c.edge) + ' over ' + vs : r9f(c.edge) + ' behind ' + vs}` : ''}${c.pBest != null ? ` · P(best) ${Math.round(c.pBest * 100)}%` : ''} · ~${f0(c.pitches)} pitches${c.capped ? ' (limit reached before the inning likely ends)' : ''}`;
        },
        winsAt(runs, li) { return (runs / RUNS_PER_WIN) * li * 100; },
        print() { window.print(); },
      },
      template: `<div>
        <section class="band zone rk-top"><div class="wrap">
          <h1>{{ headline }}</h1>
          <game-line/>
          <p style="max-width:85ch;margin-bottom:6px">Every available reliever, ranked against every spot in tonight's {{ g ? g.oppN : '' }} order. Use this to decide when the best arm is worth spending and when the next one is close enough to save him. Values are runs per 9 innings better (+) or worse (−) than an average MLB arsenal against those hitters.</p>
          <p v-if="down.length" class="small" style="margin:0"><b>Down tonight:</b> <span v-for="(x,k) in down" :key="x.pid">{{ x.nm }} <span class="muted">({{ x.why.replace(/^(Rest|Limit|Monitor): /, '').replace(/^./, c => c.toLowerCase()) }})</span>{{ k < down.length-1 ? '; ' : '' }}</span></p>
          <div class="rkctl">
            <div><span class="small muted">Rank by</span><span class="segb" role="radiogroup" aria-label="Unit"><button v-for="(lbl,k) in {inning:'A full inning',three:'Next three hitters',one:'One hitter'}" :key="k" role="radio" :aria-checked="ui.unit===k" :class="{on: ui.unit===k}" @click="ui.unit=k">{{ lbl }}</button></span></div>
            <div><span class="small muted">Show</span><span class="segb" role="radiogroup" aria-label="View"><button role="radio" :aria-checked="ui.view==='arms'" :class="{on: ui.view==='arms'}" @click="ui.view='arms'">Each reliever</button><button role="radio" :aria-checked="ui.view==='spots'" :class="{on: ui.view==='spots'}" @click="ui.view='spots'">Best arm by spot</button></span></div>
            <label class="small">Workload caution<select id="bp-caution" v-model="bp.caution"><option value="low">Low (ratio cap 1.60)</option><option value="normal">Normal (1.50)</option><option value="high">High (1.40)</option></select></label>
            <label class="small"><input type="checkbox" v-model="ui.includeDown"> Rank arms that are down too</label>
            <button class="btn ghost" @click="print">Print dugout card</button>
          </div>
          <p class="mini" style="margin:8px 0 0">{{ unitLabel }}{{ ui.unit==='inning' ? ': each hitter weighted by his chance of coming up in a fresh inning, with within-outing fatigue and the pitch limit' : ui.unit==='three' ? ': the MLB minimum for a new pitcher (Rule 5.10(g))' : ': the platoon matchup alone; the three-batter minimum still applies in a game' }}.</p>
        </div></section>

        <section class="band" v-if="R"><div class="wrap">
          <div class="scroll"><table v-if="ui.view==='arms'" class="rk">
            <thead><tr><th class="rk-name">Reliever</th><th class="rk-lim">Tonight</th>
              <th v-for="(x,j) in lu" :key="x.id" class="rk-h"><span class="rk-slot">{{ j+1 }} · bats {{ x.b }}</span><b>{{ lastName(x.nm) }}</b></th>
              <th class="rk-note">Where he's first</th></tr></thead>
            <tbody><tr v-for="r in rows" :key="r.a.pid" :class="{dim: !r.a.avail}">
              <th class="rk-name"><a :href="'#p-'+r.a.pid">{{ r.a.nm }}</a><span class="mini muted rk-n">{{ r.a.hand }}HP · {{ r.a.n.toLocaleString() }} pitches graded</span></th>
              <td class="rk-lim small"><template v-if="r.a.avail"><b class="tab">≤ {{ r.a.budget }}</b><span class="mini">{{ r.a.src.keep==null ? '' : r.a.src.keep===0 ? 'any outing rules out tomorrow' : '≤ ' + r.a.src.keep + ' keeps tomorrow' }}</span></template><template v-else><b>Down</b><span class="mini">{{ r.a.src.why.replace(/^(Rest|Limit|Monitor): /, '') }}</span></template></td>
              <td v-for="(c,j) in r.a.cells" :key="j" class="rk-c" :class="{first: c.rank===1, sel: isSel(r.i,j)}" :style="{background: r9Color(c.r9), color: r9Ink(c.r9)}" :title="cellTitle(r.a,j)" tabindex="0" @click="pick(r.i,j)" @keydown.enter="pick(r.i,j)">
                <span class="rk-rank" v-if="c.rank">{{ c.rank }}</span><span class="tab">{{ r9f(c.r9) }}</span><span v-if="c.rank===1 && c.pOver<0.6" class="rk-toss" title="Within the uncertainty of the next arm">≈</span><span v-if="c.capped" class="rk-cap" title="His pitch limit likely runs out before the inning ends">limit</span></td>
              <td class="rk-note small">{{ armNote(r.a) }}</td></tr></tbody></table>
            <table v-else class="rk spots">
              <thead><tr><th class="rk-name">Rank</th><th v-for="(x,j) in lu" :key="x.id" class="rk-h"><span class="rk-slot">{{ j+1 }} · bats {{ x.b }}</span><b>{{ lastName(x.nm) }}</b><span class="mini rk-then" v-if="topSpot[j]">first-place P(best) {{ Math.round(topSpot[j].c.pBest*100) }}%</span></th></tr></thead>
              <tbody><tr v-for="(row,k) in spotRows" :key="k"><th class="rk-name">{{ k+1 }}</th>
                <td v-for="(x,j) in row" :key="j" class="rk-c" :class="{first: k===0, sel: x && isSel(x.i,j)}" :style="x ? {background: r9Color(x.c.r9), color: r9Ink(x.c.r9)} : {}" :title="x ? cellTitle(x.a,j) : ''" tabindex="0" @click="x && pick(x.i,j)" @keydown.enter="x && pick(x.i,j)">
                  <template v-if="x"><b>{{ lastName(x.a.nm) }}</b> <span class="tab">{{ r9f(x.c.r9) }}</span><span v-if="k===0 && x.c.pOver<0.6" class="rk-toss">≈</span><span v-if="x.c.capped" class="rk-cap">limit</span></template></td></tr></tbody></table></div>
          <div class="legend" style="margin-top:10px"><span>Runs per 9 vs an average arm:</span><span class="lg" :style="{background:r9Color(-1),color:r9Ink(-1)}">−1.00</span><span class="lg" :style="{background:r9Color(-0.5),color:r9Ink(-0.5)}">−0.50</span><span class="lg" :style="{background:r9Color(0)}">0</span><span class="lg" :style="{background:r9Color(0.5),color:r9Ink(0.5)}">+0.50</span><span class="lg" :style="{background:r9Color(1),color:r9Ink(1)}">+1.00</span><span>Small number = rank among available arms. Outlined = first. ≈ = first, but within the uncertainty of the next arm. <b>limit</b> = his pitch limit likely runs out first.</span></div>

          <div id="rk-detail" class="panel rk-detail" v-if="sel">
            <div class="sec-head" style="margin-bottom:6px"><h3>{{ sel.a.nm }} vs spot {{ sel.j+1 }}, {{ h(sel.j).nm }} ({{ h(sel.j).b }})</h3><button class="btn ghost" @click="ui.sel=null">Close</button></div>
            <div class="tiles">
              <div class="tile"><div class="k">Runs per 9 vs average</div><div class="v tab">{{ r9f(sel.c.r9) }}</div><div class="k">{{ sel.c.rank ? 'rank ' + sel.c.rank + ' of ' + R.pool.length : 'not ranked: down tonight' }}</div></div>
              <div class="tile" v-if="sel.other"><div class="k">{{ sel.c.rank===1 ? 'Edge over the next arm' : 'Behind the best arm' }}</div><div class="v tab">{{ r9f(sel.c.edge) }}</div><div class="k">{{ lastName(sel.other.nm) }} · P({{ lastName(sel.a.nm) }} truly better) {{ Math.round(sel.c.pOver*100) }}%</div></div>
              <div class="tile" v-if="sel.innRuns!=null"><div class="k">That edge in wins, this {{ ui.unit==='inning' ? 'inning' : ui.unit==='three' ? 'stretch' : 'PA' }}</div><div class="v tab">{{ signed(winsAt(sel.innRuns,1),2) }}%</div><div class="k">at average leverage · {{ signed(winsAt(sel.innRuns,2),2) }}% at LI 2 · {{ signed(winsAt(sel.innRuns,3),2) }}% at LI 3</div></div>
              <div class="tile"><div class="k">Pitches for this</div><div class="v tab">~{{ f0(sel.c.pitches) }}</div><div class="k">{{ sel.a.avail ? 'limit ' + sel.a.budget + (sel.c.capped ? ' · runs out first' : '') : 'down tonight' }}</div></div>
              <div class="tile"><div class="k">P(best at this spot)</div><div class="v tab">{{ sel.c.pBest!=null ? Math.round(sel.c.pBest*100) + '%' : '—' }}</div><div class="k">from his grade's uncertainty ({{ sel.a.n.toLocaleString() }} pitches)</div></div>
            </div>
            <div class="scroll" style="margin-top:12px"><table class="stack"><thead><tr><th>Hitter</th><th>Comes up</th><th>His quality</th><th>His platoon split</th><th>Fit vs this hitter</th><th>League platoon</th><th>Pitched yesterday</th><th>Runs saved this PA</th></tr></thead><tbody>
              <tr v-for="f in sel.parts" :key="f.slot"><td data-l="Hitter"><b>{{ f.slot+1 }}. {{ f.h.nm }}</b> <span class="mini">{{ f.h.b }}</span></td><td data-l="Comes up" class="tab">{{ Math.round(f.reach*100) }}%</td><td data-l="Quality" class="tab">{{ signed(f.p.quality*100,1) }}</td><td data-l="Split" class="tab">{{ signed(f.p.split*100,1) }}</td><td data-l="Fit" class="tab">{{ signed(f.p.fit*100,1) }}</td><td data-l="Platoon" class="tab">{{ signed(f.p.platoon*100,1) }}</td><td data-l="B2B" class="tab">{{ f.p.b2b ? signed(f.p.b2b*100,1) : '—' }}</td><td data-l="Runs saved" class="tab"><b>{{ signed(f.rs*100,1) }}</b></td></tr></tbody></table></div>
            <p class="tiny muted">Runs per 100 PA. Each part is already multiplied by its calibration slope from the 2026 second-half test (quality ×{{ calib.between[0].toFixed(2) }}, split ×{{ calib.side[0].toFixed(2) }}, fit ×{{ Math.min(1,calib.inter[0]).toFixed(2) }}). "Runs saved" also includes within-outing fatigue. <a :href="'#p-'+sel.a.pid">Pitch calling vs each hitter is on his page →</a></p>
          </div>
          <p v-else class="small muted rk-hint" style="margin-top:12px">Click any cell for the hitter-by-hitter breakdown, the edge in wins at different leverages, and how sure the ranking is.</p>

          <details class="more"><summary>When the edge matters: leverage index by inning and score <span class="mini">· fresh inning, Nats pitching</span></summary>
            <div class="scroll"><table class="grid li"><thead><tr><th>Inning</th><th v-for="d in [-3,-2,-1,0,1,2,3,4]" :key="d">{{ d===0 ? 'Tied' : d>0 ? 'Up ' + d : 'Down ' + (-d) }}</th></tr></thead>
              <tbody><tr v-for="r in liRows" :key="r.inn"><th>{{ r.inn }}th</th><td v-for="(v,k) in r.li" :key="k" class="tab" :style="{background: 'color-mix(in srgb, var(--accent) ' + Math.min(60, v*18) + '%, var(--card))'}">{{ f2(v) }}</td></tr></tbody></table></div>
            <p class="tiny muted">Expected swing in win probability over the next plate appearance, relative to an average one (1.0), from the base-out chain fit to 182,032 2025 PAs. Multiply an arm's edge in wins by this number. <ev-chips :ids="['tango2007','own_chain']"/></p>
          </details>
          <details class="more"><summary>Can these rankings be trusted? <span class="mini">· tested on 2026 second-half pitches the model never saw</span></summary>
            <p class="small">The model's parts were fit on pitches before July 1, 2026 and then scored against {{ calib.n.toLocaleString() }} pitches after it ({{ calib.nPitchers }} pitchers, {{ calib.nBatters }} hitters). A slope of 1 means the part predicts exactly as much as it claims; 0 means it is noise.</p>
            <table class="stack"><thead><tr><th>Part of the ranking</th><th>Slope, 95% interval</th><th>What it means</th></tr></thead><tbody>
              <tr><td data-l="Part">Pitcher quality (between pitchers)</td><td data-l="Slope" class="tab">{{ calib.between[0].toFixed(2) }} [{{ calib.between[1].toFixed(2) }}, {{ calib.between[2].toFixed(2) }}]</td><td data-l="Meaning">Real; spread about 20% too wide, so it is scaled down.</td></tr>
              <tr><td data-l="Part">His platoon split (within pitcher)</td><td data-l="Slope" class="tab">{{ calib.side[0].toFixed(2) }} [{{ calib.side[1].toFixed(2) }}, {{ calib.side[2].toFixed(2) }}]</td><td data-l="Meaning">Real, slightly too wide; scaled down.</td></tr>
              <tr><td data-l="Part">Fit vs this hitter's pitch-type weaknesses</td><td data-l="Slope" class="tab">{{ calib.inter[0].toFixed(2) }} [{{ calib.inter[1].toFixed(2) }}, {{ calib.inter[2].toFixed(2) }}]</td><td data-l="Meaning">Real but small and noisy; kept at full weight (capped at 1).</td></tr>
              <tr><td data-l="Part">League platoon advantage the model misses</td><td data-l="Slope" class="tab">{{ (calib.same[0]*100).toFixed(2) }} [{{ (calib.same[1]*100).toFixed(2) }}, {{ (calib.same[2]*100).toFixed(2) }}] runs/100 pitches</td><td data-l="Meaning">Same-handed matchups are a little better for the pitcher than the model says; added back.</td></tr>
            </tbody></table>
            <p class="small" style="margin-top:10px"><b>Seeing the same hitters again.</b> In the regular season, a hitter who faced a reliever in the previous three days did no better against him: {{ signed(famil.A.seen1[0]*1000,0) }} wOBA points [{{ signed(famil.A.seen1[1]*1000,0) }}, {{ signed(famil.A.seen1[2]*1000,0) }}], comparing hitters inside the same relief appearance ({{ famil.nSeen.toLocaleString() }} repeat PAs of {{ famil.nPA.toLocaleString() }}). Pitching yesterday does cost him: {{ signed(famil.B.y1_1_15[0]*1000,0) }} to {{ signed(famil.B.y1_16_25[0]*1000,0) }} wOBA points. So the ranks include the back-to-back penalty but no familiarity penalty. The postseason, with five or more games against one lineup, may differ. <ev-chips :ids="['own_famil','gordon2023']"/></p>
            <p class="tiny muted">Ranks among close arms are not stable: P(best) and the ≈ mark use each arm's grade uncertainty, as league tables should. <ev-chips :ids="['own_match','goldstein1996','hall2009','healey2015','doo2018']"/></p>
          </details>
        </div></section>
        <section class="band" v-else><div class="wrap"><p class="muted">{{ g ? 'No graded relievers on the active roster for this date.' : 'No game on this date.' }}</p></div></section>
      </div>`,
      setup() { return { store, DATA }; },
    };

    const TodayView = {
      components: { StatusPill, Grade, GameLine, EvChips },
      setup() { return { store }; },
      computed: {
        B() { return board.value; },
        g() { return game.value; },
        pen() {
          const rows = this.B.rows.filter((x) => x.role === 'RP');
          const lu = (x) => (x.lu ? x.lu.plus : 0);
          const can = (x) => (x.budget && x.budget.max >= 10 ? 0 : 1);
          return rows.sort((a, b) => can(a) - can(b) || a.ev.level - b.ev.level || lu(b) - lu(a));
        },
        rot() { return this.B.rows.filter((x) => x.role === 'SP').sort((a, b) => b.ev.level - a.ev.level || (b.lu ? b.lu.plus : 0) - (a.lu ? a.lu.plus : 0)); },
        il() { return this.B.il; },
        avail() { return this.pen.filter((x) => x.budget && x.budget.max >= 10).length; },
        headline() { return `${this.avail} of ${this.pen.length} relievers can pitch ${this.g ? (this.g.dn === 'day' ? 'today' : 'tonight') + ' ' + (this.g.h ? 'vs' : 'at') + ' ' + this.g.oppN : 'today'}`; },
        sub() {
          const down = this.pen.filter((x) => !x.budget || x.budget.max < 10).map((x) => `${lastName(x.pr.nm)} (${(x.budget && x.budget.binding[0] ? x.budget.binding[0].why : x.ev.label).replace(/^(Rest|Limit|Monitor): /, '').replace(/^./, (c) => c.toLowerCase())})`);
          const short = this.pen.filter((x) => x.budget && x.budget.max >= 10 && x.budget.max <= 20).map((x) => `${lastName(x.pr.nm)} ${x.budget.max}`);
          const parts = [];
          if (down.length) parts.push(`Down: ${listAnd(down)}.`);
          if (short.length) parts.push(`Short limits: ${listAnd(short)} pitches.`);
          if (!parts.length) parts.push('The whole bullpen is available at normal limits.');
          return parts.join(' ');
        },
        counts() { const c = [0, 0, 0, 0]; for (const x of this.pen) c[x.ev.level]++; return c; },
        trav() { return travelNow.value; },
      },
      methods: {
        open, nextStart, lastStart, lastOuting, f2, f0, signed, dShort, lastName,
        use4(x) {
          return [4, 3, 2, 1].map((k) => {
            const day = T.value - k;
            const s = x.ser[day];
            const wd = new Date(W.dateOf(day) + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' });
            if (!s) return { wd, cls: '', v: '–', t: '' };
            if (s.app) return { wd, cls: 'app', v: s.pitches, t: `${s.pitches} game pitches (Statcast)` };
            if (s.throws) return { wd, cls: 'bp', v: 'S', t: `Simulated ${s.throws}-throw side` };
            return { wd, cls: '', v: '–', t: 'No tracked throws' };
          });
        },
        lvl: (l) => W.LEVEL[l],
      },
      template: `<div>
        <section class="band zone"><div class="wrap">
          <div class="headline"><div><h1>{{ headline }}</h1><game-line/><p>{{ sub }} <a v-if="g" href="#ranks" class="small">How each reliever ranks against tonight's order →</a></p>
            <p v-if="trav && Math.abs(trav.mis) >= 2" class="small travel">Body clock: the team is {{ Math.abs(trav.mis) }} h {{ trav.mis > 0 ? 'east' : 'west' }} of where it was adapted ({{ trav.venue }} {{ trav.shift ? 'today' : 'after recent travel' }}). Eastward jet lag hurt MLB pitching in a 20-season study, mainly through home runs, and the team with the body-clock edge wins about 52% of games. <ev-chips :ids="['song2017','winter2009']"/></p></div>
            <div class="counts"><status-pill v-for="(c,l) in counts" :key="l" :level="l" :count="c" v-show="c"/></div></div>
          <div class="pen">
            <button v-for="x in pen" :key="x.pid" class="pcard" :class="'lv'+x.ev.level" @click="open(x.pid)" :aria-label="x.pr.nm+', '+lvl(x.ev.level)">
              <div class="pc-top"><b>{{ x.pr.nm }}</b><span class="muted small"><template v-if="x.pr.num">#{{ x.pr.num }} · </template>{{ x.pr.t }}HP</span></div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><status-pill :level="x.ev.level"/><span v-if="x.lu" class="mini">vs {{ g.opp }} <grade :v="x.lu.plus"/></span></div>
              <div class="driver">{{ x.ev.flags.length ? x.ev.flags[0].title : 'No flags' }}</div>
              <div class="use4"><div v-for="u in use4(x)" :key="u.wd" :class="u.cls" :title="u.t"><span class="muted">{{ u.wd }}</span><b class="tab">{{ u.v }}</b></div></div>
              <div class="nums"><span>Limit today<b>{{ x.budget && x.budget.max>=10 ? '≤ '+x.budget.max+' p' : 'None' }}</b></span><span>Keeps tomorrow<b>{{ x.keep==null || x.budget.max<10 ? '—' : x.keep===0 ? 'Not if used' : '≤ '+x.keep+' p' }}</b></span><span>Arsenal+<b>{{ x.ars ? f0(x.ars.arsenalPlus) : '—' }}</b></span></div>
              <div v-if="x.simEv" class="simrow mini" :class="{on: x.simEv.level}">Club data (simulated): {{ x.simEv.level ? x.simEv.flags[0].title : 'normal' }}</div>
            </button>
          </div>
          <div class="simbar"><label class="small"><input type="checkbox" v-model="store.sim.show"> Show simulated club data</label><label class="small"><input type="checkbox" v-model="store.sim.use" :disabled="!store.sim.show"> Let it lower pitch limits</label><span class="tiny muted">Wellness, force plate, range of motion, strength, arm sensor and markerless biomechanics are simulated to show where the club's data plugs in. Off by default in recommendations.</span></div>
          <p class="tiny muted" style="margin-top:10px">Sorted: available arms first, best matchup against today's lineup first. Usage strip: real game pitches from Statcast; S = simulated side session. Limits are in pitches: the tightest of status, schedule, projected workload ratio and his usual long outing. Grades: 100 = league average, blue favours the pitcher.</p>
        </div></section>
        <section class="band"><div class="wrap">
          <div class="sec-head"><h2>Rotation</h2><span class="muted small">Turn ratio = this turn so far vs the same days of his last four turns</span></div>
          <div class="scroll"><table class="stack"><thead><tr><th>Pitcher</th><th>Status</th><th>Next start</th><th>Pitch target</th><th>Last start · pitches</th><th>Turn ratio</th><th>Arsenal+</th><th>vs {{ g ? g.opp : 'opponent' }}</th><th>FB vs base</th><th>Main flag</th></tr></thead>
          <tbody><tr v-for="x in rot" :key="x.pid" class="row" tabindex="0" @click="open(x.pid)" @keydown.enter="open(x.pid)">
            <td class="namecell"><b>{{ x.pr.nm }}</b><span class="muted small">{{ x.pr.t }}HP</span></td><td><status-pill :level="x.ev.level"/></td><td>{{ nextStart(x.pid) }}</td><td class="tab" :title="x.target ? x.target.why : ''">{{ x.target ? (x.target.target ? x.target.target : 'Push') : '—' }}</td><td class="tab">{{ lastStart(x) }}</td><td class="tab">{{ x.ev.lowBase && !x.ev.inTurn ? 'low base' : f2(x.ev.ratio) }}</td>
            <td><grade v-if="x.ars" :v="x.ars.arsenalPlus"/><span v-else>—</span></td><td><grade v-if="x.lu" :v="x.lu.plus"/><span v-else>—</span></td><td class="tab">{{ x.ev.perf.ok ? signed(x.ev.perf.dVelo) : '—' }}</td><td>{{ x.ev.flags.length ? x.ev.flags[0].title : '—' }}</td></tr></tbody></table></div>
        </div></section>
        <section class="band zone"><div class="wrap">
          <div class="sec-head"><h2>Injured list</h2><span class="muted small">Status from public MLB transactions; the medical staff own it, so this board computes no workload status for these pitchers</span></div>
          <div class="scroll"><table class="stack"><thead><tr><th>Pitcher</th><th>IL status</th><th>Since</th><th>Last MLB outing</th></tr></thead><tbody>
            <tr v-for="x in il" :key="x.pid" class="row" tabindex="0" @click="open(x.pid)" @keydown.enter="open(x.pid)"><td class="namecell"><b>{{ x.pr.nm }}</b><span class="muted small">{{ x.pr.t }}HP</span></td><td><span class="chip med">{{ x.il.status }}</span></td><td>{{ dShort(x.il.since) }}</td><td>{{ lastOuting(x.pid) }}</td></tr>
            <tr v-if="!il.length"><td colspan="4" class="muted small">No pitchers on the injured list.</td></tr></tbody></table></div>
        </div></section>
      </div>`,
    };

    // ---------- internal data (simulated) ----------
    const Spark = {
      mixins: [ChartBase],
      props: { pts: Array, band: Array, yfmt: Function, unit: String, invert: Boolean, h0: { type: Number, default: 120 } },
      data() { return { m: { l: 40, r: 10, t: 10, b: 22 } }; },
      computed: {
        h() { return this.h0; },
        ext() {
          const ys = this.pts.map((p) => p.y).concat(this.band ? this.band : []);
          let lo = Math.min(...ys);
          let hi = Math.max(...ys);
          if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
          const pad = (hi - lo) * 0.12;
          return [lo - pad, hi + pad];
        },
        x0() { return this.pts.length ? this.pts[0].x : 0; },
        x1() { return this.pts.length ? this.pts[this.pts.length - 1].x : 1; },
        path() { return this.pts.map((p, i) => (i ? 'L' : 'M') + this.X(p.x).toFixed(1) + ',' + this.Y(p.y).toFixed(1)).join(''); },
        ticks() { const [lo, hi] = this.ext; return [lo + (hi - lo) * 0.15, (lo + hi) / 2, hi - (hi - lo) * 0.15]; },
      },
      methods: {
        X(x) { return this.m.l + ((x - this.x0) / Math.max(1, this.x1 - this.x0)) * (this.w - this.m.l - this.m.r); },
        Y(y) { const [lo, hi] = this.ext; return this.m.t + (1 - (y - lo) / (hi - lo)) * (this.h - this.m.t - this.m.b); },
        fmt(v) { return this.yfmt ? this.yfmt(v) : v.toFixed(0); },
      },
      template: `<div class="spark"><svg v-if="pts.length" :viewBox="'0 0 '+w+' '+h" :height="h" role="img" aria-label="Simulated series">
        <defs><pattern id="simhatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--zone)"/><line x1="0" y1="0" x2="0" y2="6" stroke="var(--line)" stroke-width="3"/></pattern></defs>
        <rect :x="m.l" :y="m.t" :width="w-m.l-m.r" :height="h-m.t-m.b" fill="url(#simhatch)" opacity="0.55"/>
        <rect v-if="band" :x="m.l" :width="w-m.l-m.r" :y="Y(Math.max(band[0],band[1]))" :height="Math.abs(Y(band[0])-Y(band[1]))" fill="var(--accent)" opacity="0.14"/>
        <g v-for="v in ticks" :key="v"><text :x="m.l-6" :y="Y(v)+4" text-anchor="end" font-size="11" fill="var(--ink2)">{{ fmt(v) }}</text></g>
        <path :d="path" fill="none" stroke="var(--accent)" stroke-width="2"/>
        <circle v-for="(p,i) in pts" :key="i" :cx="X(p.x)" :cy="Y(p.y)" r="3.5" :fill="p.flag ? 'var(--red)' : 'var(--accent)'" stroke="var(--bg)" stroke-width="1.5"><title>{{ dIdx(p.x) }}: {{ fmt(p.y) }}{{ unit || '' }}</title></circle>
        <text :x="m.l" :y="h-6" font-size="11" fill="var(--ink2)">{{ pts.length ? dIdx(x0) : '' }}</text><text :x="w-m.r" :y="h-6" text-anchor="end" font-size="11" fill="var(--ink2)">{{ pts.length ? dIdx(x1) : '' }}</text>
      </svg><p v-if="!pts.length" class="mini muted">No readings in the last six weeks.</p></div>`,
      setup() { return { dIdx }; },
    };
    const InternalPanel = {
      props: { d: Object },
      components: { Spark, EvChips, StatusPill },
      computed: {
        sim() { return this.d.sim; },
        ev() { return this.d.simEv; },
        t() { return T.value; },
        can() { return can.value; },
        win() { return (arr) => arr.filter((x) => x.day < this.t && x.day >= this.t - 42); },
        well() { return this.win(this.sim.wellness).map((x) => ({ x: x.day, y: x.sore })); },
        sleep() { return this.win(this.sim.wellness).map((x) => ({ x: x.day, y: x.sleep })); },
        srpe() { return this.win(this.sim.srpe); },
        srpeWeek() { return this.srpe.filter((x) => x.day >= this.t - 7).reduce((s, x) => s + x.load, 0); },
        cmj() { const c = this.win(this.sim.cmj); const b = c.length ? c.reduce((s, x) => s + x.h, 0) / c.length : 0; return { pts: c.map((x) => ({ x: x.day, y: x.h, flag: x.h < b * 0.92 })), band: [b * 0.92, b * 1.08] }; },
        tq() { return this.win(this.sim.torque).map((x) => ({ x: x.day, y: x.tpm })); },
        rom() { const r = this.sim.rom.filter((x) => x.day < this.t); return r[r.length - 1] || null; },
        str() { const r = this.sim.str.filter((x) => x.day < this.t); return r.length ? { last: r[r.length - 1], first: r[0] } : null; },
        biom() { return this.win(this.sim.biom).map((x) => ({ x: x.day, y: x.slot })); },
        ud() { return this.win(this.sim.updown); },
      },
      methods: { f1, f0, dIdxLong, signed },
      template: `<div class="simwrap">
        <div class="simhead"><b>These streams are simulated, not real measurements of this player.</b><span class="small muted">Seeded per pitcher and shaped by his real workload, to show how each stream the club collects would read against its published threshold. It changes pitch limits only if you turn that on (Today page).</span></div>
        <div class="flags" style="margin-top:10px">
          <div v-for="f in ev.flags" :key="f.id" class="flag"><status-pill :level="1" icon/><div><b>{{ f.title }}</b><p>{{ f.detail }}</p><ev-chips :ids="f.ev"/></div></div>
          <div v-if="!ev.flags.length" class="flag"><status-pill :level="0" icon/><div><b>All simulated streams inside his normal range</b></div></div>
        </div>
        <div class="simgrid">
          <div class="panel"><h3>Morning check-in</h3><p class="mini">Soreness 1–10, last six weeks. Self-report tracks load changes better than most objective markers. <ev-chips :ids="['saw2016']"/></p><spark :pts="well" :yfmt="v=>v.toFixed(0)"/><p class="mini">Sleep, 3-day average: {{ f1(sleep.slice(-3).reduce((s,x)=>s+x.y,0)/Math.max(1,Math.min(3,sleep.length))) }} h <ev-chips :ids="['milewski2014']"/></p></div>
          <div class="panel"><h3>Session RPE load</h3><p class="mini">RPE × minutes, every throwing session; a second, internal measure of the same work the throw count tracks. <ev-chips :ids="['foster2001']"/></p>
            <div class="bars"><div v-for="s in srpe.slice(-10)" :key="s.day" class="b" style="grid-template-columns:96px minmax(0,1fr) 44px"><span class="mini">{{ dIdxLong(s.day) }}</span><div class="track"><span :style="{width: Math.min(100,s.load/8)+'%', background: s.game ? 'var(--s-game)' : 'var(--s-bullpen)'}"></span></div><span class="tab mini">{{ s.load }}</span></div></div>
            <p class="mini">Last 7 days: {{ srpeWeek }} AU</p></div>
          <div class="panel"><h3>Countermovement jump</h3><p class="mini">Average of three jumps (cm), Mondays and Thursdays; band = ±8% of his six-week average. <ev-chips :ids="['claudino2017']"/></p><spark :pts="cmj.pts" :band="cmj.band" :yfmt="v=>v.toFixed(0)" unit=" cm"/></div>
          <div class="panel"><h3>Arm sensor: elbow torque per unit velocity</h3><p class="mini">Within-pitcher only: the sensor reads low in absolute terms but is consistent for one thrower. <ev-chips :ids="['camp2017','camp2021','okoroha2018']"/></p><spark :pts="tq" :yfmt="v=>v.toFixed(0)"/></div>
          <div class="panel"><h3>Markerless biomechanics: arm slot</h3><p class="mini">Hawk-Eye skeletal data per outing (degrees). Joint centres sit about 5–6 cm from marker-based capture, so trends within a pitcher only. <ev-chips :ids="['aguinaldo2025','okoroha2018']"/></p><spark :pts="biom" :yfmt="v=>v.toFixed(0)" unit="°"/></div>
          <div class="panel" v-if="can.medical"><h3>Range of motion and strength</h3><p class="mini">Medical-staff view. Weekly goniometry, throwing vs non-throwing shoulder.</p>
            <table v-if="rom" class="stack small"><tbody>
              <tr><td>Total rotation deficit</td><td class="tab">{{ f1(rom.trmDef) }}°</td><td class="mini">flag &gt; 5° <ev-chips :ids="['wilk2011','wilk2014']"/></td></tr>
              <tr><td>External rotation gain</td><td class="tab">{{ f1(rom.erGain) }}°</td><td class="mini">flag &lt; 5° <ev-chips :ids="['wilk2015']"/></td></tr>
              <tr><td>Flexion deficit</td><td class="tab">{{ f1(rom.flexDef) }}°</td><td class="mini">flag ≥ 5° <ev-chips :ids="['wilk2014']"/></td></tr>
              <tr v-if="str"><td>ER strength vs preseason</td><td class="tab">{{ signed((str.last.er/str.first.er-1)*100,0) }}%</td><td class="mini">ER:IR {{ str.last.ratio.toFixed(2) }} <ev-chips :ids="['byram2010']"/></td></tr></tbody></table>
            <p class="mini">Measured {{ rom ? dIdxLong(rom.day) : '—' }}.</p></div>
          <div class="panel" v-else><h3>Range of motion and strength</h3><p class="small muted">Visible to medical roles only.</p></div>
          <div class="panel"><h3>Warm-ups without entering</h3><p class="mini">Hidden pitches the box score never shows: logged by the bullpen coach. <ev-chips :ids="['erickson2023','zaremski2018']"/></p>
            <p class="small" v-if="ud.length">{{ ud.length }} in the last six weeks: {{ ud.slice(-4).map(x => dIdxLong(x.day) + ' (' + x.throws + ')').join(', ') }}</p><p class="small muted" v-else>None in the last six weeks.</p></div>
        </div>
      </div>`,
    };
    const PitcherView = {
      props: { pid: String },
      components: { StatusPill, EvChips, Grade, GameLine, LoadChart, RatioChart, StuffChart, ArsenalTable, LineupPanel, SchedulePanel, NotesPanel, OutingsPanel, InternalPanel },
      computed: {
        d() { return one.value; },
        P() { return store.params; },
        g() { return game.value; },
        week() {
          const by = { game: 0, bullpen: 0, live: 0, lab: 0 };
          let throws = 0;
          let pitches = 0;
          for (let k = 1; k <= 7; k++) { const s = this.d.ser[T.value - k]; if (!s) continue; for (const x of W.SETTINGS) by[x] += s.by[x]; throws += s.throws; pitches += s.pitches; }
          const tot = Object.values(by).reduce((a, b) => a + b, 0) || 1;
          return { throws, pitches, by, parts: W.SETTINGS.filter((x) => by[x] > 0).map((x) => ({ s: x, n: by[x], pct: (by[x] / tot) * 100 })) };
        },
        ratioCaption() { return this.d.ev.inTurn ? 'Turn ratio: this turn so far vs the same days of his last four turns' : `Acute:chronic (${this.P.method === 'ewma' ? 'EWMA' : this.P.method}, ${this.P.acuteN}:${this.P.chronicN} days)`; },
        tiles() {
          const a = this.d.ars;
          if (!a) return [];
          return [
            { k: 'Arsenal+', v: a.arsenalPlus, sub: `${Math.round(a.potentialPlus)} with the plan's mix` },
            { k: this.g ? `vs ${this.g.opp} lineup` : 'vs lineup', v: this.d.lu ? this.d.lu.plus : null, sub: this.g ? 'today, Arsenal+ scale' : 'no game' },
            { k: 'Stuff+', v: a.stuffPlus, sub: 'usage-weighted' },
            { k: 'Location+', v: a.locPlus, sub: 'usage-weighted' },
            { k: 'Results+', v: a.resPlus, sub: 'run value beyond the models, shrunk' },
            { k: 'Mix+', v: a.mixPlus, sub: `${(a.gap * 100).toFixed(2)} runs/100 left vs the plan` },
          ];
        },
        simSummary() {
          const e = this.d.simEv;
          if (!e) return '';
          return e.level ? `${e.flags.length} flag${e.flags.length > 1 ? 's' : ''}: ${e.flags.map((f) => f.title.toLowerCase()).join('; ')}` : 'all streams inside his normal range';
        },
        setLabel() { return { game: 'In-game', bullpen: 'Bullpen', live: 'Live BP', lab: 'Pitching lab' }; },
      },
      methods: { f1, f2, f0, signed, dShort, gradeColor, gradeInk },
      setup() { return { ROLE_TXT }; },
      template: `<div v-if="d">
        <section class="band zone"><div class="wrap">
          <a href="#today" class="small">← Today</a>
          <div class="p-head" style="margin-top:8px">
            <div>
              <h1>{{ d.pr.nm }}</h1>
              <p class="muted" style="margin:6px 0 4px"><template v-if="d.pr.num">#{{ d.pr.num }} · </template>{{ d.pr.t }}HP · {{ ROLE_TXT[d.role] }}<template v-if="d.pr.age"> · age {{ d.pr.age }}</template></p>
              <game-line/>
              <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:12px"><template v-if="!d.il"><status-pill :level="d.ev.level" big/></template><span v-else class="chip med">{{ d.il.status }} since {{ dShort(d.il.since) }}</span></div>
              <p class="rec" v-if="!d.il">{{ d.ev.rec }}</p><p class="rec" v-else>On the injured list. The medical staff own his status; workload below is shown for context only, and no arsenal grades are shown.</p>
              <div v-if="d.budget" class="budget"><div><span class="k">Pitch limit today</span><b class="tab">{{ d.budget.max >= 10 ? d.budget.max + ' pitches' : 'Not today' }}</b><span v-if="d.keep!=null && d.budget.max>=10" class="mini">{{ d.keep===0 ? 'Any outing today rules out tomorrow' : '≤ ' + d.keep + ' keeps him available tomorrow' }}</span></div>
                <ul class="mini"><li v-for="c in d.budget.caps.slice().sort((x,y)=>x.cap-y.cap)" :key="c.kind+c.why" :class="{bind: c.cap===d.budget.max || (d.budget.max===0 && c.cap<10)}">{{ c.cap }}: {{ c.why }} <ev-chips :ids="c.ev"/></li></ul></div>
              <div v-if="d.target" class="budget"><div><span class="k">Next start target</span><b class="tab">{{ d.target.target ? d.target.target + ' pitches' : 'Push the start' }}</b><span class="mini">{{ d.target.why }}</span></div></div>
            </div>
            <div class="flags">
              <div v-for="f in d.ev.flags" :key="f.id+f.title" class="flag"><status-pill :level="f.level" icon/><div><b>{{ f.title }}</b><p>{{ f.detail }}</p><ev-chips :ids="f.ev"/></div></div>
              <div v-if="!d.ev.flags.length" class="flag"><status-pill :level="0" icon/><div><b>No flags</b><p>Usage and pitch-tracking signals are inside his normal range.</p></div></div>
              <div v-if="d.simEv && d.simEv.level" class="flag simflag"><status-pill :level="1" icon/><div><b>Club data (simulated): {{ d.simEv.flags[0].title }}</b><p>Shown to illustrate the plumbing; not a real measurement. Details in the club data section below.</p></div></div>
            </div>
          </div>
          <div class="tiles">
            <div class="tile"><div class="k">Throws, last 7 days</div><div class="v tab">{{ week.throws }}</div><div class="seg"><span v-for="p in week.parts" :key="p.s" :style="{width:p.pct+'%',background:'var(--s-'+p.s+')'}" :title="setLabel[p.s]+': '+Math.round(p.n)"></span></div><div class="k">{{ week.parts.map(p => setLabel[p.s] + ' ' + Math.round(p.pct) + '%').join(' · ') || 'no throws' }}</div></div>
            <div class="tile"><div class="k">Acute load</div><div class="v tab">{{ f1(d.ev.acute) }}</div><div class="k">per day, last {{ P.acuteN }} days</div></div>
            <div class="tile"><div class="k">Chronic load</div><div class="v tab">{{ f1(d.ev.chronic) }}</div><div class="k">per day, last {{ P.chronicN }} days{{ d.ev.lowBase ? ' · low base' : '' }}</div></div>
            <div class="tile"><div class="k">{{ d.ev.inTurn ? 'Turn ratio' : 'Acute:chronic' }}</div><div class="v tab">{{ d.ev.lowBase && !d.ev.inTurn ? '—' : f2(d.ev.ratio) }}</div><div class="k">{{ d.ev.lowBase && !d.ev.inTurn ? 'withheld: base too low' : 'target ' + P.acwrLo + '–' + P.acwrHi }}</div></div>
            <div class="tile"><div class="k">Fastball vs his baseline</div><div class="v tab">{{ d.ev.perf.ok ? signed(d.ev.perf.dVelo)+' mph' : '—' }}</div><div class="k">{{ d.ev.perf.ok ? 'baseline ' + d.ev.perf.base.velo.toFixed(1) + ' mph · ' + week.pitches + ' game pitches this week' : 'not enough outings yet' }}</div></div>
          </div>
          <p class="tiny muted" style="margin:10px 0 0">Status is a workload recommendation from public data. Injury status and return-to-play belong to the medical staff.</p>
        </div></section>
        <section class="band"><div class="wrap">
          <h2>Arm load, last six weeks and the next two</h2>
          <p class="small muted" style="margin:6px 0 0">One unit = one max-effort fastball. Game pitches are real (Statcast), weighted by velocity and pitch type. Warm-ups, sides and spring work are simulated at typical volumes and drawn hatched.</p>
          <load-chart :d="d"/>
          <h3 style="margin-top:22px">{{ ratioCaption }}</h3>
          <ratio-chart :d="d"/>
        </div></section>
        <section class="band zone"><div class="wrap"><div class="cols"><schedule-panel :d="d"/><notes-panel :d="d"/></div></div></section>
        <section class="band"><div class="wrap">
          <h2>Fatigue signals: stuff and delivery vs his baseline</h2>
          <p class="small muted" style="margin:6px 0 0">Primary fastball per MLB outing, last 60 days, all real Statcast. Change from his own baseline matters more than the number; a falling slot and velocity together are the classic fatigue pattern. <ev-chips :ids="['grantham2014']"/></p>
          <stuff-chart :d="d"/>
          <div style="margin-top:18px"><outings-panel :d="d"/></div>
        </div></section>
        <section class="band zone" v-if="d.sim || d.ars"><div class="wrap">
          <details v-if="d.sim" class="more"><summary>Club data streams (simulated) <span class="mini">· {{ simSummary }}</span></summary><internal-panel :d="d"/></details>
          <details v-if="d.ars" class="more"><summary>Arsenal, tonight's matchups and pitch calling <span class="mini">· Arsenal+ {{ f0(d.ars.arsenalPlus) }}<template v-if="d.lu"> · vs {{ g ? g.opp : '' }} lineup {{ f0(d.lu.plus) }}</template></span></summary>
            <div class="tiles" style="margin-top:4px">
              <div v-for="t in tiles" :key="t.k" class="tile"><div class="k">{{ t.k }}</div><div class="v"><span class="grade" :style="{background: gradeColor(t.v), color: gradeInk(t.v), fontSize: '22px'}">{{ f0(t.v) }}</span></div><div class="k">{{ t.sub }}</div></div>
            </div>
            <h3 style="margin-top:18px">{{ g ? (g.h ? 'Tonight vs ' : 'Tonight at ') + g.oppN : 'Lineup' }}</h3>
            <lineup-panel :d="d" style="margin-top:10px"/>
            <h3 style="margin-top:18px">Pitch by pitch</h3>
            <p class="mini" style="margin:2px 0 8px">Snapshot of the week of {{ dShort(d.ars.key) }}, trailing year, recent pitches weighted more.</p>
            <arsenal-table :d="d"/>
          </details>
        </div></section>
      </div>`,
    };



    const ValidBars = {
      computed: {
        rows() {
          const v = DATA.cons.valid;
          return [
            { k: 'Stuff (first half)', r: v.stuff_pred }, { k: 'Stuff with pitch type as input', r: v.stuffG_pred }, { k: 'Stuff + Location', r: v.combo_pred },
            { k: 'Actual run value (first half)', r: v.rv_pred }, { k: 'Location alone', r: v.loc_pred },
          ];
        },
      },
      template: `<div class="bars"><div v-for="r in rows" :key="r.k" class="b" style="grid-template-columns:200px minmax(0,1fr) 48px"><span>{{ r.k }}</span><div class="track"><span :style="{width:(Math.max(0,r.r)/0.35*100)+'%',background:'var(--strip)'}"></span></div><span class="tab">{{ r.r.toFixed(2) }}</span></div></div>`,
    };

    const CurveChart = {
      mixins: [ChartBase],
      data: () => ({ h: 240, m: { l: 44, r: 16, t: 14, b: 34 } }),
      computed: {
        P() { return store.params; },
        path() { let s = ''; for (let x = 0.7; x <= 1.0001; x += 0.01) s += (s ? 'L' : 'M') + this.X(x).toFixed(1) + ',' + this.Y(W.relT(x, 1, this.P)).toFixed(1); return s; },
        pts() { return [{ x: 0.78, y: 0.87, l: '“50%” effort' }, { x: 0.86, y: 0.93, l: '“75%” effort' }, { x: 1, y: 1, l: 'Max effort' }]; },
      },
      methods: { X(x) { return this.m.l + ((x - 0.7) / 0.3) * (this.w - this.m.l - this.m.r); }, Y(y) { return this.m.t + (1 - (y - 0.7) / 0.3) * (this.h - this.m.t - this.m.b); } },
      template: `<div class="chart"><svg :viewBox="'0 0 '+w+' '+h" :height="h" role="img" aria-label="Relative elbow torque by percent of max velocity">
        <g v-for="v in [0.7,0.8,0.9,1.0]" :key="v"><line :x1="m.l" :x2="w-m.r" :y1="Y(v)" :y2="Y(v)" stroke="var(--line)"/><text :x="m.l-6" :y="Y(v)+4" text-anchor="end" font-size="12" fill="var(--ink2)">{{Math.round(v*100)}}%</text><text :x="X(v)" :y="h-16" text-anchor="middle" font-size="12" fill="var(--ink2)">{{Math.round(v*100)}}%</text></g>
        <text :x="(w+m.l)/2" :y="h-2" text-anchor="middle" font-size="12" fill="var(--ink2)">Velocity, % of his max for that pitch</text>
        <line :x1="X(0.7)" :y1="Y(0.7)" :x2="X(1)" :y2="Y(1)" stroke="var(--ink2)" stroke-width="1.5" stroke-dasharray="6 4"/>
        <path :d="path" stroke="var(--red)" stroke-width="2" fill="none"/>
        <g v-for="p in pts" :key="p.l"><circle :cx="X(p.x)" :cy="Y(p.y)" r="5" fill="var(--strip)" stroke="var(--bg)" stroke-width="2"/><text :x="X(p.x)-8" :y="Y(p.y)-9" text-anchor="end" font-size="12" fill="var(--ink)">{{p.l}}</text></g>
      </svg><div class="legend"><span><i class="ln" style="background:var(--red)"></i>Load per throw at k = {{P.k}}</span><span><i style="background:var(--strip);border-radius:50%"></i>Measured, Melugin 2019</span><span>Dashed: torque falling in step with velocity</span></div></div>`,
    };

    const ModelView = {
      components: { CurveChart, EvChips, StatusPill, ValidBars },
      computed: {
        P() { return store.params; },
        C() { return DATA.cons; },
        can() { return can.value; },
        dirty() { return JSON.stringify(store.params) !== JSON.stringify(W.DEFAULTS); },
        preview() { const c = [0, 0, 0, 0]; for (const x of board.value.rows) c[x.ev.level]++; return c; },
        role() { return store.role; },
        mv() { return Object.entries(DATA.move).map(([g, m]) => ({ g, i: m.ivb_rmse, h: m.hb_rmse })); },
        M() { return DATA.studies.match; },
        F() { return DATA.studies.famil; },
        BT() { return DATA.studies.backtest; },
        calibBars() { const M = this.M; return [{ k: 'Pitcher quality', v: M.between }, { k: 'His platoon split', v: M.side }, { k: 'Fit vs this hitter', v: M.inter }, { k: 'Hitter overall', v: M.hitter }]; },
        familBars() { const F = this.F; return [{ k: 'Saw him in last 3 days', v: F.A.seen1 }, { k: 'Same opponent yesterday', v: F.C.sameOpp }, { k: 'Pitched yesterday, 1–15', v: F.B.y1_1_15 }, { k: 'Pitched yesterday, 16–25', v: F.B.y1_16_25 }, { k: 'Two days of rest', v: F.B.rest2 }]; },
      },
      methods: {
        reset() { store.params = clone(W.DEFAULTS); }, becomeSC() { store.role = 'S&C'; }, signed,
        sx(v) { return Math.max(0, Math.min(100, (v / 2) * 100)); },
        fx(v) { return Math.max(0, Math.min(100, ((v * 1000 + 30) / 70) * 100)); },
        monthName(m) { return ['Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct'][+m.slice(5) - 3] || m; },
      },
      template: `<div>
        <section class="band zone"><div class="wrap"><h1>How the grades and the load are built</h1>
          <p style="max-width:76ch;margin:10px 0 0">Three models run this board. The arsenal models grade every pitch from public Statcast, fit on 2025 and tested on 2026. The matchup model ranks relievers against hitters and is recalibrated on games it never saw. The workload model turns each throw into elbow load and a pitch limit, and is replayed against the 2026 season. S&C owns the workload parameters; changes here recompute every pitcher and flag.</p></div></section>
        <section class="band"><div class="wrap"><div class="grid2">
          <div class="panel"><h3>Out-of-sample test: what predicts second-half 2026 run value?</h3>
            <p class="small muted" style="margin:4px 0 10px">Correlation with July–September run value per pitch, for {{ C.valid.n_pairs }} pitcher-pitch types with 150+ pitches in each half. Stuff from April–June beats the pitches' own April–June results.</p>
            <valid-bars/>
            <p class="tiny muted">Split-half reliability: Stuff {{ C.valid.stuff_rel }}, Location {{ C.valid.loc_rel }}, run value {{ C.valid.rv_rel }}. Adding pitch type did not help, so the grader reads shape, not labels.</p>
          </div>
          <div class="panel"><h3>Arsenal model settings (frozen for 2026)</h3>
            <ul class="small" style="padding-inline-start:18px;margin:6px 0">
              <li>Stuff: gradient-boosted trees on velocity, break, spin, axis, release, extension, differences from his fastball, and platoon. No location and no pitch label: only what a coach can change.</li>
              <li>Location: run value left after Stuff, from plate location, count, pitch group and platoon.</li>
              <li>Usage penalty γ = {{ C.gamma }} runs per pitch per unit of usage (a prior, see Methods). The plan re-mixes only inside a trust region around his usual mix: κ = {{ C.kappa }} overall, {{ C.kappaCount }} by count, chosen so the median share moves about 5 points.</li>
              <li>Hitter adjustments shrink toward zero with k = {{ C.k_hit }} pitches overall and {{ C.k_grp }} by pitch group.</li>
              <li>Times through the order (starters, per pitch): second time +{{ (C.tto['2']*100).toFixed(2) }}, third +{{ (C.tto['3']*100).toFixed(2) }} runs/100.</li>
              <li>Matchup ranks rescale each part by its out-of-sample slope (below) and carry each arm's grade uncertainty.</li></ul>
          </div></div></div></section>
        <section class="band"><div class="wrap">
          <h2>Does it hold up on games it never saw?</h2>
          <div class="grid3" style="margin-top:12px">
            <div class="panel"><h3>Matchup ranks, 2026 second half</h3>
              <p class="small muted" style="margin:4px 0 8px">Slope of actual run value on each part of the ranking ({{ M.n.toLocaleString() }} pitches; 1 = exactly as claimed).</p>
              <div v-for="b in calibBars" :key="b.k" class="cbar"><span class="small">{{ b.k }}</span><div class="ctrack" role="img" :aria-label="b.k + ' slope ' + b.v[0].toFixed(2) + ', interval ' + b.v[1].toFixed(2) + ' to ' + b.v[2].toFixed(2)"><i class="z" :style="{left: sx(0)+'%'}"></i><i class="one" :style="{left: sx(1)+'%'}"></i><span class="ci" :style="{left: sx(b.v[1])+'%', width: (sx(b.v[2])-sx(b.v[1]))+'%'}"></span><span class="pt" :style="{left: sx(b.v[0])+'%'}"></span></div><span class="tab small">{{ b.v[0].toFixed(2) }}</span></div>
              <p class="tiny muted">Axis 0 to 2; solid line 0, dashed line 1. Bars are 95% intervals. <ev-chips :ids="['own_match']"/></p>
            </div>
            <div class="panel"><h3>Pitch limits vs the 2026 Nats</h3>
              <p class="small muted" style="margin:4px 0 8px">Every relief outing against the limit the board would have shown that morning.</p>
              <div class="tiles tight"><div class="tile"><div class="k">Within the limit</div><div class="v tab">{{ Math.round(BT.within/BT.nOutings*100) }}%</div><div class="k">{{ BT.within }} of {{ BT.nOutings }}</div></div><div class="tile"><div class="k">Over it</div><div class="v tab">{{ Math.round(BT.over/BT.nOutings*100) }}%</div><div class="k">median {{ BT.medOver }} pitches over</div></div><div class="tile"><div class="k">On a rest day</div><div class="v tab">{{ BT.onRest }}</div><div class="k">outings</div></div></div>
              <div class="mbars" role="img" aria-label="Share of relief outings over the limit by month"><div v-for="m in BT.monthly" :key="m.m" class="mb"><span class="tab tiny">{{ Math.round(m.over/m.n*100) }}%</span><i :style="{height: (m.over/m.n*100*0.9)+'px'}" :title="m.over + ' of ' + m.n + ' outings over the limit'"></i><span class="tiny muted">{{ monthName(m.m) }}</span></div></div>
              <p class="tiny muted">Over by month. Next-outing fastball after an overage vs after staying within: {{ signed(BT.velo.diff[0],2) }} mph (95% CI {{ signed(BT.velo.diff[1],2) }} to {{ signed(BT.velo.diff[2],2) }}). <ev-chips :ids="['own_backtest']"/></p>
            </div>
            <div class="panel"><h3>Familiarity vs fatigue, relievers</h3>
              <p class="small muted" style="margin:4px 0 8px">wOBA points allowed, regular season 2025–26, {{ F.nPA.toLocaleString() }} relief PAs.</p>
              <div v-for="b in familBars" :key="b.k" class="cbar"><span class="small">{{ b.k }}</span><div class="ctrack" role="img" :aria-label="b.k + ' ' + signed(b.v[0]*1000,0) + ' points, interval ' + signed(b.v[1]*1000,0) + ' to ' + signed(b.v[2]*1000,0)"><i class="z" :style="{left: fx(0)+'%'}"></i><span class="ci" :style="{left: fx(b.v[1])+'%', width: (fx(b.v[2])-fx(b.v[1]))+'%'}"></span><span class="pt" :style="{left: fx(b.v[0])+'%'}"></span></div><span class="tab small">{{ signed(b.v[0]*1000,0) }}</span></div>
              <p class="tiny muted">Axis −30 to +40 points; line at 0. Hitters seeing a reliever again within three days do no better; pitching yesterday costs him. <ev-chips :ids="['own_famil','gordon2023']"/></p>
            </div>
          </div>
          <details class="more"><summary>The replay, reliever by reliever</summary>
            <div class="scroll"><table class="stack"><thead><tr><th>Reliever</th><th>Relief outings</th><th>Over the limit</th><th>On a rest day</th><th>Largest overage</th></tr></thead><tbody>
              <tr v-for="r in BT.byPitcher" :key="r.pid"><td data-l="Reliever"><a :href="'#p-'+r.pid">{{ r.nm }}</a></td><td data-l="Outings" class="tab">{{ r.n }}</td><td data-l="Over" class="tab">{{ r.over }} ({{ Math.round(r.over/r.n*100) }}%)</td><td data-l="Rest day" class="tab">{{ r.rest }}</td><td data-l="Largest" class="tab">{{ r.maxOver ? r.maxOver + ' pitches' : '—' }}</td></tr></tbody></table></div>
            <p class="tiny muted">Limits use only data from before each morning, normal caution and no planned sessions. Usage is public game data; nothing here says anything about any player's health.</p>
          </details>
        </div></section>
        <section class="band zone"><div class="wrap">
          <div v-if="!can.model" class="draft"><span>You are viewing as {{ role }}. The workload model belongs to S&C.</span><button class="btn" @click="becomeSC">View as S&C to edit</button></div>
          <div v-if="dirty" class="draft"><b>Draft workload model.</b><span>With these settings today's staff reads:</span><status-pill v-for="(c,l) in preview" :key="l" :level="l" :count="c" v-show="c"/><button class="btn" @click="reset">Restore defaults</button></div>
          <div class="grid2">
            <div class="panel"><h3>Intensity → load per throw</h3>
              <p class="small muted" style="margin:4px 0">Within a pitcher, velocity tracks elbow torque closely, and torque falls more slowly than velocity when he backs off. <ev-chips :ids="['slowik2019','melugin2019']"/></p>
              <curve-chart/>
              <div class="field"><label for="k">Torque–velocity slope k = {{ P.k }}</label><div class="row"><input id="k" type="range" min="0.3" max="1.2" step="0.05" v-model.number="P.k" :disabled="!can.model"><input type="number" min="0.3" max="1.2" step="0.05" v-model.number="P.k" :disabled="!can.model" aria-label="k value"></div></div>
            </div>
            <div class="panel"><h3>Acute and chronic load</h3>
              <div class="field"><label>Method</label>
                <label class="small"><input type="radio" value="ewma" v-model="P.method" :disabled="!can.model" style="min-height:auto"> Exponentially weighted (default) <ev-chips :ids="['williams2017','murray2017']"/></label>
                <label class="small"><input type="radio" value="rolling" v-model="P.method" :disabled="!can.model" style="min-height:auto"> Rolling, coupled <ev-chips :ids="['gabbett2016','reinold2024']"/></label>
                <label class="small"><input type="radio" value="uncoupled" v-model="P.method" :disabled="!can.model" style="min-height:auto"> Rolling, uncoupled <ev-chips :ids="['windt2019','lolli2019']"/></label></div>
              <div class="form-row">
                <div class="field" style="margin:0"><label for="lo">Low</label><input id="lo" type="number" step="0.05" v-model.number="P.acwrLo" :disabled="!can.model"></div>
                <div class="field" style="margin:0"><label for="hi">High</label><input id="hi" type="number" step="0.05" v-model.number="P.acwrHi" :disabled="!can.model"></div>
                <div class="field" style="margin:0"><label for="sp">Spike</label><input id="sp" type="number" step="0.05" v-model.number="P.acwrSpike" :disabled="!can.model"></div>
                <div class="field" style="margin:0"><label for="fl">Base floor</label><input id="fl" type="number" step="0.05" v-model.number="P.chronicFloor" :disabled="!can.model"></div>
                <div class="field" style="margin:0"><label for="vd">Velo drop (mph)</label><input id="vd" type="number" step="0.1" v-model.number="P.veloDrop" :disabled="!can.model"></div>
                <div class="field" style="margin:0"><label for="rp">RP pitch cap</label><input id="rp" type="number" step="1" v-model.number="P.rpHighPitches" :disabled="!can.model"></div></div>
              <p class="tiny muted">Ratio thresholds come from cricket, team sports and one baseball throwing program; none is validated as an injury cut-off in pitchers. <ev-chips :ids="['impellizzeri2020','impellizzeri2021']"/></p>
            </div></div>
        </div></section>
      </div>`,
    };

    const MethodsView = {
      components: { EvChips, ValidBars },
      computed: {
        P() { return store.params; },
        C() { return DATA.cons; },
        refs() { return Object.entries(EV.REFS).map(([id, r]) => ({ id, ...r })).sort((a, b) => a.cite.localeCompare(b.cite)); },
        S() { return DATA.studies; },
        M() { return DATA.studies.match; },
        F() { return DATA.studies.famil; },
        BT() { return DATA.studies.backtest; },
        pa9() { return PWRank.pa9(DATA); },
        rules() { return EV.RULES.filter((r) => !['updown', 'overrx', 'missed'].includes(r.id)); },
        hl() { return store.refHl; },
      },
      mounted() { if (store.refHl) setTimeout(() => { const el = document.getElementById('ref-' + store.refHl); if (el) el.scrollIntoView({ block: 'center' }); }, 60); },
      beforeUnmount() { store.refHl = null; },
      methods: {
        signed,
        go(id) { const el = document.getElementById(id); if (el) el.scrollIntoView(); },
        ci(x, m = 1) { const d = m === 1 ? 2 : m === 1000 ? 0 : 3; const f = (v) => (v * m).toFixed(d).replace('-', '−'); return `${signed(x[0] * m, d)} (${f(x[1])} to ${f(x[2])})`; },
      },
      template: `<div>
        <section class="band zone"><div class="wrap doc"><h1>Methods and evidence</h1>
          <p style="margin-top:10px">Everything here is built from public data: Statcast pitch tracking from Baseball Savant and the MLB Stats API (schedule, lineups, active and 40-man rosters, injured-list status). The arsenal models were fit on 2025 and applied to 2026 without refitting. Workload flags change for staff to review; they don't predict injuries, and the medical staff own injury status.</p>
          <div class="links scroll"><a href="#methods" @click.prevent="go('m-data')">Data</a><a href="#methods" @click.prevent="go('m-stuff')">Grades</a><a href="#methods" @click.prevent="go('m-mix')">Mix and Arsenal+</a><a href="#methods" @click.prevent="go('m-binder')">Pitch calling</a><a href="#methods" @click.prevent="go('m-results')">Results</a><a href="#methods" @click.prevent="go('m-bullpen')">Bullpen ranks</a><a href="#methods" @click.prevent="go('m-studies')">Measured effects</a><a href="#methods" @click.prevent="go('m-backtest')">Season backtest</a><a href="#methods" @click.prevent="go('m-internal')">Internal data</a><a href="#methods" @click.prevent="go('m-load')">Workload</a><a href="#methods" @click.prevent="go('m-flags')">Flags</a><a href="#methods" @click.prevent="go('m-cons')">Considerations</a><a href="#methods" @click.prevent="go('m-refs')">References</a></div></div></section>
        <section class="band"><div class="wrap doc">
          <h2 id="m-data">What is real and what is simulated</h2>
          <ul><li><b>Real:</b> every game pitch (1.41 million across 2025–26) and 2025 win expectancy for the leverage table, the 162-game schedule and results, each game's starting lineups, the Nats active roster and injured list on every date, and every pitcher's appearances with any team.</li>
            <li><b>Simulated, and drawn hatched or labelled simulated:</b> warm-ups before each appearance, sides between starts and on long rest, spring training, and every internal stream (wellness, session RPE, force plate, range of motion, strength, arm sensor, markerless biomechanics, warm-ups without entering). Off by default in any recommendation.</li>
            <li><b>Not shown:</b> no medical notes, diagnoses or rehab plans are invented. Injured pitchers show only their public IL status.</li></ul>
          <p>The board for a date uses only data from before that morning: the arsenal snapshot from the Monday of that week, hitter adjustments through the day before, and workload through the day before. Results are shown afterward for review.</p>
          <h2 id="m-stuff">Grades: Stuff+, Location+ and Matchup+</h2>
          <p><b>Target.</b> Run value per pitch from the batter's side, with batted balls replaced by the average run value of their expected-wOBA bin in that count, then centered by count. That keeps the grade about the pitch, not batted-ball luck.</p>
          <p><b>Stuff</b> uses only pitch physics a coach can change: velocity, induced vertical and horizontal break, spin rate and axis, release height and side, extension, the same three differences from his primary fastball, and platoon. Leaving pitch type out lost nothing (second-half correlation {{ C.valid.stuffG_pred }} with it, {{ C.valid.stuff_pred }} without), so the grader reads shape, not labels. Grades are centered at 100 with 10 points per standard deviation of 2025 pitcher-pitch types; each pitch's dot is the average of its grade vs right- and left-handed hitters.</p>
          <p><b>Location</b> models the run value left over after Stuff, from plate location, count, pitch group and platoon. It is reliable (split-half {{ C.valid.loc_rel }}) but weakly predictive of future run value ({{ C.valid.loc_pred }}), which matches public research on command metrics, so read it as a description of how he's been locating.</p>
          <valid-bars/>
          <p><b>Matchups.</b> Each opposing hitter gets an adjustment: his run value against what the models expected over the trailing year, overall and by pitch group against that pitcher's hand, shrunk toward zero by the amount of evidence (k = {{ C.k_hit }} pitches overall, {{ C.k_grp }} by group, estimated from 2025 spread). Matchup+ is the pitcher's Binder-plan value against that hitter on the Arsenal+ scale.</p>
          <h2 id="m-mix">Mix+ and Arsenal+</h2>
          <p class="eq">Arsenal value = Σ usage × (Stuff + Location + shrunk results), by batter side, weighted by how often he faces each side<br>Plan mix = argmin Σ p × (value − γ·usual + γ·p) + κ Σ (p − usual)² over shares p  (water-filling)<br>Mix gap = value at his mix − value at the plan mix</p>
          <p>Arsenal+ combines Stuff, Location and shrunk results, weighted by how he actually mixes. Mix+ grades how much a local re-mix would gain (less gain = better already), scaled against 2025 pitchers, and "with the plan's mix" is Arsenal+ after that re-mix. Without the trust region the optimum runs to corners (throw the best pitch 70% of the time), which nobody would trust. Lineup Arsenal+ averages Matchup+ over today's nine, weighted for starters by expected plate appearances per slot and the measured times-through-order penalty.</p>
          <p><b>The usage penalty γ is a prior, not an estimate.</b> A predictability cost means a pitch should lose value the more it's thrown. In the data the opposite shows up: across pitcher-pitch types the slope is {{ C.gamma_raw[0] }} runs per unit of usage (95% CI {{ C.gamma_raw[1] }} to {{ C.gamma_raw[2] }}), and season-over-season changes give {{ C.gamma_fd[0] }} ({{ C.gamma_fd[1] }} to {{ C.gamma_fd[2] }}). Pitchers throw more of what works in ways the models can't see, so public data can't identify the penalty. γ = {{ C.gamma }} is set by judgment, and the trust region κ keeps recommendations near the usual mix. That same result is the strongest argument for treating every departure as a suggestion.</p>
          <h2 id="m-binder">Pitch calling: the Binder method</h2>
          <p>For each count group and hitter, the plan re-solves the mix with count-specific location values and the hitter's adjustments, inside a trust region around the pitcher's usual mix in that count (κ = {{ C.kappaCount }}, selected so the median cell moves about 5 points). Each cell prints a ±5-point range with the usual share beneath. Cells that move 10 points or more are lean cells: the strongest departures, which a person accepts or overrides. The zone grids show where each pitch did best as thrown against that side, shrunk to league, as a reference rather than a model call. The paper binder evaluates realized gains in runs per 100 plate appearances with intervals; this page shows the model's expected gain per 100 pitches.</p>
          <h2 id="m-bullpen">Bullpen ranks: every arm against every spot in the order</h2>
          <p>Innings are the wrong unit for bullpen planning: nobody knows before the game which hitters will bat in the 8th, and the hitters due are what decide who should pitch. The ranks page answers one question for the manager and leaves the call to him: against each spot in tonight's order, how does every available reliever compare, by how much, and how sure is that?</p>
          <p><b>1. Runs saved per plate appearance.</b> For reliever r and hitter h, the value is the average MLB arsenal's run value per pitch against h minus r's value under his Binder plan against h, times the expected pitches in that plate appearance (league 3.888, plus shrunk pitcher and hitter adjustments, k = {{ Math.round(S.ppa.kPit) }} and {{ Math.round(S.ppa.kBat) }} PA). The arsenal is projected, not raw: each pitch's Stuff + Location is pulled toward average by n ÷ (n + {{ C.kProc }}) pitches, the pitcher-level split-half reliability constant from 2025 (124.7 in 2026), on top of the results shrinkage. If he pitched yesterday the measured back-to-back Stuff penalty is added. Matchup models built from each side's tendencies, rather than the head-to-head record, are the standard because direct samples are tiny. <ev-chips :ids="['healey2015','doo2018','efron1975','own_dose']"/></p>
          <p><b>2. Recalibrated on games it never saw.</b> The value splits into four parts, each tested on 2026 second-half pitches (study G below) and multiplied by its slope:</p>
          <p class="eq">runs saved = ppa × [ λ_B (μ − w̄_r) − λ_D (w_r,side − w̄_r) − λ_I · fit(r, h) − γ (same-handed − ½) ]<br>λ_B = {{ M.between[0].toFixed(2) }} · λ_D = {{ M.side[0].toFixed(2) }} · λ_I = {{ Math.min(1,M.inter[0]).toFixed(2) }} (capped at 1) · γ = {{ (M.same[0]*100).toFixed(2) }} runs per 100 pitches</p>
          <p>w̄_r is his average against a neutral right- and left-handed hitter (his quality), w_r,side − w̄_r his own platoon split, and fit(r, h) what this hitter's pitch-group weaknesses do to r's plan. The two first parts are real but about 20% too spread out; the fit term is real but small; and same-handed matchups favour the pitcher a little more than the model says, so that is added back. <ev-chips :ids="['own_match']"/></p>
          <p><b>3. Three units, one scale.</b> <i>A full inning from this spot</i> weights each hitter by his chance of coming up in a fresh inning, from a 24-state base-out chain fit to {{ S.chain.nPA.toLocaleString() }} 2025 plate appearances; within-outing fatigue is added pitch by pitch, and after the three-batter minimum he is not sent out for a hitter he can't finish within tonight's limit (those cells say <b>limit</b>). <i>The next three hitters</i> is the MLB minimum for a new pitcher. <i>One hitter</i> isolates the platoon matchup. Every unit is shown as runs per 9 innings better or worse than an average arsenal against those hitters ({{ pa9.toFixed(1) }} plate appearances per 9), so the numbers read like ERA differences. <ev-chips :ids="['own_chain','bukiet1997','mlb2020','own_traj']"/></p>
          <p><b>4. How sure the order is.</b> Each arm's true per-pitch value has posterior SD √(τ_p² k_p/(n + k_p) + τ_r² k_r/(n + k_r)), with τ_p² = {{ (S.proc.tau2*1e6).toFixed(1) }}×10⁻⁶ (2025 split halves, {{ S.proc.nSplit }} pitchers), k_p = {{ C.kProc }}, τ_r² = {{ (S.results.tau2*1e6).toFixed(1) }}×10⁻⁶ and k_r = {{ Math.round(S.results.k) }}. For a typical reliever that is 0.45–0.75 runs per 9. P(best) at a spot draws every arm's offset jointly 3,000 times (the same draw at every spot, since it is the same pitcher); ≈ marks a first place whose chance of truly beating the second arm is under 60%. Ranks of close performers are unstable, and saying so is the point. <ev-chips :ids="['goldstein1996','hall2009']"/></p>
          <p><b>5. Workload is part of the rank.</b> Only arms with a pitch limit of 10 or more tonight are ranked (fewer cannot cover three hitters); the limit, the pitches that keep him available tomorrow, and the arms that are down with the reason are on the same table. The edge is shown in wins for this inning at average leverage and at leverage 2 and 3 (runs ÷ 10 per win, × leverage), next to a leverage table, so the manager can see when the best arm's edge is worth his availability tomorrow. <ev-chips :ids="['tango2007']"/></p>
          <p><b>What it leaves out.</b> No familiarity penalty for a hitter who saw the reliever recently: in the regular season there isn't one to measure (study H). The opposing bench and pinch hitters are not modeled, nor the base-out state on entry beyond a fresh inning. Better matchup models are worth about a win a season in published simulations, which is the order of magnitude to expect here, not more. <ev-chips :ids="['own_famil','mott2025']"/></p>
          <h2 id="m-load">Workload</h2>
          <p class="eq">load per throw = pitch-type factor × (1 − k × (1 − velocity ÷ his 95th-percentile velocity for that pitch))</p>
          <p>Within a pitcher, velocity tracks elbow torque closely (R² 0.96), and torque falls more slowly than velocity when he backs off, which gives k = 0.55. <ev-chips :ids="['slowik2019','melugin2019']"/> Pitch-type factors are within-pitcher torque relative to the fastball. <ev-chips :ids="['hodakowski2025','fleisig2006']"/> Relievers use a 7:28-day EWMA acute:chronic ratio; starters use a turn ratio, because a start alone lifts a 7-day average to about 1.4 every turn. The ratio is withheld when chronic load is under half of a typical pitcher in his role, which happens for anyone whose 2026 MLB work starts late (call-ups and acquisitions have no public minor-league load). <ev-chips :ids="['williams2017','impellizzeri2020']"/></p>
          <h2 id="m-studies">Measured effects that feed the limits and the ranks</h2>
          <p>Every study here uses 2025–26 regular-season public Statcast, fixed effects that compare a pitcher only with himself (and, where noted, a hitter only with himself), and 95% intervals clustered by pitcher.</p>
          <div class="scroll"><table class="stack"><thead><tr><th>Effect</th><th>Fastball velocity (mph)</th><th>Stuff (runs per 100 pitches, + is worse)</th></tr></thead><tbody>
            <tr><td>Day after ≤15 pitches</td><td class="tab">{{ ci(S.dose.velo.b_le15) }}</td><td class="tab">{{ ci(S.dose.stuff.b_le15, 100) }}</td></tr>
            <tr><td>Day after 16–25 pitches</td><td class="tab">{{ ci(S.dose.velo.b_16_25) }}</td><td class="tab">{{ ci(S.dose.stuff.b_16_25, 100) }}</td></tr>
            <tr><td>Day after 26+ pitches</td><td class="tab">{{ ci(S.dose.velo.b_26p) }}</td><td class="tab">{{ ci(S.dose.stuff.b_26p, 100) }}</td></tr>
            <tr><td>Third straight day</td><td class="tab">{{ ci(S.dose.velo.third) }}</td><td class="tab">{{ ci(S.dose.stuff.third, 100) }}</td></tr>
            <tr><td>Per 10 pitches in the prior week (beyond yesterday)</td><td class="tab">{{ ci(S.rest.velo.p7_10) }}</td><td class="tab">{{ ci(S.rest.stuff.p7_10, 100) }}</td></tr></tbody></table></div>
          <p class="small">Relievers, first 15 pitches of the outing, against 3–5 days of rest; {{ S.dose.n.n.toLocaleString() }} outings by {{ S.dose.n.clusters }} pitchers. The dose-response is clean: more pitches yesterday, less velocity today. The third-day estimate is positive because managers only use a reliever three days running when he looks fresh: selection, not recovery, which is why the three-day rule stays a hard rule. <ev-chips :ids="['own_dose','burris2018','bradbury2012']"/></p>
          <div class="scroll"><table class="stack"><thead><tr><th>Pitch of the outing (relievers)</th><th v-for="l in S.traj.RP.labels.slice(1)" :key="l">{{ l }}</th></tr></thead><tbody>
            <tr><td>Velocity vs pitches 1–10 (mph)</td><td v-for="l in S.traj.RP.labels.slice(1)" :key="l" class="tab">{{ signed(S.traj.RP.velo[l][0],2) }}</td></tr>
            <tr><td>Stuff vs pitches 1–10 (runs/100)</td><td v-for="l in S.traj.RP.labels.slice(1)" :key="l" class="tab">{{ signed(S.traj.RP.stuff[l][0]*100,3) }}</td></tr></tbody></table></div>
          <p class="small">Within an outing and pitch type, relievers gain velocity through about 20 pitches, return to baseline by 31–40 and fall off after 40; starters lose {{ Math.abs(S.traj.SP.velo['76-90'][0]).toFixed(2) }} mph by pitches 76–90. Outings that continue are the ones going well, so the true decline is if anything steeper. <ev-chips :ids="['own_traj','escamilla2007','brill2023']"/></p>
          <h3 id="m-match">Study G: does the matchup model predict pitches it never saw?</h3>
          <p class="small">Every part was rebuilt from pitches before {{ M.split }} with the app's shrinkage constants, then scored on {{ M.n.toLocaleString() }} pitches after it by {{ M.nPitchers }} pitchers (100+ training pitches against that side) and {{ M.nBatters }} hitters. Outcome: the models' own target, count-adjusted run value per pitch with batted balls valued by their exit-velocity and launch-angle bin. Model 1 has no fixed effects; model 2 adds pitcher and hitter fixed effects, so only a pitcher's own split and pitcher × hitter fit can move it. Slope 1 = predicts exactly what it claims.</p>
          <div class="scroll"><table class="stack"><thead><tr><th>Part</th><th>Slope (95% CI)</th><th>Model</th></tr></thead><tbody>
            <tr><td data-l="Part">Arsenal value by side, all of it</td><td data-l="Slope" class="tab">{{ ci(M.total) }}</td><td data-l="Model">1</td></tr>
            <tr><td data-l="Part">Pitcher quality (between pitchers)</td><td data-l="Slope" class="tab">{{ ci(M.between) }}</td><td data-l="Model">1</td></tr>
            <tr><td data-l="Part">His platoon split</td><td data-l="Slope" class="tab">{{ ci(M.side) }}</td><td data-l="Model">2</td></tr>
            <tr><td data-l="Part">Fit vs this hitter's pitch-group weaknesses</td><td data-l="Slope" class="tab">{{ ci(M.inter) }}</td><td data-l="Model">2 (no fixed effects: {{ M.interNoFE[0].toFixed(2) }})</td></tr>
            <tr><td data-l="Part">Same-handed, beyond the model (runs/100 pitches)</td><td data-l="Slope" class="tab">{{ ci(M.same, 100) }}</td><td data-l="Model">2</td></tr>
            <tr><td data-l="Part">Hitter's overall adjustment (moves every arm equally)</td><td data-l="Slope" class="tab">{{ ci(M.hitter) }}</td><td data-l="Model">1</td></tr></tbody></table></div>
          <p class="small">Unadjusted run value instead of the stabilized target gives the same answer (split {{ M.rawRv.side[0].toFixed(2) }}, fit {{ M.rawRv.inter[0].toFixed(2) }}). The test weights pitches equally and uses each pitcher's usual mix rather than the recency-weighted Binder plan, so it checks the structure of the ranking, not every detail. <ev-chips :ids="['own_match']"/></p>
          <h3 id="m-famil">Study H: familiarity or fatigue?</h3>
          <p class="small">Postseason relievers get worse with each look at the same lineup, but the published estimate cannot separate that from pitching on little rest, and its author asked for a regular-season comparison of short-rest relievers against the same and different opponents. This is that comparison: {{ F.nPA.toLocaleString() }} relief plate appearances, outcome wOBA. Spec A compares hitters <i>inside the same relief appearance</i> (appearance and hitter-season fixed effects), so every kind of pitcher fatigue cancels; spec B uses pitcher-season fixed effects with explicit rest controls; spec C keeps only relievers who pitched yesterday and compares a same-opponent day with a different-opponent day. <ev-chips :ids="['gordon2023','smith2005','brill2023']"/></p>
          <div class="scroll"><table class="stack"><thead><tr><th>Effect (wOBA points, + is worse for the pitcher)</th><th>Estimate (95% CI)</th></tr></thead><tbody>
            <tr><td data-l="Effect">Hitter faced him in the previous 3 days (A, within appearance; {{ F.nSeen.toLocaleString() }} PAs)</td><td data-l="Estimate" class="tab">{{ ci(F.A.seen1, 1000) }}</td></tr>
            <tr><td data-l="Effect">Same, spec B</td><td data-l="Estimate" class="tab">{{ ci(F.B.seen1, 1000) }}</td></tr>
            <tr><td data-l="Effect">Pitched yesterday vs the same opponent, not a different one (C; {{ F.C_n.toLocaleString() }} PAs)</td><td data-l="Estimate" class="tab">{{ ci(F.C.sameOpp, 1000) }}</td></tr>
            <tr><td data-l="Effect">Pitched yesterday, 1–15 pitches (B)</td><td data-l="Estimate" class="tab">{{ ci(F.B.y1_1_15, 1000) }}</td></tr>
            <tr><td data-l="Effect">Pitched yesterday, 16–25 pitches (B)</td><td data-l="Estimate" class="tab">{{ ci(F.B.y1_16_25, 1000) }}</td></tr>
            <tr><td data-l="Effect">Two days of rest, vs four or more (B)</td><td data-l="Estimate" class="tab">{{ ci(F.B.rest2, 1000) }}</td></tr>
            <tr><td data-l="Effect">Same-handed matchup (B)</td><td data-l="Estimate" class="tab">{{ ci(F.B.same, 1000) }}</td></tr></tbody></table></div>
          <p class="small">In the regular season there is no measurable penalty for a hitter seeing a reliever again within three days; the interval rules out anything above about 17 points, roughly half the starter's times-through-the-order penalty. Rest does matter. So the ranks charge for pitching yesterday and not for familiarity. The postseason, with up to seven games against one lineup, is outside this data. Limits: the order of hitters inside an appearance depends on when he is pulled, so spec B is the cross-check; a three-day window; no pitch-level familiarity. <ev-chips :ids="['own_famil']"/></p>
          <h3 id="m-backtest">Study I: the board's pitch limits against the 2026 Nats</h3>
          <p class="small">Every 2026 Nats relief outing was replayed against the limit the board would have shown that morning, using only data from before that day: {{ BT.nOutings }} outings over {{ BT.nDays }} game days. {{ BT.within }} ({{ Math.round(BT.within/BT.nOutings*100) }}%) stayed within the limit, {{ BT.over }} ({{ Math.round(BT.over/BT.nOutings*100) }}%) went over it (median by {{ BT.medOver }} pitches), and {{ BT.onRest }} came on a day the board said rest. The binding cap in those overages was the load ratio {{ BT.bind.ratio || 0 }} times, status {{ BT.bind.status || 0 }}, his own 90th-percentile outing {{ BT.bind.role || 0 }}, the back-to-back rules {{ BT.bind.schedule || 0 }}. The next outing's fastball (within a week, vs his previous ten) was {{ signed(BT.velo.over[0],2) }} mph after an overage and {{ signed(BT.velo.within[0],2) }} after an outing within the limit: a difference of {{ ci(BT.velo.diff) }}, bootstrap clustered by pitcher. <ev-chips :ids="['own_backtest']"/></p>
          <p class="small">Read plainly: the limits are tighter than how this staff was used, mostly through the ratio cap, and exceeding them did not cost next-outing velocity. That does not show the limits are too strict; velocity is a short-term marker, and injury risk needs several seasons and clubs to test. It does mean the thresholds are a conversation to have with the Director of Pitching and S&C before rollout, which is why they own them in the Models page. <ev-chips :ids="['impellizzeri2020','dillon2026']"/></p>
          <h2 id="m-results">Results in Arsenal+</h2>
          <p>Stuff and Location describe the pitch; the hitters' results add what the models can't see (deception, tunneling, sequencing). Results enter each pitch type and batter side as the observed run value left over after Stuff + Location, shrunk toward zero:</p>
          <p class="eq">results = Σ w·(run value − Stuff − Location) ÷ (Σ w + k),   k = σ² ÷ τ² = {{ Math.round(S.results.k) }} pitches</p>
          <p>σ² is the per-pitch variance of the leftover and τ² its true-talent variance, the covariance between random halves of each pitcher's 2025 pitches ({{ S.results.tau2.toExponential(2).replace('e-', ' × 10^−') }}). Weights are the snapshot's recency weights, so the shrinkage is stronger than the raw count suggests. <ev-chips :ids="['efron1975','brown2008']"/></p>
          <div class="scroll"><table class="stack"><thead><tr><th>Predicting July–September run value from April–June</th><th>Model only</th><th>Model + shrunk results</th><th>Results only</th><th>Gain (95% CI)</th></tr></thead><tbody>
            <tr><td>By pitcher × pitch type ({{ S.results.eval.type.n.toLocaleString() }})</td><td class="tab">{{ S.results.eval.type.model.toFixed(3) }}</td><td class="tab"><b>{{ S.results.eval.type.blend.toFixed(3) }}</b></td><td class="tab">{{ S.results.eval.type.raw.toFixed(3) }}</td><td class="tab">{{ ci(S.results.eval.type.gain) }}</td></tr>
            <tr><td>By pitcher ({{ S.results.eval.pitcher.n }})</td><td class="tab">{{ S.results.eval.pitcher.model.toFixed(3) }}</td><td class="tab"><b>{{ S.results.eval.pitcher.blend.toFixed(3) }}</b></td><td class="tab">{{ S.results.eval.pitcher.raw.toFixed(3) }}</td><td class="tab">{{ ci(S.results.eval.pitcher.gain) }}</td></tr></tbody></table></div>
          <p class="small">Weighted correlations; k was set on 2025, so this test never sees the second half. A two-level version (pitcher effect plus pitch-type deviation) was not better, so the simple form stays. Arsenal+ is rescaled on 2025 pitcher-sides with results included ({{ C.arsenalR[0] }}, SD {{ C.arsenalR[1] }} runs per pitch); Results+ uses the same scale recipe. <ev-chips :ids="['own_results']"/></p>
          <h2 id="m-flags">Flags, thresholds and their evidence</h2>
          <div class="scroll"><table class="stack"><thead><tr><th>Flag</th><th>Fires when</th><th>Status</th><th>Evidence</th></tr></thead><tbody>
            <tr v-for="r in rules" :key="r.id"><td><b>{{ r.name }}</b></td><td>{{ r.rule(P) }}</td><td>{{ r.level }}</td><td><ev-chips :ids="r.ev"/></td></tr></tbody></table></div>
          <h2 id="m-internal">Internal data: what is simulated and how it would be used</h2>
          <p>The club collects data the public never sees. This build simulates each stream, seeded per pitcher and shaped by his real workload, and labels every simulated stream as simulated in its heading. None of it describes a real player's health. The point is the plumbing: each stream has a published threshold, a flag, and a place in the pitch limit that staff can switch on.</p>
          <div class="scroll"><table class="stack"><thead><tr><th>Stream</th><th>Flag (working threshold)</th><th>Evidence</th></tr></thead><tbody>
            <tr><td>Morning wellness (soreness, fatigue, sleep)</td><td>3-day composite ≥ 1 SD worse than his prior four weeks; sleep under 6.5 h</td><td><ev-chips :ids="['saw2016','milewski2014']"/></td></tr>
            <tr><td>Session RPE × minutes</td><td>Second, internal load series beside the throw count</td><td><ev-chips :ids="['foster2001']"/></td></tr>
            <tr><td>Force plate: countermovement jump</td><td>Average of three jumps ≥ 8% under his recent average (≈ 2× test-to-test variation)</td><td><ev-chips :ids="['claudino2017']"/></td></tr>
            <tr><td>Shoulder range of motion (medical view)</td><td>Total rotation deficit &gt; 5°; ER gain &lt; 5°; flexion deficit ≥ 5°</td><td><ev-chips :ids="['wilk2011','wilk2014','wilk2015','reinold2008']"/></td></tr>
            <tr><td>Rotator-cuff strength (medical view)</td><td>ER down ≥ 10% from preseason or ER:IR &lt; 0.70</td><td><ev-chips :ids="['byram2010']"/></td></tr>
            <tr><td>Arm sensor: elbow torque per unit velocity</td><td>Up ≥ 6% vs his recent sessions (within-pitcher only)</td><td><ev-chips :ids="['camp2017','camp2021','okoroha2018']"/></td></tr>
            <tr><td>Markerless biomechanics (Hawk-Eye)</td><td>Arm slot ≥ 3° under his recent outings</td><td><ev-chips :ids="['aguinaldo2025','okoroha2018']"/></td></tr>
            <tr><td>Warm-ups without entering</td><td>Two or more in four days</td><td><ev-chips :ids="['erickson2023','zaremski2018']"/></td></tr></tbody></table></div>
          <p class="small">With "Let it lower pitch limits" on, one simulated flag caps a reliever at 25 pitches and two or more at 15. Off by default, so every recommendation on the page comes from real data. Wearable data is governed by the labor agreement: use is voluntary, devices need joint approval, and the data can't be used commercially or in salary arbitration. <ev-chips :ids="['cba56']"/></p>
          <p class="small"><b>Travel (real).</b> The schedule gives every venue; each park's time zone and a re-entrainment rate of one hour per day give the team's body-clock offset. Two or more hours east is surfaced on Today. <ev-chips :ids="['song2017']"/></p>
          <h2 id="m-cons">Considerations</h2>
          <ul><li><b>Leakage.</b> Grades use a model fit on 2025 and weekly snapshots of data before each date; hitter adjustments use only prior games. The season result shown in the header is labeled as review.</li>
            <li><b>Small samples.</b> A pitch needs 25 pitches in the trailing year to appear; hitters with little MLB history sit near average because of shrinkage. Sample sizes are shown beside each pitch.</li>
            <li><b>Weekly snapshots.</b> Arsenal values refresh Mondays. Daily refresh is a pipeline setting, not a modeling change.</li>
            <li><b>Velocity is a risk factor and a weapon.</b> Higher fastball velocity and spin are associated with UCL surgery and with more shoulder and elbow injured-list days per pitch thrown, so the same pitch count does not cost every arm the same, and a velocity gain is never only good news. <ev-chips :ids="['ajsm2025','whiteside2016','dillon2026']"/></li>
            <li><b>Rank stability.</b> The rankings carry their uncertainty (P(best), ≈). A first place that flips between dates with no new information is the model being honest about close arms, not a bug. <ev-chips :ids="['goldstein1996']"/></li>
            <li><b>Thresholds need owners.</b> In the 2026 replay the board's limits would have been exceeded in about a third of relief outings. Limits only change behaviour if the pitching staff agrees with them, so S&C and the Director of Pitching own every threshold, and every schedule and note change is logged with the role that made it.</li>
            <li><b>Workload gaps.</b> Simulated sides stand in for the club's tracking; minor-league and rehab work is invisible in public data.</li>
            <li><b>Governance.</b> Role-based views hide medical-only notes; the change log records that a medical note was added, never its text. Notes, plans, flags and the log stay in this browser in the mockup.</li>
            <li><b>Independence.</b> This is a candidate's mockup built on public data; it is not affiliated with or produced by the Washington Nationals or MLB.</li></ul>
          <h2 id="m-refs">References</h2>
          <div v-for="r in refs" :key="r.id" :id="'ref-'+r.id" class="ref" :class="{hl: hl===r.id}"><p><b>{{ r.cite }}</b></p><p class="muted">{{ r.grade }} · {{ r.finding }}</p><p v-if="r.url"><a :href="r.url" target="_blank" rel="noopener">Source</a></p></div>
        </div></section>
      </div>`,
    };

    const DataView = {
      components: { EvChips },
      computed: { rows() { return DATA_ROADMAP; } },
      template: `<div>
        <section class="band zone"><div class="wrap doc"><h1>Data: what is real here, and what the club adds</h1>
          <p style="margin-top:10px">This build runs on public data only. Inside the club, most of the gaps close. Each row says what the stream adds, where it plugs into this pipeline, who owns it and how it is shown here today: <b>Real</b> (public data), <b>Simulated</b> (labelled in headings and hatched in charts) or <b>Not here</b>.</p></div></section>
        <section class="band"><div class="wrap">
          <div class="scroll"><table class="stack road"><thead><tr><th>Stream</th><th>Here</th><th>What it adds</th><th>Where it plugs in</th><th>Owner · cadence</th><th>Evidence</th></tr></thead><tbody>
            <tr v-for="r in rows" :key="r.s"><td data-l="Stream"><b>{{ r.s }}</b><span class="mini">{{ r.src }}</span></td>
              <td data-l="Here"><span class="chip" :class="{on: r.here==='Real', simc: r.here==='SIM'}">{{ r.here==='SIM' ? 'Simulated' : r.here }}</span></td>
              <td data-l="Adds" class="small">{{ r.adds }}</td><td data-l="Plugs in" class="small">{{ r.plug }}</td><td data-l="Owner" class="small">{{ r.own }}</td><td data-l="Evidence"><ev-chips :ids="r.ev"/></td></tr></tbody></table></div>
        </div></section>
        <section class="band zone"><div class="wrap doc">
          <h2>Order of integration</h2>
          <ol><li><b>Bullpen and mound tracking first.</b> It replaces the largest simulated block (sides, warm-ups) with measured throws and intensity, and every number on the page depends on the load series.</li>
            <li><b>Minor-league and rehab tracking.</b> Call-ups and rehab assignments arrive with no public chronic load, so the ratio is withheld for them; club data removes that gap.</li>
            <li><b>Bullpen coach's warm-up log.</b> Cheap to collect, and warm-ups were about 45% of all pitches in one club's season.</li>
            <li><b>Wellness and session RPE, then force plates.</b> Daily readiness inputs with published sensitivity, wired to the opt-in pitch-limit cap.</li>
            <li><b>Range of motion, strength, arm sensors, markerless biomechanics.</b> Medical- and Baseball Sciences-owned, with role-gated views and within-pitcher thresholds.</li></ol>
          <p class="small">Governance: wearable data use is voluntary for players and can't be used commercially or in salary arbitration <ev-chips :ids="['cba56']"/>; medical streams stay in medical-only views; every threshold is a config value owned by the staff who answer for it, with its evidence attached.</p>
        </div></section>
      </div>`,
    };
    const FlagTray = {
      computed: { items() { return Object.entries(store.flagged).map(([id, v]) => ({ id, ...v })); } },
      data: () => ({ copied: false }),
      methods: {
        clear() { for (const k of Object.keys(store.flagged)) delete store.flagged[k]; },
        async copy() { try { await navigator.clipboard.writeText(this.items.map((x) => x.id).join('\n')); this.copied = true; setTimeout(() => (this.copied = false), 1500); } catch (e) {} },
      },
      template: `<div v-if="items.length" class="tray" role="region" aria-label="Flagged outings"><b>{{ items.length }} outing{{ items.length>1?'s':'' }} flagged</b>
        <span class="small muted" style="flex:1 1 220px">{{ items.slice(0,3).map(x => lastName(x.name) + ' ' + x.label).join(' · ') }}{{ items.length>3 ? ' …' : '' }}</span>
        <button class="btn" @click="copy">{{ copied ? 'Copied' : 'Copy IDs' }}</button><button class="btn" disabled title="Phase 2: opens the Baseball Sciences skeletal viewer with these pitch IDs">Compare in skeletal viewer</button><button class="btn ghost" @click="clear">Clear</button></div>`,
      setup() { return { lastName }; },
    };

    const App = {
      components: { TodayView, PitcherView, ModelView, MethodsView, RankView, DataView, FlagTray },
      setup() {
        const opts = GAMES.map((g) => ({ d: g.d, label: `${dShort(g.d)} · ${g.h ? 'vs' : '@'} ${g.opp}` }));
        const step = (k) => { const i = GAMES.findIndex((g) => g.d === store.date); const j = Math.max(0, Math.min(GAMES.length - 1, i + k)); store.date = GAMES[j].d; };
        const resetDemo = () => {
          try { localStorage.removeItem(KEY); } catch (e) {}
          store.params = clone(W.DEFAULTS);
          for (const k of ['mods', 'plans', 'notes', 'flagged']) for (const x of Object.keys(store[k])) delete store[k][x];
          store.bp = { caution: 'normal' };
          store.sim = { show: true, use: false };
          store.history.length = 0;
          store.audit.length = 0;
        };
        return { route, store, roles: Object.keys(ROLES), opts, step, resetDemo };
      },
      template: `<header class="strip"><div class="wrap" style="padding-inline:max(4vw,16px)">
          <a class="brand" href="#today">Pitching workload <small>2026 · public data</small></a>
          <div class="datebar"><button @click="step(-1)" aria-label="Previous game">‹</button><select id="date" v-model="store.date" aria-label="Game date"><option v-for="o in opts" :key="o.d" :value="o.d">{{ o.label }}</option></select><button @click="step(1)" aria-label="Next game">›</button></div>
          <nav class="nav" aria-label="Views"><a href="#today" :class="{on: route.view==='today'}">Today</a><a href="#ranks" :class="{on: route.view==='ranks'}">Bullpen ranks</a><a href="#model" :class="{on: route.view==='model'}">Models</a><a href="#data" :class="{on: route.view==='data'}">Data</a><a href="#methods" :class="{on: route.view==='methods'}">Methods</a></nav>
          <label class="who">Viewing as <select id="role" v-model="store.role"><option v-for="r in roles" :key="r">{{ r }}</option></select></label>
        </div></header>
        <main>
          <today-view v-if="route.view==='today'"/>
          <pitcher-view v-else-if="route.view==='pitcher'" :pid="route.pid" :key="route.pid"/>
          <model-view v-else-if="route.view==='model'"/>
          <rank-view v-else-if="route.view==='ranks'"/>
          <data-view v-else-if="route.view==='data'"/>
          <methods-view v-else/>
        </main>
        <footer class="band foot"><div class="wrap"><span>Product mockup built on public MLB data (Baseball Savant, MLB Stats API) for a hiring exercise. Not affiliated with or produced by the Washington Nationals or MLB. Warm-ups, between-game sessions and all club data streams are simulated and labelled as such. Edits stay in this browser.</span><button class="btn ghost" @click="resetDemo">Reset demo</button></div></footer>
        <flag-tray/>`,
    };

    const app = createApp(App);
    app.mount('#app');
    Vue.watch(() => [store.date, store.role, store.params, store.mods, store.plans, store.notes, store.flagged, store.bp, store.sim, store.audit], persist, { deep: true });
    addEventListener('claude:export', (e) => {
      const rows = board.value.rows.map((x) => ({ Pitcher: x.pr.nm, Role: x.role, Status: x.ev.label, 'Pitch limit today': x.budget ? x.budget.max : x.target ? `target ${x.target.target}` : '', 'Main flag': x.ev.flags[0] ? x.ev.flags[0].title : '', 'Arsenal+': x.ars ? Math.round(x.ars.arsenalPlus) : '', 'vs lineup': x.lu ? Math.round(x.lu.plus) : '' }));
      e.detail.setRows('main', rows);
    });
  }

  const hot = window.claude && window.claude.hot;
  if (hot && hot.ready) hot.ready(boot);
  else boot((hot && hot.data) || {});
}
