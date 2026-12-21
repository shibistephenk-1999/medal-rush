'use strict';
/* ============================================================
   ANTI-CHEAT
   Online, every player's own browser runs their athlete, so the host checks
   each guest before they may play, and keeps checking all game long:

   1. version   - the game files they loaded hash the same as the host's
   2. code      - the game's code in memory is unchanged (no functions swapped
                  from the console or by a script)
   3. timers    - the browser's clocks and timers are the real built-in ones
                  (speed-hack tools replace them)
   4. clock     - their game clock keeps pace with the host's real time
                  (catches speed hacks that hide from check 3)

   A guest only gets a place in a game once all four pass; a guest who fails
   later is disqualified from what they are playing and sits out after that.
   On top of this the events themselves referee what guests report (speeds,
   finish times, results that are out of reach).
   The host is the referee and is not checked.
   ============================================================ */
const AC = (() => {
  const fts = Function.prototype.toString;
  const fnv = (s, h = 0x811c9dc5) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; };
  const src = f => { try { return fts.call(f); } catch (e) { return '?'; } };
  const isNative = f => typeof f === 'function' && /\{\s*\[native code\]\s*\}\s*$/.test(src(f)) && !/^bound /.test(f.name);

  /* 1. the game files, as served */
  let build = null;
  (async () => {
    const urls = [...document.scripts].map(s => s.getAttribute('src')).filter(u => u && /^js\//.test(u));
    let h = 0x811c9dc5;
    for (const u of urls) { try { h = fnv(await (await fetch(u, { cache: 'force-cache' })).text(), h); } catch (e) { h = fnv('missing:' + u, h); } }
    build = h.toString(36);
  })();

  /* 2. the game's code in memory: every class with its methods, the rhythm maths, the message plumbing */
  const NAMES = ['RaceEv', 'TurnEv', 'RunupEv', 'LongJumpEv', 'JavelinEv', 'LiftEv', 'TripleJumpEv', 'ThrowEv', 'BarEv', 'HighJumpEv', 'PoleVaultEv',
    'ArcheryEv', 'TrapEv', 'VaultEv', 'ClimbEv', 'BowlSim', 'BowlEv', 'BoxEv', 'Brain', 'Athlete', 'rhySpeed', 'rhyTap', 'rhyNeedle', 'rhyReset', 'tapTime', 'runPose', 'mulberry'];
  let refs = null, codeH = null, codeT = 0;
  function code() {
    const now = performance.now(); if (codeH && now - codeT < 3000) return codeH;
    if (!refs) refs = NAMES.map(n => { try { return Function('return ' + n)(); } catch (e) { return null; } });
    let h = 0x811c9dc5;
    refs.forEach(f => {
      if (typeof f !== 'function') { h = fnv('none', h); return; }
      h = fnv(src(f), h);
      if (f.prototype) Object.getOwnPropertyNames(f.prototype).forEach(k => { const d = Object.getOwnPropertyDescriptor(f.prototype, k); h = fnv(k + (d && typeof d.value === 'function' ? src(d.value) : d && d.get ? src(d.get) : ''), h); });
    });
    try { h = fnv(JSON.stringify(RHY), h); } catch (e) { }
    try { Object.keys(ctx).forEach(k => { h = fnv(k + (typeof ctx[k] === 'function' ? src(ctx[k]) : ''), h); }); } catch (e) { }
    try { h = fnv(src(Net.send), h); } catch (e) { }
    try { Object.keys(EVENTS).forEach(k => { h = fnv(k + src(EVENTS[k].make), h); }); } catch (e) { }
    codeH = h.toString(36); codeT = now; return codeH;
  }

  /* 3. the real built-in clocks and timers */
  function timers() {
    try {
      return isNative(performance.now) && performance.now === Performance.prototype.now && isNative(Date.now) && isNative(requestAnimationFrame) &&
        isNative(setTimeout) && isNative(setInterval) && isNative(fts) && isNative(Function.prototype.call);
    } catch (e) { return false; }
  }

  /* what a guest sends the host with each heartbeat */
  function report() { return { b: build, c: code(), n: timers() ? 1 : 0, pt: Math.round(performance.now()) }; }

  /* ---- host side ---- */
  const S = new Map();   // player id -> { samples, status, why }
  const WHY = {
    version: 'a different version of the game - open the host\'s link and reload',
    code: 'the game\'s code was changed while it ran',
    timers: 'a tool that changes the game\'s speed is running in the browser',
    clock: 'the game clock runs at the wrong speed',
    report: 'no anti-cheat report (old or modified game)'
  };
  function state(id) { let s = S.get(id); if (!s) S.set(id, s = { samples: [], status: 'checking', why: '', since: performance.now() }); return s; }
  function fail(id, s, why) {
    if (s.status === 'fail') return; s.status = 'fail'; s.why = why;
    const p = G.lobby.players.find(q => q.id === id), name = p ? p.name : 'A player';
    toast(`⛔ ${name} failed the anti-cheat check: ${WHY[why]}`, 5000);
    onFail(id, why);
  }
  /* 4. clock: compare their game clock with ours. Network delay only ever adds to (ours - theirs), so the smallest
     gap seen early and the smallest seen late cancel it; a sped-up clock makes the gap shrink steadily */
  function clockDrift(sm) {
    if (sm.length < 6) return null;
    const span = sm[sm.length - 1][0] - sm[0][0]; if (span < 8000) return null;
    const third = span / 3, a = sm.filter(x => x[0] <= sm[0][0] + third), b = sm.filter(x => x[0] >= sm[sm.length - 1][0] - third);
    const lo = arr => arr.reduce((m, x) => (x[0] - x[1] < m[0] - m[1] ? x : m));
    const e = lo(a), l = lo(b);
    return ((l[0] - l[1]) - (e[0] - e[1])) / (l[0] - e[0]);   // 0 = same speed; -0.5 = their game runs 1.5x fast
  }
  function onReport(id, r) {
    if (!Net.host || !Net.online || id === Net.myId) return;
    const s = state(id), now = performance.now();
    if (!r || typeof r !== 'object') { if (now - s.since > 12000) fail(id, s, 'report'); return; }
    if (s.status === 'fail') return;
    if (r.n === 0) return fail(id, s, 'timers');
    if (build && r.b && r.b !== build) return fail(id, s, 'version');
    if (r.c && r.c !== code()) return fail(id, s, 'code');
    // a long silence (sleeping laptop, tab frozen) restarts the clock comparison rather than counting against them
    const sm = s.samples; if (sm.length && now - sm[sm.length - 1][0] > 6000) sm.length = 0;
    if (typeof r.pt === 'number') { sm.push([now, r.pt]); if (sm.length > 50) sm.shift(); }
    const d = clockDrift(sm);
    if (d !== null && Math.abs(d) > 0.08) return fail(id, s, 'clock');
    if (s.status === 'checking' && d !== null && build && r.b && r.c) { s.status = 'ok'; const p = G.lobby.players.find(q => q.id === id); if (p) toast(`✅ ${p.name} passed the anti-cheat check`); }
  }
  /* a player who fails mid-game: out of the event in progress, and of every later event of this game */
  function onFail(id) {
    if (typeof pushLobby === 'function') pushLobby();
    if (!G.sess) return;
    G.sess.parts.filter(p => p.owner === id).forEach(p => ctx.dq(p.id, 'anticheat'));
  }
  return {
    report, onReport, WHY,
    status(id) { if (!Net.online || id === (G.lobby && G.lobby.hostId) || (Net.host && id === Net.myId)) return 'ok'; const s = S.get(id); return s ? s.status : 'checking'; },
    why(id) { const s = S.get(id); return s ? s.why : ''; },
    banned(owner) { const s = S.get(owner); return !!s && s.status === 'fail'; },
    reset() { S.clear(); },
    get build() { return build; }, code, timers
  };
})();
