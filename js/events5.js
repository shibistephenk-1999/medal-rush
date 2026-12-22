'use strict';
/* ============================================================
   BOXING: RING RUMBLE. Everyone in one ring at once, free-for-all.
   Fighters walk and pick their targets on their own; players time the
   punches: TAP jabs, hold ACTION to guard, let go once the gloves glow
   for a haymaker (it breaks a guard and sends people flying).
   Knockouts and ring-outs eliminate. The last one standing takes gold,
   the last one out silver, the one before bronze.
   Online, the host runs the fight: guests send their button presses
   and draw the host's snapshots, so everyone sees the same punches land.
   ============================================================ */
const BX = { x: -12, z: -31.2, H: 3.3, Y: 0.9, R: 0.36, T: 90, SD: 45 };
const BX_ST = ['idle', 'jab', 'wind', 'hay', 'stag', 'hit', 'ko', 'out', 'win'];
const BX_CHG = 0.55;                                 // seconds of guard before a haymaker is ready
const BX_WORDS = ['POW!', 'BAM!', 'WHAM!', 'BONK!', 'SMACK!', 'KAPOW!', 'OOF!', 'THWACK!'];
const BX_GLOVE = new THREE.SphereGeometry(0.088, 14, 10);
World.share(BX_GLOVE);

Object.assign(POSES, {
  boxLow: mkPose({ lean: 0.1, rootY: -0.05, shL: 0.75, elL: 1.75, saL: 0.15, shR: 0.7, elR: 1.8, saR: 0.15, thL: 0.2, knL: 0.3, thR: -0.1, knR: 0.25 }),
  boxGuard: mkPose({ lean: 0.14, rootY: -0.07, head: 0.12, shL: 1.05, elL: 2.1, saL: 0.1, shR: 1.0, elR: 2.15, saR: 0.1, thL: 0.25, knL: 0.35, thR: -0.1, knR: 0.25 }),
  boxJabR: mkPose({ lean: 0.22, twist: 0.38, rootY: -0.06, shR: 1.6, elR: 0.05, saR: 0.0, shL: 1.05, elL: 2.1, saL: 0.1, thL: 0.35, knL: 0.4, thR: -0.2, knR: 0.2 }),
  boxJabL: mkPose({ lean: 0.22, twist: -0.38, rootY: -0.06, shL: 1.6, elL: 0.05, saL: 0.0, shR: 1.0, elR: 2.15, saR: 0.1, thL: 0.35, knL: 0.4, thR: -0.2, knR: 0.2 }),
  boxWind: mkPose({ lean: -0.12, twist: -0.65, rootY: -0.1, head: 0.1, shR: 0.25, saR: 1.35, elR: 1.6, shL: 1.0, elL: 2.0, saL: 0.1, thL: 0.1, knL: 0.4, thR: 0.0, knR: 0.5 }),
  boxHay: mkPose({ lean: 0.38, twist: 0.75, rootY: -0.12, shR: 1.5, saR: 0.65, elR: 0.35, shL: 0.6, elL: 1.6, saL: 0.4, thL: 0.5, knL: 0.5, thR: -0.4, knR: 0.2 }),
  boxHit: mkPose({ lean: -0.38, head: -0.55, rootY: -0.08, shL: 0.5, elL: 1.0, saL: 0.8, shR: 0.4, elR: 1.0, saR: 0.9, thL: 0.1, knL: 0.3, thR: -0.3, knR: 0.4 }),
  boxKO: mkPose({ pitch: -1.5, head: -0.25, shL: 2.4, saL: 1.2, elL: 0.3, shR: 2.6, saR: 1.0, elR: 0.4, thL: 0.3, knL: 0.6, thR: -0.1, knR: 0.2 }),
  boxFly: mkPose({ lean: -0.6, head: -0.6, shL: 2.8, saL: 1.4, elL: 0.2, shR: 2.8, saR: 1.4, elR: 0.2, thL: 1.0, knL: 1.4, thR: 0.6, knR: 1.0 })
});

/* ---------- the ring ---------- */
World.boxRing = (() => {
  const S = World.scene, H = BX.H, Y = BX.Y, E = H + 0.6;
  const std = (c, r = 0.7, extra) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: r }, extra || {}));
  const g = new THREE.Group(); g.position.set(BX.x, 0, BX.z); S.add(g);
  const add = (geo, mat, x, y, z, par = g, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; par.add(m); return m; };
  add(new THREE.BoxGeometry(E * 2, Y - 0.06, E * 2), std(0x1b1e26, 0.85), 0, (Y - 0.06) / 2, 0);
  const tex = World.ctex(512, 512, (c, w, h) => {
    c.fillStyle = '#2c5395'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 8; c.strokeRect(46, 46, w - 92, h - 92);
    c.beginPath(); c.arc(w / 2, h / 2, 112, 0, Math.PI * 2); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.3)'; c.font = 'italic 900 58px Arial'; c.textAlign = 'center'; c.fillText('RING RUMBLE', w / 2, h / 2 + 20);
  });
  add(new THREE.BoxGeometry(E * 2, 0.06, E * 2), std(0xffffff, 0.9, { map: tex }), 0, Y - 0.03, 0, g, false);
  // skirt with a stripe, and steps on one side
  const skirt = World.ctex(512, 64, (c, w, h) => { c.fillStyle = '#14171e'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffd34d'; c.fillRect(0, h * 0.42, w, h * 0.16); c.fillStyle = '#fff'; c.font = 'bold 30px Arial'; c.textAlign = 'center'; c.fillText('MEDAL RUSH · FIGHT NIGHT', w / 2, h * 0.36); });
  [0, 1, 2, 3].forEach(i => { const a = i * Math.PI / 2, m = add(new THREE.PlaneGeometry(E * 2, Y - 0.08), std(0xffffff, 0.8, { map: skirt }), Math.sin(a) * (E + 0.002), (Y - 0.08) / 2, Math.cos(a) * (E + 0.002), g, false); m.rotation.y = a; });
  const stepM = std(0x2a2e38, 0.8);
  [0, 1, 2].forEach(i => add(new THREE.BoxGeometry(1.2, (i + 1) * Y / 3, 0.36), stepM, 1.6, (i + 1) * Y / 6, E + 0.18 + (2 - i) * 0.36));
  // corner posts and pads
  const postM = std(0xd9dce2, 0.3, { metalness: 0.7 }), padCols = [0xd62828, 0x1f4fa8, 0xf2f2f2, 0xf2f2f2];
  [[1, 1], [-1, -1], [1, -1], [-1, 1]].forEach(([sx, sz], i) => {
    add(new THREE.CylinderGeometry(0.07, 0.08, 1.5, 10), postM, sx * H, Y + 0.75, sz * H);
    add(new THREE.BoxGeometry(0.22, 1.0, 0.22), std(padCols[i], 0.6), sx * (H - 0.05), Y + 0.75, sz * (H - 0.05));
  });
  // ropes: one group per side so a side can wobble when someone bounces off it
  const ropeCols = [0xd62828, 0xf4f4f4, 0x1f4fa8], ropeG = new THREE.CylinderGeometry(0.022, 0.022, H * 2, 8);
  const ropeM = ropeCols.map(c => std(c, 0.5));
  const sides = [[0, 1], [1, 0], [0, -1], [-1, 0]].map(([nx, nz]) => {
    const sg = new THREE.Group(); sg.position.set(nx * H, 0, nz * H); g.add(sg); sg.userData = { nx, nz, w: 0, t: 0 };
    [0.45, 0.82, 1.18].forEach((h, k) => { const r = add(ropeG, ropeM[k], 0, Y + h, 0, sg, false); if (nx) r.rotation.x = Math.PI / 2; else r.rotation.z = Math.PI / 2; });
    return sg;
  });
  return {
    g, sides, ropeM,
    hit(axis, s, v) { const i = axis === 'z' ? (s > 0 ? 0 : 2) : (s > 0 ? 1 : 3); const d = sides[i].userData; d.w = Math.min(0.16, Math.max(d.w, v * 0.035)); },
    update(dt) { sides.forEach(sd => { const d = sd.userData; if (d.w < 0.002) { sd.position.set(d.nx * H, 0, d.nz * H); return; } d.t += dt; d.w *= Math.exp(-5 * dt); const o = Math.sin(d.t * 34) * d.w; sd.position.set(d.nx * (H + o), 0, d.nz * (H + o)); }); },
    danger(on) { ropeM[1].color.setHex(on ? 0xff5a2a : 0xf4f4f4); ropeM[1].emissive && ropeM[1].emissive.setHex(on ? 0x551100 : 0x000000); }
  };
})();

function bxTurn(a, b, step) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + clamp(d, -step, step); }

class BoxEv {
  constructor(parts, seed, ctx) {
    this.key = 'boxing'; this.kind = 'boxing'; this.parts = parts; this.ctx = ctx; this.rnd = mulberry(seed);
    this.name = 'BOXING'; this.phase = 'intro'; this.t = 0; this.fightT = 0; this.objs = []; this.gloves = []; this.sd = false; this._v = new THREE.Vector3();
    const n = parts.length;
    parts.forEach((p, i) => {
      const a = (i / n) * Math.PI * 2 + 0.4, r = n > 4 ? 2.3 : 1.6;
      const x = BX.x + Math.sin(a) * r, z = BX.z + Math.cos(a) * r, yaw = Math.atan2(BX.x - x, BX.z - z);
      p.f = { x, z, kx: 0, kz: 0, yaw, hp: 100, hpSeen: 100, st: 'idle', stT: 0, stD: 0, cd: 0, guard: false, wantG: false, charge: 0, hayC: 0, hand: 0, hitDone: false,
        tgt: null, tgtT: 0, lastBy: null, lastByT: -9, jabs: [], alive: true, place: 0, fate: '', elimT: 0, y: 0, vy: 0, walk: 0, ph: this.rnd() * 6, inT: 0,
        bot: p.cpu ? { s: p.skill, seen: new Set(), gAt: 0, gUntil: 0, plan: null } : null, n: { x, z, yaw, y: 0 }, pred: 0, predGuard: false, gStart: 0, landed: false };
      p.ath.g.visible = true; p.ath.g.rotation.set(0, 0, 0); p.ath.face(yaw); p.ath.setPose(POSES.boxLow); p.ath.g.position.set(x, BX.Y, z);
      const gm = World.toon({ color: p.color, emissive: 0x000000 }); p.f.gmat = gm;
      [p.ath.aL.wr, p.ath.aR.wr].forEach(w => { const gl = new THREE.Mesh(BX_GLOVE, gm); gl.scale.set(1, 1.05, 1.25); gl.position.set(0, -0.07, 0.02); gl.castShadow = true; w.add(gl); this.gloves.push(gl); });
    });
    this.cards = new Map();
    parts.forEach(p => { if (ctx.isLocalHuman(p)) { const c = new Card(p, `JAB ${ctx.keyName(p, 'tap')} &nbsp; GUARD hold ${ctx.keyName(p, 'act')}`, true); c.meterShow(false); this.cards.set(p.id, c); } });
    // health bars over every fighter
    this.barsEl = document.createElement('div'); this.barsEl.id = 'bxBars'; document.getElementById('hud').appendChild(this.barsEl);
    parts.forEach(p => { const el = document.createElement('div'); el.className = 'bxb'; el.innerHTML = `<i style="background:${hex(p.color)}"></i>${p.cpu ? '' : `<span>${esc(p.name)}</span>`}`; this.barsEl.appendChild(el); p.bxEl = el; });
    ctx.hud.title(this.name);
    World.drawScreen('RING RUMBLE', parts.map(p => [p.name, p.cpu ? 'CPU' : '']), 'Last fighter standing wins');
    World.boxRing.danger(false);
    this.camFight(true); World.camSnap();
    const E = EVENTS.boxing, cx = BX.x, cz = BX.z, Y = BX.Y;
    const shots = [
      { d: 3.2, fov: [50, 44], cam: u => { const a = 0.9 + u * 0.9; return { p: C3(cx + Math.sin(a) * 17, 9.5 - u * 3, cz + Math.cos(a) * 17), l: C3(cx, Y + 0.6, cz) }; }, on: () => { TV.title(E.icon, this.name, eventSub(), 3100); World.excite(0.6); Audio2.cheer(0.7); } },
      { d: 2.8, fov: 36, cam: u => { const a = -0.5 + u * 2.2; return { p: C3(cx + Math.sin(a) * 5.8, Y + 1.9, cz + Math.cos(a) * 5.8), l: C3(cx, Y + 1.1, cz) }; } },
      { d: 3.4, fov: 46, p0: V3(cx + 2, Y + 5, cz + 10), p1: V3(cx + 1.2, Y + 4, cz + 8.6), l0: V3(cx, Y + 0.8, cz), l1: V3(cx, Y + 0.8, cz),
        on: () => TV.table(E.icon, this.name, 'Last fighter standing wins', [{ h: 'CORNER', cls: 'num' }], parts.map((p, i) => ({ name: p.name, flag: pFlag(p), code: pCode(p), cells: [i + 1], me: ctx.isLocalHuman(p), tags: pTags(p) })), { ms: 3300 }) }
    ];
    Cine.intro(shots, () => { TV.hideBanner(); if (ctx.isHost()) this.hostGo(); });
    // ragdoll knockouts: Jolt downloads during the intro; until (unless) it's ready, the canned fall is used
    this.phys = null;
    Rag.load().then(() => { if (this.dead) return; try { this.phys = Rag.make(); this.buildPhys(); } catch (e) { console.warn('ragdolls off:', e); this.phys = null; } }, e => console.warn('ragdolls off:', e && e.message));
  }
  buildPhys() {
    const ph = this.phys, H = BX.H, Y = BX.Y, E = H + 0.6, L = Rag.L;
    ph.box(BX.x, -0.5, BX.z, 40, 0.5, 40);                       // stadium floor
    ph.box(BX.x, Y / 2, BX.z, E, Y / 2, E);                      // the ring platform
    // ropes: only the knocked-out bump into them (and can end up draped over them); a ring-out flies clean over
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([sx, sz]) => ph.box(BX.x + sx * (H + 0.03), Y + 0.8, BX.z + sz * (H + 0.03), sx ? 0.04 : H, 0.45, sz ? 0.04 : H, L.ROPE));
  }
  physTick(dt) {
    const ph = this.phys;
    this.parts.forEach(p => {
      const f = p.f; if (f.rag) return;
      if (f.st === 'ko' || f.st === 'out') { ph.unkin(p.id); this.ragdoll(p); }
      else ph.kin(p.id, f.x, BX.Y + f.y + 0.85, f.z, Math.max(dt, 1 / 120));
    });
    ph.step(dt);
  }
  ragdoll(p) {
    const f = p.f, out = f.st === 'out';
    let vx, vz;
    if (out) {   // straight over the nearest ropes
      const ox = f.x - BX.x, oz = f.z - BX.z, ax = Math.abs(ox) > Math.abs(oz);
      vx = ax ? Math.sign(ox) * 4.6 : 0; vz = ax ? 0 : Math.sign(oz) * 4.6;
    } else if (this.ctx.isHost()) { vx = f.koV ? f.koV[0] : f.kx; vz = f.koV ? f.koV[1] : f.kz; }
    else { vx = f.gvx || 0; vz = f.gvz || 0; }
    const sp = Math.hypot(vx, vz), dir = sp > 0.1 ? [vx / sp, vz / sp] : [-Math.sin(f.yaw), -Math.cos(f.yaw)];
    const k = Math.min(sp, 7) * 0.7;
    f.rag = this.phys.spawn(p.ath, out ? [vx, 4.8, vz] : [dir[0] * k, 1.4, dir[1] * k], out ? 8 : 4, out, dir);
  }
  catchUp(m) { if (m.t === 'go' && this.phase === 'intro') { m.ei = evTag(); G.ev.msg(m); } }
  part(id) { return this.parts.find(p => p.id === id); }
  hostGo() { if (this.dead || this.phase !== 'intro') return; this.ctx.send({ t: 'go', d: 0 }); }
  startFight() { if (this.phase === 'fight' || this.phase === 'end') return; Cine.end(false); TV.clear(); this.phase = 'fight'; this.fightT = 0; World.excite(0.7); }
  msg(m) {
    if (m.t === 'go') {
      if (this.ctx.isHost()) this.lastMsg = m; if (this.phase !== 'intro') return;
      Cine.end(false); TV.clear(); this.phase = 'count'; this.cT = 0; this.beeps = 0;
      this.ctx.hud.big('', 'TAP to jab · hold ACTION to guard · let go when your gloves glow for a HAYMAKER', 3400);
    } else if (m.t === 'ex' && m.k === 'bx') { if (this.ctx.isHost()) { const p = this.part(m.pid); if (p && !p.cpu && p.owner === m.f) { p.f.inT = this.fightT; this.act(p, m.a); } } }
    else if (m.t === 'ex' && m.k === 'bw') this.showPop(m.x, m.z, m.w, m.c);
    else if (m.t === 'ex' && m.k === 'rope') World.boxRing.hit(m.a, m.s, m.v);
  }
  /* ---------- input ---------- */
  input(p, kind, down) {
    const f = p.f; if (!f || this.phase !== 'fight' || !f.alive) return;
    const a = kind === 'tap' ? (down ? 'j' : null) : (down ? 'gd' : 'gu'); if (!a) return;
    if (a === 'gd') f.gStart = performance.now(); else if (a === 'gu') f.gStart = 0;
    f.inT = this.fightT;
    if (this.ctx.isHost()) this.act(p, a);
    else { this.ctx.send({ t: 'ex', k: 'bx', pid: p.id, a }); if (a === 'j' && !f.predGuard) { f.pred = 0.26; f.hand ^= 1; } else if (a === 'gd') f.predGuard = true; else if (a === 'gu') f.predGuard = false; }
  }
  act(p, a) {
    const f = p.f; if (!f.alive || this.phase !== 'fight') return;
    const busy = f.st === 'stag' || f.st === 'wind' || f.st === 'hay';
    if (a === 'j') { if (busy || f.guard || f.cd > 0 || f.st === 'jab') return; this.setSt(f, 'jab'); f.hitDone = false; f.hand ^= 1; f.cd = 0.34; }
    else if (a === 'gd') { f.wantG = !f.bot; if (busy) return; f.guard = true; f.charge = 0; }
    else if (a === 'gu') {
      f.wantG = false; if (!f.guard) return; f.guard = false;
      if (f.charge >= BX_CHG && !busy) { this.setSt(f, 'wind'); f.hitDone = false; f.hayC = Math.min(f.charge, 1.3); }
      f.charge = 0;
    }
  }
  setSt(f, st, d = 0) { f.st = st; f.stT = 0; f.stD = d; if (st === 'stag') { f.guard = false; f.charge = 0; } }
  skipNow() { if (this.ctx.isHost()) G.timeScale = 5; }
  /* ---------- the fight (host) ---------- */
  simulate(dt) {
    const T = this.fightT, mult = this.sd ? 2 : 1, kbm = this.sd ? 1.4 : 1;
    const al = this.parts.filter(p => p.f.alive);
    al.forEach(p => {
      const f = p.f;
      if (f.bot) this.brain(p, f.bot);
      else if (T > 12 && T - f.inT > 12) { if (!f.afk) f.afk = { s: 0.12, seen: new Set(), gAt: 0, gUntil: 0, plan: null }; this.brain(p, f.afk); }   // asleep at the keys: autopilot
    });
    al.forEach(p => {
      const f = p.f;
      f.stT += dt; f.cd -= dt; if (f.guard) f.charge += dt;
      if (f.st === 'jab') { if (!f.hitDone && f.stT >= 0.1) { f.hitDone = true; this.strike(p, false, mult, kbm); } if (f.stT >= 0.28) this.setSt(f, 'idle'); }
      else if (f.st === 'wind') { if (f.stT >= 0.2) this.setSt(f, 'hay'); }
      else if (f.st === 'hay') { if (!f.hitDone && f.stT >= 0.07) { f.hitDone = true; this.strike(p, true, mult, kbm); } if (f.stT >= 0.5) { this.setSt(f, 'idle'); if (f.wantG && !f.guard) { f.guard = true; f.charge = 0; } } }
      else if ((f.st === 'stag' || f.st === 'hit') && f.stT >= f.stD) { this.setSt(f, 'idle'); if (f.wantG && !f.guard) { f.guard = true; f.charge = 0; } }
      // who to fight: whoever just hit you, otherwise a nearby (preferably wobbly) target
      f.tgtT -= dt;
      if (f.lastBy && f.lastBy.f.alive && T - f.lastByT < 2.5) f.tgt = f.lastBy;
      else if (!f.tgt || !f.tgt.f.alive || f.tgtT <= 0) { f.tgt = this.pickTarget(p); f.tgtT = 1.5 + this.rnd() * 2; }
      const tg = f.tgt; f.walk = 0;
      if (tg && f.st !== 'stag') {
        const dx = tg.f.x - f.x, dz = tg.f.z - f.z, d = Math.hypot(dx, dz) || 1, swing = f.st === 'hay' || f.st === 'wind';
        f.yaw = bxTurn(f.yaw, Math.atan2(dx, dz), (swing ? 3 : 9) * dt);
        if (!swing) {
          const sp = f.guard ? 0.75 : 1.65, ux = dx / d, uz = dz / d, fwd = d > 0.95 ? sp : d < 0.7 ? -0.8 : 0, side = Math.sin(T * 1.3 + f.ph) * 0.7;
          f.x += (ux * fwd - uz * side) * dt; f.z += (uz * fwd + ux * side) * dt; f.walk = Math.abs(fwd) + Math.abs(side) * 0.5;
        }
      }
      f.x += f.kx * dt; f.z += f.kz * dt; const fr = Math.exp(-4.5 * dt); f.kx *= fr; f.kz *= fr;
    });
    // bodies bump each other; a fighter sent flying shoves whoever they crash into
    for (let i = 0; i < al.length; i++) for (let j = i + 1; j < al.length; j++) {
      const a = al[i].f, b = al[j].f, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), m = BX.R * 2;
      if (d >= m || d < 1e-4) continue;
      const nx = dx / d, nz = dz / d, push = (m - d) / 2;
      a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      const rel = (a.kx - b.kx) * nx + (a.kz - b.kz) * nz;
      if (rel > 1.2) {
        const tr = rel * 0.55; b.kx += nx * tr; b.kz += nz * tr; a.kx -= nx * tr; a.kz -= nz * tr;
        if (rel > 3) { const by = a.lastBy && a.lastBy !== al[j] ? a.lastBy : al[i]; this.dmg(al[j], 3 * mult, by); this.dmg(al[i], 2 * mult, a.lastBy || al[j]); if (this.rnd() < 0.5) this.pop((a.x + b.x) / 2, (a.z + b.z) / 2, 'BONK!', ''); }
      }
    }
    // ropes bounce you back in, unless you hit them hard enough to go over
    al.forEach(p => {
      const f = p.f, lim = BX.H - BX.R;
      if (!f.alive) return;
      for (const [k, kk, c] of [['x', 'kx', BX.x], ['z', 'kz', BX.z]]) {
        const o = f[k] - c; if (Math.abs(o) <= lim) continue;
        const s = Math.sign(o), vn = f[kk] * s;
        if (vn > 3.4 && (f.hp < 45 || this.sd || this.rnd() < 0.3)) { f[kk] = s * Math.max(vn, 3.2); this.eliminate(p, 'out'); return; }
        f[k] = c + s * lim;
        if (vn > 0) { f[kk] = -f[kk] * 0.85; if (vn > 1.5) this.sendFx({ k: 'rope', a: k, s, v: +vn.toFixed(1) }); }
      }
    });
    if (T >= BX.T && !this.ended) { Audio2.bell && Audio2.bell(); this.checkEnd(true); }
  }
  pickTarget(p) {
    const f = p.f; let best = null, bs = 1e9;
    this.parts.forEach(q => { if (q === p || !q.f.alive) return; const s = Math.hypot(q.f.x - f.x, q.f.z - f.z) + q.f.hp / 100 * 0.8 + this.rnd() * 1.4; if (s < bs) { bs = s; best = q; } });
    return best;
  }
  strike(p, hay, mult, kbm) {
    const f = p.f, range = hay ? 1.25 : 1.08, cosArc = Math.cos(hay ? 1.3 : 0.9), fx = Math.sin(f.yaw), fz = Math.cos(f.yaw), hits = [];
    this.parts.forEach(q => { if (q === p || !q.f.alive) return; const dx = q.f.x - f.x, dz = q.f.z - f.z, d = Math.hypot(dx, dz) || 1e-3; if (d > range || (dx * fx + dz * fz) / d < cosArc) return; hits.push([q, d, dx / d, dz / d]); });
    if (!hits.length) { if (hay) this.pop(f.x + fx * 0.8, f.z + fz * 0.8, 'WHIFF!', 'whiff'); return; }
    hits.sort((a, b) => a[1] - b[1]);
    (hay ? hits : hits.slice(0, 1)).forEach(([q, , ux, uz]) => {
      const v = q.f, facing = Math.sin(v.yaw) * -ux + Math.cos(v.yaw) * -uz > 0.35;
      let dmg = hay ? 17 * (0.8 + f.hayC * 0.45) : 5, kb = hay ? 5.4 : 1.4, word = null, cls = '';
      if (v.guard && facing) {
        if (hay) { dmg *= 0.45; kb *= 0.8; v.guard = false; v.charge = 0; this.setSt(v, 'stag', 0.9); word = 'GUARD BREAK!'; cls = 'gb'; }
        else { const tired = v.charge > 3; dmg *= tired ? 0.5 : 0.15; kb *= tired ? 0.8 : 0.3; f.cd += 0.12; if (tired && this.rnd() < 0.25) this.pop(v.x, v.z, 'TIRED ARMS!', 'gb'); }
      } else if (hay) { this.setSt(v, 'stag', 0.75); word = BX_WORDS[(this.rnd() * BX_WORDS.length) | 0]; cls = 'big'; }
      else {
        v.jabs.push(this.fightT); v.jabs = v.jabs.filter(t => this.fightT - t < 1.2);
        if (v.jabs.length >= 3) { v.jabs = []; this.setSt(v, 'stag', 0.5); word = 'COMBO!'; }
        else if (v.st === 'idle' || v.st === 'jab') this.setSt(v, 'hit', 0.14);
      }
      v.kx += ux * kb * kbm; v.kz += uz * kb * kbm;
      this.dmg(q, dmg * mult, p);
      if (word && v.alive) this.pop(v.x, v.z, word, cls);
    });
  }
  dmg(q, amt, by) { const v = q.f; if (!v.alive) return; v.hp -= amt; if (by && by !== q) { v.lastBy = by; v.lastByT = this.fightT; } if (v.hp <= 0) this.eliminate(q, 'ko'); }
  eliminate(p, how) {
    const f = p.f; if (!f.alive) return;
    f.alive = false; f.place = this.parts.filter(q => q.f.alive).length + 1; f.elimT = this.fightT; f.guard = false; f.hp = Math.max(0, f.hp);
    const by = f.lastBy && this.fightT - f.lastByT < 4 ? f.lastBy : null;
    f.koV = [f.kx, f.kz];
    if (how === 'out') { this.setSt(f, 'out'); f.vy = 4.2; } else { this.setSt(f, 'ko'); f.kx *= 0.3; f.kz *= 0.3; }
    f.fate = (how === 'out' ? 'Thrown out' : 'KO') + (by ? ' by ' + by.name : '');
    this.pop(f.x, f.z, how === 'out' ? 'RING OUT!' : 'K.O.!', 'ko');
    this.checkEnd();
  }
  checkEnd(force) {
    if (this.ended) return;
    const al = this.parts.filter(p => p.f.alive);
    if (!force && al.length > 1) return;
    this.ended = true; this.phase = 'end'; this.endT = 0; G.timeScale = 1;
    al.forEach(p => { this.setSt(p.f, 'win'); p.f.guard = false; p.f.fate = al.length === 1 ? '🏆 Last one standing' : 'Still standing at the bell'; });
    gameTimeout(() => !this.dead && this.ctx.finish(this.parts.map(p => ({ pid: p.id, val: p.f.alive ? 1000 + Math.max(0, Math.round(p.f.hp)) : +p.f.elimT.toFixed(2), tie: p.f.alive ? 0 : -p.f.place, att: p.f.fate })), 'desc'), 3800);
  }
  /* a bot (or a player asleep at the keys) */
  brain(p, b) {
    const f = p.f, s = b.s, T = this.fightT; if (f.st === 'stag') return;
    // see a punch coming? maybe put the gloves up
    this.parts.forEach(q => {
      if (q === p || !q.f.alive) return; const e = q.f; if (e.st !== 'wind' && e.st !== 'jab') return;
      const dx = f.x - e.x, dz = f.z - e.z, d = Math.hypot(dx, dz) || 1; if (d > 1.6 || (dx * Math.sin(e.yaw) + dz * Math.cos(e.yaw)) / d < 0.5) return;
      const key = q.id + e.st + Math.round((T - e.stT) * 10); if (b.seen.has(key)) return; b.seen.add(key); if (b.seen.size > 60) b.seen.clear();
      if (this.rnd() < s * (e.st === 'wind' ? 0.95 : 0.5)) { b.gAt = T + (0.3 - 0.22 * s) * this.rnd(); b.gUntil = b.gAt + 0.45 + this.rnd() * 0.4; }
    });
    const tg = f.tgt, d = tg ? Math.hypot(tg.f.x - f.x, tg.f.z - f.z) : 99, facing = tg ? (Math.sin(f.yaw) * (tg.f.x - f.x) + Math.cos(f.yaw) * (tg.f.z - f.z)) / (d || 1) : 0;
    if (b.gAt && T >= b.gAt && !f.guard) { this.act(p, 'gd'); b.gAt = 0; }
    if (b.plan) {
      if (f.charge >= BX_CHG + 0.05 && d < 1.15 && facing > 0.7) { this.act(p, 'gu'); b.plan = null; }
      else if (T > b.plan) { this.act(p, 'gu'); b.plan = null; }
      return;
    }
    if (f.guard && !b.gUntil) b.gUntil = T + 0.3 + this.rnd() * 0.4;
    if (f.guard && T >= b.gUntil) { b.gUntil = 0; this.act(p, 'gu'); return; }
    if (f.guard) return;
    if (tg && d < 2 && this.rnd() < (1 / 60) * (0.35 + 0.5 * s)) { b.plan = T + 1.6; this.act(p, 'gd'); return; }
    if (tg && f.cd <= 0 && f.st === 'idle' && d < 1.05 && facing > 0.8 && this.rnd() < (1 / 60) * (2 + 3.5 * s)) this.act(p, 'j');
  }
  /* ---------- shared effects ---------- */
  sendFx(m) { if (Net.online) this.ctx.send(Object.assign({ t: 'ex' }, m)); else this.msg(Object.assign({ t: 'ex' }, m)); }
  pop(x, z, w, c) { this.sendFx({ k: 'bw', x: +x.toFixed(2), z: +z.toFixed(2), w, c }); }
  showPop(x, z, w, c) {
    const v = this._v.set(x, BX.Y + 2.3, z).project(World.camera); if (v.z > 1) return;
    const el = document.createElement('div'); el.className = 'bxpop ' + (c || ''); el.textContent = w;
    el.style.left = ((v.x + 1) / 2 * innerWidth) + 'px'; el.style.top = ((1 - v.y) / 2 * innerHeight) + 'px'; el.style.setProperty('--r', ((Math.random() - 0.5) * 24).toFixed(0) + 'deg');
    this.barsEl.appendChild(el); setTimeout(() => el.remove(), 1100);
    if (c === 'ko') { Audio2.cheer(0.9); World.excite(1); World.whiteFlash(0.35); World.shake(0.55); World.vfx.sparks(x, BX.Y + 1.5, z, 70, [1, 0.9, 0.5], 6); if (w === 'RING OUT!') Audio2.ooh(); else if (Math.random() < 0.5) Audio2.say('Knockout!'); }
    else if (c === 'gb') { Audio2.clank(); World.excite(0.8); }
  }
  /* ---------- per-frame ---------- */
  update(dt) {
    this.t += dt; const ctx = this.ctx;
    World.boxRing.update(dt);
    if (this.phase === 'intro') { this.parts.forEach(p => this.anim(p, dt)); return; }
    if (this.phase === 'count') {
      this.cT += dt; this.parts.forEach(p => this.anim(p, dt)); this.camFight();
      const b = Math.floor(this.cT / 0.8);
      if (b > this.beeps && b <= 4) { this.beeps = b; if (b < 4) { Audio2.beep(false); TV.pop(String(4 - b), 'small', 600); } else { Audio2.bell ? Audio2.bell() : Audio2.beep(true); Audio2.say('Fight!'); TV.pop('FIGHT!', 'gold', 900); this.startFight(); } }
      return;
    }
    if (this.phase === 'fight') {
      this.fightT += dt;
      if (!this.sd && this.fightT >= BX.SD) { this.sd = true; TV.pop('SUDDEN DEATH!', 'red', 1800); Audio2.say('Sudden death'); World.excite(0.9); World.boxRing.danger(true); }
      const left = Math.max(0, BX.T - this.fightT); ctx.hud.clock(Math.floor(left / 60) + ':' + String(Math.floor(left % 60)).padStart(2, '0'));
      if (ctx.isHost()) {
        this.simulate(dt);
        // nobody human left in the ring: let the bots finish it quickly if bot turns are set to skip
        const humans = this.parts.some(p => !p.cpu && p.f.alive);
        if (!humans && !this.ended) { if (G.skipBots) G.timeScale = 5; ctx.setSkippable(true); }
      } else {
        const alive = this.parts.filter(p => p.f.alive).length;
        if (alive <= 1 && this.parts.some(p => p.f.st === 'win')) { this.phase = 'end'; this.endT = 0; }
      }
    } else if (this.phase === 'end') { this.endT += dt; ctx.hud.clock(null); ctx.setSkippable(false); }
    if (this.phys && this.phase !== 'intro') this.physTick(dt);
    // flying fighters (ring-outs) and network smoothing
    this.parts.forEach(p => {
      const f = p.f;
      if (ctx.isHost()) {
        if (f.st === 'out' && !f.landed) { f.vy -= 9.8 * dt; f.y += f.vy * dt; f.x += f.kx * dt; f.z += f.kz * dt; f.yaw += dt * 7; if (f.y <= -BX.Y + 0.12) { f.y = -BX.Y + 0.12; f.landed = true; f.kx = f.kz = 0; if (!f.rag) World.puff.burst(f.x, 0.05, f.z); Audio2.thud(); } }
        else if (f.st === 'ko') { f.x += f.kx * dt; f.z += f.kz * dt; f.kx *= Math.exp(-6 * dt); f.kz *= Math.exp(-6 * dt); }
      } else {
        const n = f.n, k = Math.min(1, dt * 12);
        f.x += (n.x - f.x) * k; f.z += (n.z - f.z) * k; f.y += (n.y - f.y) * k; f.yaw = bxTurn(f.yaw, n.yaw, 14 * dt);
      }
      // hits you can hear (and see) on every screen, worked out from the health dropping
      if (f.hp < f.hpSeen - 0.5) { const drop = f.hpSeen - f.hp; if (drop >= 9) { Audio2.thud(); World.puff.burst(f.x, BX.Y + f.y + 1.3, f.z, 0xffffff); World.vfx.sparks(f.x, BX.Y + f.y + 1.45, f.z, 26, [1, 0.95, 0.7], 4.5); World.shake(drop >= 14 ? 0.3 : 0.18); } else Audio2.punch ? Audio2.punch() : Audio2.tap(); if (ctx.isLocalHuman(p)) { const c = this.cards.get(p.id); c && c.flash(); } }
      f.hpSeen = f.hp;
      if (f.st === 'ko' && !f.stars) this.addStars(p);
      this.anim(p, dt);
    });
    this.updateHud(dt);
    if (this.phase === 'end') this.camWinner(); else this.camFight();
  }
  addStars(p) {
    const g = new THREE.Group(), S = MARK.stars || (MARK.stars = [keep(new THREE.MeshStandardMaterial({ color: 0xffd34d, emissive: 0x886600, roughness: 0.4 })), keep(new THREE.OctahedronGeometry(0.05))]), m = S[0], geo = S[1];
    for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(geo, m); const a = i / 5 * Math.PI * 2; s.position.set(Math.cos(a) * 0.26, 0, Math.sin(a) * 0.26); g.add(s); }
    World.scene.add(g); this.objs.push(g); p.f.stars = g;
  }
  anim(p, dt) {
    const f = p.f, a = p.ath, T = this.t, mine = !this.ctx.isHost() && this.ctx.isLocalHuman(p);
    if (f.rag) { this.starsAt(f, a, dt); return; }
    let st = f.st; const guard = mine ? f.predGuard && f.alive : f.guard;
    if (f.st !== f.vst) { const v = { jab: 'punch', hay: 'throw', hit: 'hit', ko: 'hit' }[f.st]; if (v && f.vst !== undefined) Audio2.effort && Audio2.effort(a, v); f.vst = f.st; }
    if (mine && f.pred > 0 && (st === 'idle' || st === 'hit')) st = 'jab';
    f.pred = Math.max(0, f.pred - dt);
    let P = a.tp, k = 14, yOff = 0;
    if (st === 'ko') { P = POSES.boxKO; k = 7; yOff = 0.1 * Math.min(1, f.stT * 3); }
    else if (st === 'out') { P = POSES.boxFly; k = 6; }
    else if (st === 'win') { P = POSES.cheer; k = 5; yOff = Math.abs(Math.sin(T * 6)) * 0.14; }
    else if (st === 'jab') { P = f.hand ? POSES.boxJabL : POSES.boxJabR; k = 26; }
    else if (st === 'wind') { P = POSES.boxWind; k = 16; }
    else if (st === 'hay') { P = POSES.boxHay; k = 22; }
    else if (st === 'stag') { copyPose(POSES.boxHit, P); P.side = Math.sin(T * 9 + f.ph) * 0.28; P.head += Math.sin(T * 13) * 0.25; k = 9; }
    else if (st === 'hit') { P = POSES.boxHit; k = 22; }
    else {
      copyPose(guard ? POSES.boxGuard : POSES.boxLow, P);
      f.ph += dt * (2 + Math.min(1.5, f.walk) * 6); const w = Math.sin(f.ph) * Math.min(1, f.walk + 0.25);
      P.thL += 0.35 * w; P.thR -= 0.35 * w; P.knL += 0.3 * Math.max(0, w); P.knR += 0.3 * Math.max(0, -w); P.rootY += Math.abs(Math.sin(f.ph)) * 0.025;
    }
    const charged = (this.ctx.isLocalHuman(p) && f.gStart ? (performance.now() - f.gStart) / 1000 >= BX_CHG : guard && (f.charged || f.charge >= BX_CHG));
    if (charged && guard && st === 'idle') { P.twist += Math.sin(T * 55) * 0.05; }
    a.blendTo(P, dt, k);
    const glow = charged && guard ? 0.55 + 0.45 * Math.sin(T * 18) : 0;
    if (f._glow !== glow) { f._glow = glow; f.gmat.emissive.setRGB(glow, glow * 0.3, 0); }
    a.face(f.yaw);
    a.g.position.set(f.x, BX.Y + f.y + yOff, f.z);
    this.starsAt(f, a, dt);
  }
  starsAt(f, a, dt) {
    if (f.stars) { const hp = a.headG.getWorldPosition(this._v); f.stars.position.set(hp.x, hp.y + 0.25, hp.z); f.stars.rotation.y += dt * 4; }
  }
  updateHud(dt) {
    const W = innerWidth, H = innerHeight, cam = World.camera;
    this.parts.forEach(p => {
      const f = p.f, el = p.bxEl; if (!el) return;
      if (!f.alive && f.st !== 'win') { if (el.style.display !== 'none') el.style.display = 'none'; return; }
      const v = this._v.set(f.x, BX.Y + f.y + 2.0, f.z).project(cam); if (v.z > 1) { if (el.style.display !== 'none') el.style.display = 'none'; return; }
      if (el.style.display) el.style.display = '';
      const x = Math.round((v.x + 1) / 2 * W), y = Math.round((1 - v.y) / 2 * H); if (x !== el._x || y !== el._y) { el._x = x; el._y = y; el.style.transform = `translate(${x}px,${y}px)`; }
      const w = Math.max(0, Math.round(f.hp)); if (el._w !== w) { el._w = w; el.firstChild.style.width = w + '%'; el.classList.toggle('low', w < 30); }
    });
    this.cards.forEach((c, id) => {
      const p = this.part(id), f = p.f; c.speed(Math.max(0, Math.round(f.hp)) + ' HP');
      const held = f.gStart ? (performance.now() - f.gStart) / 1000 : 0;
      if (!f.alive) { c.bar(null); c.status(f.st === 'win' ? '<b>CHAMPION!</b>' : f.st === 'out' ? '<b style="color:#ff7070">THROWN OUT!</b>' : '<b style="color:#ff7070">KNOCKED OUT</b>'); }
      else if (f.st === 'win') { c.bar(null); c.status('<b>LAST ONE STANDING!</b>'); }
      else if (held > 0 && this.phase === 'fight') { c.bar(held / BX_CHG); c.status(held > 3 ? '<b style="color:#ff7070">Arms tired!</b> your guard is weakening' : held >= BX_CHG ? '<b style="color:#ffb020">LET GO for a HAYMAKER!</b>' : 'Guarding… keep holding to charge'); }
      else { c.bar(null); c.status(this.phase === 'fight' ? (this.sd ? '<b style="color:#ff7070">SUDDEN DEATH</b> · double damage' : 'Jab, block, knock them out!') : 'Get ready…'); }
    });
    if ((this.t * 5 | 0) !== this._sideT) {
      this._sideT = this.t * 5 | 0;
      const rows = this.parts.slice().sort((a, b) => (b.f.alive - a.f.alive) || (a.f.alive ? b.f.hp - a.f.hp : a.f.place - b.f.place));
      this.ctx.hud.side(rows.map(p => ({ color: p.color, name: p.name, val: p.f.alive || p.f.st === 'win' ? Math.max(0, Math.round(p.f.hp)) + ' HP' : p.f.st === 'out' ? 'OUT' : 'KO', act: this.ctx.isLocalHuman(p) })));
    }
  }
  camFight(snap) {
    const al = this.parts.filter(p => p.f.alive), L = al.length ? al : this.parts;
    let cx = 0, cz = 0; L.forEach(p => { cx += p.f.x; cz += p.f.z; }); cx = BX.x + (cx / L.length - BX.x) * 0.6; cz = BX.z + (cz / L.length - BX.z) * 0.6;
    let sp = 0; L.forEach(p => { sp = Math.max(sp, Math.hypot(p.f.x - cx, p.f.z - cz)); });
    const dist = 4.6 + sp * 1.45;
    World.camTo(C3(cx + dist * 0.3, BX.Y + 2.4 + dist * 0.45, cz + dist), C3(cx, BX.Y + 0.75, cz), snap ? 10 : 2.4, 48);
  }
  camWinner() {
    const w = this.parts.find(p => p.f.st === 'win'); if (!w) { this.camFight(); return; }
    const a = 0.4 + this.endT * 0.35, f = w.f;
    World.camTo(C3(f.x + Math.sin(a) * 3.2, BX.Y + 1.7, f.z + Math.cos(a) * 3.2), C3(f.x, BX.Y + 1.3, f.z), 2, 40);
  }
  /* ---------- network: the host's snapshot of every fighter ---------- */
  packState() {
    if (!this.ctx.isHost() || this.phase === 'intro' || this.phase === 'count') return {};
    const d = {};
    this.parts.forEach(p => { const f = p.f; d[p.id] = [+f.x.toFixed(2), +f.z.toFixed(2), +f.yaw.toFixed(2), Math.max(0, Math.round(f.hp)), BX_ST.indexOf(f.st), (f.guard ? 1 : 0) | (f.guard && f.charge >= BX_CHG ? 2 : 0) | (f.hand << 2), +f.y.toFixed(2), f.place]; });
    return d;
  }
  applyState(id, a) {
    if (this.ctx.isHost()) return; const p = this.part(id); if (!p) return; const f = p.f;
    if (this.phase === 'intro' || this.phase === 'count') this.startFight();
    const now = performance.now(); if (f.pt) { const d = (now - f.pt) / 1000; if (d > 0.03 && d < 0.6) { f.gvx = (a[0] - f.n.x) / d; f.gvz = (a[1] - f.n.z) / d; } } f.pt = now;
    f.n.x = a[0]; f.n.z = a[1]; f.n.yaw = a[2]; f.n.y = a[6]; f.hp = a[3];
    const st = BX_ST[a[4]] || 'idle'; if (st !== f.st) { f.st = st; f.stT = 0; }
    f.guard = !!(a[5] & 1); f.charged = !!(a[5] & 2); f.hand = (a[5] >> 2) & 1; f.place = a[7]; f.alive = a[7] === 0 && st !== 'ko' && st !== 'out';
  }
  photoInfo() { return null; }
  replay() { return false; }
  dispose() {
    this.dead = true; G.timeScale = 1;
    if (this.phys) { try { this.phys.dispose(); } catch (e) { console.warn(e); } this.phys = null; }
    this.cards.forEach(c => c.remove()); if (this.barsEl) this.barsEl.remove();
    this.gloves.forEach(gl => { if (gl.parent) gl.parent.remove(gl); }); this.parts.forEach(p => { p.ath.g.rotation.set(0, 0, 0); p.ath.g.position.y = 0; p.ath.setPose(POSES.stand); });
    this.objs.forEach(o => { World.scene.remove(o); evFree(o); });
    World.boxRing.danger(false);
  }
}

/* ---------- registry ---------- */
const bxFmt = v => v >= 1000 ? 'Standing · ' + Math.round(v - 1000) + ' HP' : 'Lasted ' + v.toFixed(1) + ' s';
EVENTS.boxing = {
  name: 'Boxing', icon: '🥊', desc: 'Everyone in the ring at once! TAP to jab, hold ACTION to guard, let go when your gloves glow for a haymaker. Last one standing wins.',
  make: (p, s, c) => new BoxEv(p, s, c), order: 'desc', unit: '', fmt: bxFmt,
  tv: { cols: [{ h: 'FATE', cls: 'num', w: 170 }, { h: 'RESULT', cls: 'tot', w: 120 }, { h: 'PTS', cls: 'num', w: 40 }], cells: r => [r.att || '', r.val != null ? bxFmt(r.val) : r.note, r.pts || 0] }
};
PROGRAMS.grand.ev.push('boxing'); PROGRAMS.grand.name = 'Grand Games - all 19 events'; PROGRAMS.grand.desc = 'Everything, from the 100 m to a boxing finale. Points per event, champions crowned at the end.';
