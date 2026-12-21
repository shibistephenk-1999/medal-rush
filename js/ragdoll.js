'use strict';
/* ============================================================
   RAGDOLLS (Jolt Physics, https://github.com/jrouwe/JoltPhysics.js, MIT)
   Jolt is a WebAssembly physics engine, about 600 KB compressed. It is only
   downloaded when an event asks for it, so the menu and the other events
   never pay for it. If it can't load (offline, old browser), events keep
   their canned animations.
   A ragdoll is built from an athlete's pose at the moment it is created:
   every bone gets a capsule or box lined up with it, so each physics body's
   rotation is that bone's world rotation and can be written straight back.
   ============================================================ */
const Rag = (() => {
  const URL = 'https://cdn.jsdelivr.net/npm/jolt-physics@1.1.2/dist/jolt-physics.wasm.js';
  let loading = null, J = null;
  const load = () => loading || (loading = new Promise((res, rej) => {
    const to = setTimeout(() => rej(new Error('jolt timeout')), 20000);
    import(URL).then(m => m.default()).then(mod => { clearTimeout(to); J = mod; res(mod); }, e => { clearTimeout(to); loading = null; rej(e); });
  }));
  const L = { STATIC: 0, FLY: 1, KO: 2, ROPE: 3, KIN: 4 };
  const D = Math.PI / 180;
  // bone table: group, parent part, shape, centre (in the bone's own space), twist axis, limits (twist, normal cone, plane cone)
  const parts = a => [
    { g: a.pelvis, p: -1, s: ['box', 0.14, 0.09, 0.1], c: [0, -0.02, 0], up: 1, lim: [0, 0, 0] },
    { g: a.spine, p: 0, s: ['box', 0.15, 0.24, 0.1], c: [0, 0.27, 0], up: 1, lim: [15, 25, 25] },
    { g: a.headG, p: 1, s: ['sph', 0.12], c: [0, 0.12, 0], up: 1, lim: [40, 35, 35] },
    { g: a.aL.sh, p: 1, s: ['cap', 0.1, 0.05], c: [0, -0.145, 0], up: -1, lim: [50, 80, 80] },
    { g: a.aL.el, p: 3, s: ['cap', 0.1, 0.05], c: [0, -0.15, 0], up: -1, lim: [15, 5, 75] },
    { g: a.aR.sh, p: 1, s: ['cap', 0.1, 0.05], c: [0, -0.145, 0], up: -1, lim: [50, 80, 80] },
    { g: a.aR.el, p: 5, s: ['cap', 0.1, 0.05], c: [0, -0.15, 0], up: -1, lim: [15, 5, 75] },
    { g: a.lL.hp, p: 0, s: ['cap', 0.15, 0.07], c: [0, -0.22, 0], up: -1, lim: [25, 45, 45] },
    { g: a.lL.kn, p: 7, s: ['cap', 0.15, 0.06], c: [0, -0.24, 0], up: -1, lim: [5, 5, 70] },
    { g: a.lR.hp, p: 0, s: ['cap', 0.15, 0.07], c: [0, -0.22, 0], up: -1, lim: [25, 45, 45] },
    { g: a.lR.kn, p: 9, s: ['cap', 0.15, 0.06], c: [0, -0.24, 0], up: -1, lim: [5, 5, 70] }
  ];
  // Jolt hands back BodyIDs in a shared temporary: keep our own copy of any ID we store
  const keep = id => new J.BodyID(id.GetIndexAndSequenceNumber());
  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

  class World {
    constructor() {
      const objF = new J.ObjectLayerPairFilterTable(5);
      [[L.STATIC, L.FLY], [L.STATIC, L.KO], [L.FLY, L.FLY], [L.FLY, L.KO], [L.KO, L.KO], [L.ROPE, L.KO], [L.KIN, L.FLY], [L.KIN, L.KO]].forEach(([a, b]) => objF.EnableCollision(a, b));
      const bp0 = new J.BroadPhaseLayer(0), bp1 = new J.BroadPhaseLayer(1), bpi = new J.BroadPhaseLayerInterfaceTable(5, 2);
      [L.STATIC, L.ROPE].forEach(l => bpi.MapObjectToBroadPhaseLayer(l, bp0)); [L.FLY, L.KO, L.KIN].forEach(l => bpi.MapObjectToBroadPhaseLayer(l, bp1));
      J.destroy(bp0); J.destroy(bp1);
      const st = new J.JoltSettings();
      st.mMaxWorkerThreads = 1;
      st.mObjectLayerPairFilter = objF; st.mBroadPhaseLayerInterface = bpi;
      st.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(bpi, 2, objF, 5);
      this.jolt = new J.JoltInterface(st); J.destroy(st);
      this.sys = this.jolt.GetPhysicsSystem(); this.bi = this.sys.GetBodyInterface();
      this.bodies = []; this.rags = []; this.kins = new Map(); this.group = 1; this.acc = 0;
    }
    body(shape, x, y, z, motion, layer, q) {
      const p = new J.RVec3(x, y, z), r = q ? new J.Quat(q.x, q.y, q.z, q.w) : new J.Quat(0, 0, 0, 1);
      const cs = new J.BodyCreationSettings(shape, p, r, motion, layer); J.destroy(p); J.destroy(r);
      cs.mFriction = 0.8; cs.mRestitution = 0.15;
      const b = this.bi.CreateBody(cs); J.destroy(cs);
      this.bi.AddBody(b.GetID(), motion === J.EMotionType_Static ? J.EActivation_DontActivate : J.EActivation_Activate);
      return keep(b.GetID());
    }
    box(x, y, z, hx, hy, hz, layer = L.STATIC) {
      const he = new J.Vec3(hx, hy, hz), sh = new J.BoxShape(he, Math.min(0.05, hx, hy, hz) * 0.9, null); J.destroy(he);
      this.bodies.push(this.body(sh, x, y, z, J.EMotionType_Static, layer));
    }
    /* a moving solid the ragdolls bump into (a fighter who is still standing) */
    kin(key, x, y, z, dt, shape) {
      let id = this.kins.get(key);
      if (!id) { id = this.body(shape ? shape() : new J.CapsuleShape(0.45, 0.3), x, y, z, J.EMotionType_Kinematic, L.KIN); this.kins.set(key, id); return; }
      const p = new J.RVec3(x, y, z), r = new J.Quat(0, 0, 0, 1); this.bi.MoveKinematic(id, p, r, dt); J.destroy(p); J.destroy(r);
    }
    sphere(r) { return new J.SphereShape(r); }
    /* a convex shape around a set of points (pins and other props), mass from density */
    hull(pts, density, radius = 0.005) {
      const hs = new J.ConvexHullShapeSettings();
      pts.forEach(q => { const v = new J.Vec3(q[0], q[1], q[2]); hs.mPoints.push_back(v); J.destroy(v); });
      hs.mMaxConvexRadius = radius; hs.mDensity = density;
      const res = hs.Create(); if (res.HasError()) throw new Error('hull failed');
      const sh = res.Get(); sh.AddRef(); J.destroy(hs); (this.shapes || (this.shapes = [])).push(sh); return sh;
    }
    /* a loose prop: collides with the floor, other props and moving solids */
    dynamic(shape, x, y, z, o = {}) {
      const p = new J.RVec3(x, y, z), r = new J.Quat(0, 0, 0, 1);
      const cs = new J.BodyCreationSettings(shape, p, r, J.EMotionType_Dynamic, L.FLY); J.destroy(p); J.destroy(r);
      cs.mFriction = o.friction ?? 0.5; cs.mRestitution = o.bounce ?? 0.3; cs.mLinearDamping = o.damp ?? 0.05; cs.mAngularDamping = o.adamp ?? 0.1;
      cs.mMotionQuality = J.EMotionQuality_LinearCast;
      const b = this.bi.CreateBody(cs); J.destroy(cs);
      const id = keep(b.GetID()); this.bi.AddBody(id, J.EActivation_Activate);
      (this.dyn || (this.dyn = [])).push(id); return id;
    }
    /* put a prop somewhere, at rest (q = THREE quaternion or nothing for upright); off = take it out of the world */
    place(id, x, y, z, q, off) {
      if (off) { if (this.bi.IsAdded(id)) this.bi.RemoveBody(id); return; }
      const p = new J.RVec3(x, y, z), r = q ? new J.Quat(q.x, q.y, q.z, q.w) : new J.Quat(0, 0, 0, 1), zero = new J.Vec3(0, 0, 0);
      if (!this.bi.IsAdded(id)) this.bi.AddBody(id, J.EActivation_Activate);
      this.bi.SetPositionAndRotation(id, p, r, J.EActivation_Activate); this.bi.SetLinearAndAngularVelocity(id, zero, zero);
      J.destroy(p); J.destroy(r); J.destroy(zero);
    }
    added(id) { return this.bi.IsAdded(id); }
    read(id, pos, quat) {
      const p = this.bi.GetPosition(id); pos.set(p.GetX(), p.GetY(), p.GetZ());
      if (quat) { const q = this.bi.GetRotation(id); quat.set(q.GetX(), q.GetY(), q.GetZ(), q.GetW()); }
    }
    /* linear and angular speed of a prop */
    speed(id) { const v = this.bi.GetLinearVelocity(id), w = this.bi.GetAngularVelocity(id); return [Math.hypot(v.GetX(), v.GetY(), v.GetZ()), Math.hypot(w.GetX(), w.GetY(), w.GetZ())]; }
    stepFixed(h, n = 1) { this.jolt.Step(h, n); }
    unkin(key) { const id = this.kins.get(key); if (!id) return; this.bi.RemoveBody(id); this.bi.DestroyBody(id); J.destroy(id); this.kins.delete(key); }
    /* turn an athlete into a ragdoll, keeping its current pose; vel = [x, y, z] push, spin = how wild */
    spawn(ath, vel, spin = 4, flying = false, hitDir) {
      const P = parts(ath), sc = ath.body.scale.x, n = P.length;
      ath.g.updateMatrixWorld(true);
      const save = P.map(pt => pt.g.quaternion.clone());
      const pelvisPos = ath.pelvis.position.clone(), bodyRot = ath.body.quaternion.clone(), gPos = ath.g.position.clone(), gRot = ath.g.quaternion.clone();
      const skel = new J.Skeleton();
      P.forEach((pt, i) => { const s = 'B' + i; const js = new J.JPHString(s, s.length); skel.AddJoint(js, pt.p); J.destroy(js); });
      const rs = new J.RagdollSettings(); rs.mSkeleton = skel; rs.mParts.resize(n);
      P.forEach((pt, i) => {
        const part = rs.mParts.at(i), wq = pt.g.getWorldQuaternion(new THREE.Quaternion()), wp = pt.g.getWorldPosition(new THREE.Vector3());
        pt.wq = wq;
        const c = _v.set(pt.c[0] * sc, pt.c[1] * sc, pt.c[2] * sc).applyQuaternion(wq).add(wp);
        let shape;
        if (pt.s[0] === 'box') { const he = new J.Vec3(pt.s[1] * sc, pt.s[2] * sc, pt.s[3] * sc); shape = new J.BoxShape(he, 0.04 * sc, null); J.destroy(he); }
        else if (pt.s[0] === 'sph') shape = new J.SphereShape(pt.s[1] * sc);
        else shape = new J.CapsuleShape(pt.s[1] * sc, pt.s[2] * sc);
        part.SetShape(shape);
        const pp = new J.RVec3(c.x, c.y, c.z), pq = new J.Quat(wq.x, wq.y, wq.z, wq.w);
        part.mPosition = pp; part.mRotation = pq; J.destroy(pp); J.destroy(pq);
        part.mMotionType = J.EMotionType_Dynamic; part.mObjectLayer = flying ? L.FLY : L.KO;
        part.mFriction = 0.9; part.mRestitution = 0.2; part.mLinearDamping = 0.25; part.mAngularDamping = 0.7;
        if (i > 0) {
          const cn = new J.SwingTwistConstraintSettings();
          const jp = new J.RVec3(wp.x, wp.y, wp.z); cn.mPosition1 = jp; cn.mPosition2 = jp; J.destroy(jp);
          const tw = _v2.set(0, pt.up, 0).applyQuaternion(wq), pl = new THREE.Vector3(0, 0, 1).applyQuaternion(wq);
          const ta = new J.Vec3(tw.x, tw.y, tw.z), pa = new J.Vec3(pl.x, pl.y, pl.z);
          cn.mTwistAxis1 = ta; cn.mTwistAxis2 = ta; cn.mPlaneAxis1 = pa; cn.mPlaneAxis2 = pa; J.destroy(ta); J.destroy(pa);
          cn.mTwistMinAngle = -pt.lim[0] * D; cn.mTwistMaxAngle = pt.lim[0] * D; cn.mNormalHalfConeAngle = pt.lim[1] * D; cn.mPlaneHalfConeAngle = pt.lim[2] * D;
          part.mToParent = cn;
        }
      });
      rs.Stabilize(); rs.DisableParentChildCollisions();
      const rag = rs.CreateRagdoll(this.group++, 0, this.sys);
      rag.AddToPhysicsSystem(J.EActivation_Activate);
      const ids = []; for (let i = 0; i < n; i++) ids.push(keep(rag.GetBodyID(i)));
      // shove: everything gets the hit's push; head and chest a bit more, so they fold over backwards
      ids.forEach((id, i) => {
        const extra = (i === 1 || i === 2) && hitDir ? 1.8 : 0;
        const lv = new J.Vec3(vel[0] + (hitDir ? hitDir[0] * extra : 0) + (Math.random() - 0.5) * 0.6, vel[1] + Math.random() * 0.5, vel[2] + (hitDir ? hitDir[1] * extra : 0) + (Math.random() - 0.5) * 0.6);
        const av = new J.Vec3((Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin);
        this.bi.SetLinearVelocity(id, lv); this.bi.SetAngularVelocity(id, av); J.destroy(lv); J.destroy(av);
      });
      // the athlete now hangs off the physics: root at the origin, bones written each frame
      ath.g.position.set(0, 0, 0); ath.g.quaternion.identity(); ath.body.quaternion.identity();
      const r = { ath, rag, ids, P, sc, save, pelvisPos, bodyRot, gPos, gRot };
      this.rags.push(r); this.sync(r);
      return r;
    }
    step(dt) {
      this.acc = Math.min(this.acc + dt, 0.1);
      const h = 1 / 60; let n = 0; while (this.acc >= h && n < 4) { this.acc -= h; n++; }
      if (n) this.jolt.Step(h * n, n);
      this.rags.forEach(r => this.sync(r));
    }
    sync(r) {
      const { P, ids, ath, sc } = r, bi = this.bi;
      P.forEach((pt, i) => {
        const q = bi.GetRotation(ids[i]); pt.wq.set(q.GetX(), q.GetY(), q.GetZ(), q.GetW());
        if (i === 0) {
          const p = bi.GetPosition(ids[0]);
          _v.set(pt.c[0] * sc, pt.c[1] * sc, pt.c[2] * sc).applyQuaternion(pt.wq);
          ath.pelvis.position.set((p.GetX() - _v.x) / sc, (p.GetY() - _v.y) / sc, (p.GetZ() - _v.z) / sc);
          ath.pelvis.quaternion.copy(pt.wq);
        } else {
          // parent world rotation; the chest between spine and head/shoulders never rotates
          _q.copy(P[pt.p].wq).invert(); pt.g.quaternion.copy(_q.multiply(pt.wq));
        }
      });
    }
    /* where a ragdoll's pelvis is now (for cameras and effects) */
    pos(r, out) { const p = this.bi.GetPosition(r.ids[0]); return out.set(p.GetX(), p.GetY(), p.GetZ()); }
    unspawn(r) {
      const { ath, P } = r;
      r.rag.RemoveFromPhysicsSystem(); J.destroy(r.rag); r.ids.forEach(id => J.destroy(id));
      P.forEach((pt, i) => pt.g.quaternion.copy(r.save[i]));
      ath.pelvis.position.copy(r.pelvisPos); ath.pelvis.quaternion.identity(); ath.body.quaternion.copy(r.bodyRot);
      ath.g.position.copy(r.gPos); ath.g.quaternion.copy(r.gRot);
      this.rags = this.rags.filter(x => x !== r);
    }
    dispose() {
      this.rags.slice().forEach(r => this.unspawn(r));
      [...this.kins.keys()].forEach(k => this.unkin(k));
      (this.dyn || []).forEach(id => { if (this.bi.IsAdded(id)) this.bi.RemoveBody(id); this.bi.DestroyBody(id); J.destroy(id); });
      (this.shapes || []).forEach(sh => sh.Release());
      this.bodies.forEach(id => { this.bi.RemoveBody(id); this.bi.DestroyBody(id); J.destroy(id); });
      J.destroy(this.jolt); this.jolt = null;
    }
  }
  return { load, ready: () => !!J, make: () => new World(), L };
})();
