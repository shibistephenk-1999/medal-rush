'use strict';
/* ============================================================
   REAL BODIES: the athletes wear rigged 3D bodies made with
   MakeHuman (MPFB for Blender; every asset CC0, see
   assets/models/LICENSE.txt): three builds for men and for women
   (sprinter, power, tall and lean) and hair styles that are fitted
   onto whichever body wears them.
   The game's own skeleton (Athlete: pelvis, spine, arms, legs)
   still does all the posing, ragdolls and online sync; every frame
   its joint rotations are copied onto the model's bones. Kit colours
   are painted on in the shader, and springs add jiggle to hair and
   soft tissue plus a little head lag.
   ============================================================ */
/* Athletes in kit are scanned Microsoft Rocketbox avatars (MIT; assets/models/rb): the men are the blue-vest runner
   with three heads and the women the two-piece sprinter, recoloured to the team by a kit mask. Officials in suits
   still use the MakeHuman bodies. */
const AthModels = (() => {
  const RBX = {};                     // 'm' | 'f' -> Rocketbox textures and skin averages
  const T = {};                       // 'm0'..'m2' | 'f0'..'f2' -> prepared body template
  const HR = {};                      // 'm' | 'f' -> hair styles: { names, meshes, J, avg }
  const live = new Set();             // athletes waiting for, or wearing, a body
  let ready = false, failed = false;
  const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
  const _v = V(), _v2 = V(), _q = Q(), _q2 = Q(), _m = new THREE.Matrix4(), _s = V();
  const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _cs = new THREE.Sphere(); let frameN = 0, slotN = 0;

  /* ---------- template preparation (once per body type) ---------- */
  function prep(gltf, fem, rb) {
    const scene = gltf.scene; scene.updateMatrixWorld(true);
    scene.traverse(o => { if (o.isMesh) World.share(o.geometry, o.material, o.material.map); });   // every athlete reuses these
    const meshes = {}; scene.traverse(o => { if (o.isSkinnedMesh) meshes[o.name] = o; });
    const body = rb ? meshes.Body : Object.values(meshes).find(m => m.material && m.material.name === 'Skin');
    const bones = {}; body.skeleton.bones.forEach(b => bones[b.name] = b);
    const wp = n => bones[n].getWorldPosition(V());
    const J = {}; ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'upperarm_l', 'lowerarm_l', 'hand_l', 'upperarm_r', 'lowerarm_r', 'hand_r', 'clavicle_l', 'clavicle_r'].forEach(n => J[n] = wp(n));
    // which way is the model facing? (eyes are at the front)
    let front;
    if (rb) { const e = bones['Bip01 REye'] || bones['Bip01 LEye']; front = e && e.getWorldPosition(V()).z < J.Head.z ? -1 : 1; }
    else { const eyes = Object.values(meshes).find(m => m.material.name === 'Eyes');
      eyes.geometry.computeBoundingBox(); front = eyes.geometry.boundingBox.getCenter(V()).z > J.Head.z ? 1 : -1; }
    // model left = the game's +x side when facing +z
    const L = (J.upperarm_l.x * front > 0) ? 'l' : 'r', R = L === 'l' ? 'r' : 'l';
    body.geometry.computeBoundingBox(); const H = body.geometry.boundingBox.max.y;
    // bounds for frustum culling: a sphere round the feet that holds the body in any pose or tilt (arms up, pitched over)
    const bs = new THREE.Sphere(V(), H * 1.35); Object.values(meshes).forEach(m => m.geometry.boundingSphere = bs.clone());
    // meshes bound to the same bones as the body can share its skeleton (one bone update and upload per athlete, not per mesh)
    const near = (a, b) => a.elements.every((x, i) => Math.abs(x - b.elements[i]) < 1e-5), bs0 = body.skeleton;
    const share = new Set(Object.keys(meshes).filter(k => { const s = meshes[k].skeleton; return meshes[k] !== body && s.bones.length === bs0.bones.length &&
      s.bones.every((b, i) => b === bs0.bones[i]) && s.boneInverses.every((m, i) => near(m, bs0.boneInverses[i])) && near(meshes[k].bindMatrix, body.bindMatrix); }));
    paintMasks(body.geometry, J, L, R, front, H, fem);
    // second UV map from the build: on the body, 1 where a garment covers it; on the kit, distance to its edge
    const uv2to = (geo, name, k) => { const a = geo.attributes.uv2; if (!a) return; const n = a.count, d = new Float32Array(n * k);
      for (let i = 0; i < n; i++) { d[i * k] = a.getX(i); if (k > 1) d[i * k + 1] = a.getY(i); } geo.deleteAttribute('uv2'); geo.setAttribute(name, new THREE.BufferAttribute(d, k)); };
    uv2to(body.geometry, 'aCover', 1);
    if (!body.geometry.attributes.aCover) body.geometry.setAttribute('aCover', new THREE.BufferAttribute(new Float32Array(body.geometry.attributes.position.count), 1));
    ['KitTop', 'KitBottom'].forEach(k => { if (meshes[k]) { uv2to(meshes[k].geometry, 'aEdge', 2); paintMasks(meshes[k].geometry, J, L, R, front, H, fem); } });
    const hipY = (J.thigh_l.y + J.thigh_r.y) / 2, kneeY = (J.calf_l.y + J.calf_r.y) / 2, ankY = (J.foot_l.y + J.foot_r.y) / 2;
    const shX = Math.abs(J.upperarm_l.x), armpitY = J.upperarm_l.y - 0.09;
    const kitLines = { z: null,
      y: new THREE.Vector4(ankY + 0.035, kneeY + (hipY - kneeY) * 0.5, J.spine_01.y + 0.02, J.neck_01.y - 0.02),   // shoe top, shorts hem, waistband, neck base
      x: new THREE.Vector4(0.055, shX * 0.62, armpitY, shX * 0.55 + Math.abs(J.hand_l.x) * 0.45)                 // strap inner, strap outer, armpit height, sleeve end (suits)
    };
    Object.values(meshes).forEach(m => { if (m !== body && !/^Kit/.test(m.name)) jiggleWeights(m.geometry, J, front, rb && /^Head/.test(m.name) ? 'Eye' : m.name); });
    // bib spots on the chest (front) and back
    const pos = body.geometry.attributes.position, bibY = J.spine_01.y + (J.spine_03.y - J.spine_01.y) * 0.62;
    let fz = -1e9, bz = 1e9;
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i) * front; if (Math.abs(x) < 0.035 && Math.abs(y - bibY) < 0.02) { fz = Math.max(fz, z); bz = Math.min(bz, z); } }
    // headband: around the forehead, sized to the head
    const hp = rb ? meshes.Head0.geometry.attributes.position : pos;
    let top = J.Head.y; for (let i = 0; i < hp.count; i++) if (Math.abs(hp.getX(i)) < 0.03 && Math.abs(hp.getZ(i) - J.Head.z) < 0.06) top = Math.max(top, hp.getY(i));
    const bandY = J.Head.y + (top - J.Head.y) * 0.66; let bx = 0, zf = -1e9, zb = 1e9;
    for (let i = 0; i < hp.count; i++) { const y = hp.getY(i); if (Math.abs(y - bandY) < 0.012 && Math.abs(hp.getZ(i) - J.Head.z) < 0.15) { bx = Math.max(bx, Math.abs(hp.getX(i))); zf = Math.max(zf, hp.getZ(i) * front); zb = Math.min(zb, hp.getZ(i) * front); } }
    const band = { y: bandY - J.Head.y, z: (zf + zb) / 2 - J.Head.z * front, rx: bx + 0.006, rz: (zf - zb) / 2 + 0.006 };
    // how much of the chest's movement the bib should share (it sits on the chest, between and below the soft tissue)
    const jg = body.geometry.attributes.aJig; let bibW = 0;
    for (let i = 0; i < pos.count; i++) { const z = pos.getZ(i) * front; if (z > 0 && Math.abs(pos.getX(i)) < 0.07 && Math.abs(pos.getY(i) - bibY) < 0.05) bibW = Math.max(bibW, jg.getX(i)); }
    // sports bra: its lower band sits just under the chest tissue; briefs: crotch height for the high-cut leg line
    let under = 9, crotch = 9;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i) * front;
      if (z > 0 && jg.getX(i) > 0.04 && Math.abs(x) < 0.2 && y > J.spine_01.y) under = Math.min(under, y);
      if (Math.abs(x) < 0.012 && y > kneeY && y < hipY) crotch = Math.min(crotch, y);   // lowest point of the body between the legs
    }
    if (under > 8) under = J.spine_02.y + 0.02;
    if (crotch > 8) crotch = hipY - 0.1;
    kitLines.z = new THREE.Vector4(under - 0.012, hipY + 0.075, crotch - 0.012, hipY + 0.035);   // bra band, briefs waist, crotch, leg cut at the side
    // hip number: on the side of the hip, just under the waistband
    const hy = hipY + 0.02; let hx = 0, hz = 0, hn = 0;
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); if (Math.abs(y - hy) < 0.015 && pos.getX(i) > hx - 0.005) { const x = pos.getX(i); if (x > hx) { hx = x; } } }
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i), x = pos.getX(i); if (Math.abs(y - hy) < 0.015 && x > hx - 0.012) { hz += pos.getZ(i) * front; hn++; } }
    const hip = { x: hx + 0.004, y: hy, z: hn ? hz / hn : J.pelvis.z * front };
    const avg = {}; Object.entries(meshes).forEach(([k, m]) => { if (m !== body && m.material.map) avg[k] = avgColor(m.material.map, false); });
    const boneIx = {}; body.skeleton.bones.forEach((b, i) => boneIx[b.name] = i);
    return { scene, meshes, body, J, L, R, front, H, kitLines, band, fem, hip, rb: !!rb, bibW: 0, bib: { y: bibY, f: fz, b: bz }, skinAvg: avgColor(body.material.map, true), avg, boneIx, hairFit: {}, bs, share };
  }
  /* hair styles come in one file per sex, made on one reference body. Each style is fitted to a body once: moved and
     scaled from the reference head to this body's head, then bound to this body's skeleton in dress(). */
  function prepHair(gltf) {
    const scene = gltf.scene; scene.updateMatrixWorld(true);
    const meshes = {}; scene.traverse(o => { if (o.isSkinnedMesh) meshes[o.name] = o; });
    const any = Object.values(meshes)[0], bones = {}; any.skeleton.bones.forEach(b => bones[b.name] = b);
    const J = { Head: bones.Head.getWorldPosition(V()), neck_01: bones.neck_01.getWorldPosition(V()) };
    const avg = {}; Object.entries(meshes).forEach(([k, m]) => avg[k] = avgColor(m.material.map, false));
    return { names: Object.keys(meshes).sort(), meshes, J, avg };
  }
  function fitHair(t, hr, name) {
    if (t.hairFit[name]) return t.hairFit[name];
    const src = hr.meshes[name], geo = src.geometry.clone(), P = geo.attributes.position;
    const s = t.J.Head.distanceTo(t.J.neck_01) / hr.J.Head.distanceTo(hr.J.neck_01), a = hr.J.Head, b = t.J.Head;
    for (let i = 0; i < P.count; i++) P.setXYZ(i, (P.getX(i) - a.x) * s + b.x, (P.getY(i) - a.y) * s + b.y, (P.getZ(i) - a.z) * s + b.z);
    P.needsUpdate = true; geo.boundingSphere = t.bs.clone();
    // bone indices: the style's own bone list -> this body's skeleton, so the hair can share it
    const nm = src.skeleton.bones.map(x => t.boneIx[x.name]), SI = geo.attributes.skinIndex;
    const sh = nm.every(i => i != null); if (sh) { for (let i = 0; i < SI.array.length; i++) SI.array[i] = nm[SI.array[i]]; SI.needsUpdate = true; }
    jiggleWeights(geo, t.J, t.front, name);
    World.share(geo, src.material, src.material.map, src.material.normalMap);
    return (t.hairFit[name] = { geo, names: src.skeleton.bones.map(x => x.name), map: src.material.map, nmap: src.material.normalMap, avg: hr.avg[name], sh });
  }
  /* average colour (linear) of a texture, ignoring the grey underwear when it is skin */
  function avgColor(tex, skinOnly) {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.drawImage(tex.image, 0, 0, 64, 64);
      const d = g.getImageData(0, 0, 64, 64).data; let r = 0, gg = 0, b = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { const R = d[i], G2 = d[i + 1], B = d[i + 2]; if (d[i + 3] < 128) continue; if (skinOnly && (R - B < 25)) continue; r += R; gg += G2; b += B; n++; }
      const lin = v => Math.pow(v / n / 255, 2.2); return n ? new THREE.Color(lin(r), lin(gg), lin(b)) : new THREE.Color(0.5, 0.35, 0.25);
    } catch (e) { return skinOnly ? new THREE.Color(0.55, 0.32, 0.22) : new THREE.Color(0.3, 0.3, 0.3); }
  }
  const dominant = (geo, i, names) => { const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight; const G4 = ['getX', 'getY', 'getZ', 'getW']; let best = -1, bi = 0; for (let k = 0; k < 4; k++) { const w = sw[G4[k]](i); if (w > best) { best = w; bi = si[G4[k]](i); } } return names[bi]; };
  /* per vertex: aKit = (singlet, shorts, shoe, suit side: +1 arm / -1 leg),
     aJig = soft-tissue weights (x: rides the chest spring, y: rides the seat spring) */
  function paintMasks(geo, J, L, R, front, H, fem) {
    const names = geo.userData.boneNames, n = geo.attributes.position.count, P = geo.attributes.position;
    const kit = new Float32Array(n * 4), jig = new Float32Array(n * 2);
    const hipY0 = (J.thigh_l.y + J.thigh_r.y) / 2, armY = J.upperarm_l.y - 0.05, shX0 = Math.abs(J.upperarm_l.x);
    // the most forward point of each side of the chest, and the rearmost point of each side of the seat
    const tip = [null, null], seat = [null, null];
    for (let i = 0; i < n; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i) * front, sd = x > 0 ? 0 : 1, ax = Math.abs(x);
      if (ax > 0.035 && ax < shX0 * 0.85 && y > J.spine_01.y && y < armY && z > 0 && (!tip[sd] || z > tip[sd].z)) tip[sd] = { x, y, z };
      if (ax > 0.03 && ax < 0.17 && y > hipY0 - 0.16 && y < hipY0 + 0.08 && z < 0 && (!seat[sd] || z < seat[sd].z)) seat[sd] = { x, y, z };
    }
    // falloff around a point: 1 at the point, 0 at radius r (smooth), only on the facing side
    const blob = (c, x, y, z, r, sx, sy) => { if (!c) return 0; const d = Math.hypot((x - c.x) / sx, (y - c.y) / sy, (z - c.z)) / r; return d >= 1 ? 0 : (1 - d * d) * (1 - d * d); };
    const chestR = fem ? 0.105 : 0.085, chestK = fem ? 1 : 0.28, seatR = fem ? 0.13 : 0.11, seatK = fem ? 1 : 0.6;
    const hipY = (J.thigh_l.y + J.thigh_r.y) / 2, kneeY = (J.calf_l.y + J.calf_r.y) / 2, ankY = (J.foot_l.y + J.foot_r.y) / 2;
    const waistY = J.spine_01.y + 0.03, shortsBot = kneeY + (hipY - kneeY) * 0.52, neckY = J.neck_01.y - 0.035, shX = Math.abs(J.upperarm_l.x) * 0.72;
    for (let i = 0; i < n; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i) * front, b = dominant(geo, i, names), o = i * 4;
      const isArm = /upperarm|lowerarm/.test(b), isHand = /hand|thumb|index|middle|ring|pinky/.test(b), isLeg = /thigh|calf/.test(b), isFoot = /foot|ball/.test(b);
      if (isFoot || (isLeg && y < ankY + 0.035)) kit[o + 2] = 1;
      else if ((b === 'pelvis' || (isLeg && y > shortsBot) || (b === 'spine_01' && y < waistY)) && !isArm) kit[o + 1] = 1;
      else if ((/spine/.test(b) || (/clavicle/.test(b) && Math.abs(x) < shX)) && y < neckY - (Math.abs(x) < 0.07 ? 0.04 * (z > 0 ? 1 : 0.3) : 0)) kit[o] = 1;
      if (isArm) kit[o + 3] = 1; else if (isLeg && !kit[o + 1] && !kit[o + 2]) kit[o + 3] = -1;
      // soft tissue: chest (front of the ribcage), seat (back of the hips), with a little belly, thigh and cheek
      if (isArm || isHand) continue;
      const sd = x > 0 ? 0 : 1;
      let wc = z > 0 && /spine|clavicle/.test(b) ? chestK * blob(tip[sd], x, y, z, chestR, 1, 0.9) : 0;
      if (b === 'Head' && z > 0.04 && y < J.Head.y + 0.06 && Math.abs(x) > 0.025) wc = 0.2;
      let ws = z < 0.02 && (b === 'pelvis' || isLeg || b === 'spine_01') ? seatK * blob(seat[sd], x, y, z, seatR, 1.1, 1.15) : 0;
      if (b === 'spine_01' && z > 0.03 && !fem) ws = Math.max(ws, 0.3 * Math.min(1, (z - 0.03) / 0.06));             // belly
      if (isLeg && y > kneeY && y < hipY) ws = Math.max(ws, 0.22 * Math.min(1, (y - kneeY) / (hipY - kneeY)));    // thighs
      jig[i * 2] = wc; jig[i * 2 + 1] = ws;
    }
    geo.setAttribute('aKit', new THREE.BufferAttribute(kit, 4)); geo.setAttribute('aJig', new THREE.BufferAttribute(jig, 2));
  }
  /* hair swings more the further it hangs below the crown; beards and brows barely move */
  function jiggleWeights(geo, J, front, name) {
    const P = geo.attributes.position, n = P.count, jig = new Float32Array(n * 2);
    const top = J.Head.y + 0.2, k = /Long|Buns|long|ponytail|braid|bob/.test(name) ? 1.4 : /Beard/.test(name) ? 0.5 : /Eye|Shoes/.test(name) ? 0 : 0.35;
    for (let i = 0; i < n; i++) { const y = P.getY(i), z = P.getZ(i) * front; jig[i * 2] = k * Math.min(1, Math.max(0, (top - y) / 0.3)) * (z < 0 ? 1 : 0.6); }
    geo.setAttribute('aJig', new THREE.BufferAttribute(jig, 2));
    if (!geo.attributes.aKit) geo.setAttribute('aKit', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
  }

  /* ---------- materials ---------- */
  /* the game's light ramp (dark, mid, lit) without the hard steps: real bodies would look blotchy in flat bands */
  const softRamp = (() => { const n = 32, d = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { const x = i / (n - 1), s = x * x * (3 - 2 * x), v = Math.round(48 + 80 * s); d.set([v, v, v, 255], i * 4); }
    const t = new THREE.DataTexture(d, n, 1, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; })();
  /* realistic look: physically based materials (the scene's sky light, sun and shadows do the shading), textures in
     sRGB, a warm glow where light passes into the skin, and fine pores so it isn't airbrushed plastic */
  const lin = h => new THREE.Color(h).convertSRGBToLinear();
  const srgb = t => { if (t && t.encoding !== THREE.sRGBEncoding) { t.encoding = THREE.sRGBEncoding; t.needsUpdate = true; } return t; };
  const SKIN_FX = `
    // light that enters the skin and comes back out warm: lifts the shadow side and the edges a little
    float nvS = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
    outgoingLight += diffuseColor.rgb * vec3(0.20, 0.07, 0.045) * (0.55 + 0.45 * (1.0 - nvS)) * uSSS;`;
  function pbr(o, skin) {
    const m = new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.55, metalness: 0, envMapIntensity: 0.7 }, o));
    m.userData.skin = !!skin; return m;
  }
  function bodyMat(map, U, skin = true) {
    const m = pbr({ map: srgb(map), roughness: skin ? 0.52 : 0.6 }, skin); m.skinning = true;
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U, { uSSS: { value: skin ? 1 : 0 } });
      sh.fragmentShader = 'uniform float uSSS;\n' + sh.fragmentShader
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          // pores and fine texture: tiny variations in shine across the skin (in body space, so they stay put as it moves)
          float pr = fract(sin(dot(floor(vBind * 700.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          roughnessFactor = clamp(roughnessFactor + (pr - 0.5) * 0.18 * uSSS, 0.25, 1.0);`)
        .replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', SKIN_FX + '\n gl_FragColor = vec4( outgoingLight, diffuseColor.a );');
      sh.vertexShader = 'attribute vec4 aKit;\nattribute vec2 aJig;\nattribute float aCover;\nuniform vec3 uJig, uJig2;\nvarying vec4 vKit;\nvarying vec3 vBind;\nvarying float vCov;\n' + sh.vertexShader
        .replace('#include <skinning_vertex>', '#include <skinning_vertex>\n transformed += uJig * aJig.x + uJig2 * aJig.y; vKit = aKit; vBind = position; vCov = aCover;');
      sh.fragmentShader = 'uniform vec3 uKit, uKit2, uShoe, uTint, uSkinC; uniform float uSuit, uPaint, uFront; uniform float uFem; uniform vec4 uKY, uKX, uKZ;\nvarying vec4 vKit;\nvarying vec3 vBind;\nvarying float vCov;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          // athletes wear real garments (separate meshes): the skin they cover is not drawn, so it can never poke through
          if (uPaint > 0.5 && uSuit < 0.5 && vCov > 0.5) discard;
          if (uPaint > 0.5 && uSuit > 0.5) {
            // kit lines drawn on the body's rest shape (T-pose, metres): tank top, shorts, shoes; officials get full suits
            vec3 tx = diffuseColor.rgb; float lum = dot(tx, vec3(0.3, 0.59, 0.11));
            vec3 fab = vec3(clamp(0.55 + lum * 1.1, 0.65, 1.12));
            float y = vBind.y, ax = abs(vBind.x), fz = vBind.z * uFront;
            float neck = uKY.w - (fz > 0.0 ? 0.075 * (1.0 - smoothstep(0.0, uKX.x + 0.02, ax)) : 0.025);
            // armholes curve in from the armpit to the strap; the back is a narrower racerback
            float lim = fz > 0.0 ? mix(0.32, uKX.y, smoothstep(uKX.z - 0.02, uKX.z + 0.07, y))
                                 : mix(0.32, uKX.y * 0.72, smoothstep(uKX.z - 0.08, uKX.z + 0.05, y));
            // officials: suit jacket down to the waist. Women: sports bra down to the band under the chest. Men: no top.
            float low = mix(uKY.z, uKZ.x, uFem * (1.0 - uSuit));
            float torso = smoothstep(low - 0.004, low + 0.004, y) * (1.0 - smoothstep(neck - 0.004, neck + 0.004, y)) * (1.0 - smoothstep(lim - 0.004, lim + 0.004, ax));
            float arm = step(uKX.y + 0.02, ax) * step(ax, uKX.w) * step(uKX.z - 0.07, y);
            float top = clamp(torso * max(uSuit, uFem) + uSuit * (arm + step(uKY.z - 0.05, y) * step(y, uKY.w - 0.02) * step(ax, uKX.y + 0.1)), 0.0, 1.0) * step(ax, uKX.w);
            float leg = step(uKY.x, y) * step(y, uKY.y);
            // men: running shorts to mid-thigh. Women: high-cut briefs, the leg line rising from the crotch to the hip
            float shorts = step(uKY.y, y) * step(y, uKY.z) * step(ax, 0.3);
            float cut = mix(uKZ.z, mix(uKZ.w, uKZ.z + (uKZ.w - uKZ.z) * 0.45, step(fz, 0.0)), smoothstep(0.025, 0.15, ax));
            float briefs = smoothstep(cut - 0.004, cut + 0.004, y) * (1.0 - smoothstep(uKZ.y - 0.004, uKZ.y + 0.004, y)) * step(ax, 0.3);
            float sho = clamp(mix(shorts, briefs, uFem * (1.0 - uSuit)) + uSuit * leg, 0.0, 1.0) * (1.0 - top);
            vec3 c = tx * uTint;
            c = mix(c, uKit * fab, top); c = mix(c, uKit2 * fab, sho);
            diffuseColor.rgb = c;
          } else diffuseColor.rgb *= uTint;`);
    };
    m.customProgramCacheKey = () => 'mr-pbr-body';
    return m;
  }

  /* Rocketbox athletes: the scanned colour map, recoloured by a kit mask (R top, G bottom, B skin) as champion-games
     does it: the kit takes the team colour with the cloth's own folds and shading, the skin takes the athlete's tone.
     Heads: everything takes the skin tone except the eyes and teeth (bottom-left of the head texture). */
  function rbMat(X, part, U, sx) {
    const head = part !== 'body';
    const m = pbr({ map: head ? X.head[part] : X.body, normalMap: head ? X.headN[part] : X.bodyN, roughness: 0.58 }, true); m.skinning = true;
    const male = sx === 'm';
    const RU = Object.assign({}, U, { uSSS: { value: 0.7 }, uMask: { value: X.bodyK }, uBot: male ? U.uKit2 : U.uKit,
      uTop: { value: male ? new THREE.Vector4(0.45, 7, 0.4, 1.15) : new THREE.Vector4(0.5, 2.2, 0.45, 1.15) },
      uLow: { value: male ? new THREE.Vector4(0.0, 1.6, 0.0, 1.1) : new THREE.Vector4(0.5, 2.2, 0.45, 1.15) } });
    if (head) RU.uTint = U.uTintH;
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, RU);
      sh.vertexShader = 'attribute vec2 aJig;\nuniform vec3 uJig, uJig2;\n' + sh.vertexShader
        .replace('#include <skinning_vertex>', '#include <skinning_vertex>\n transformed += uJig * aJig.x + uJig2 * aJig.y;');
      sh.fragmentShader = 'uniform float uSSS; uniform sampler2D uMask; uniform vec3 uKit, uBot, uTint; uniform vec4 uTop, uLow;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec3 base = diffuseColor.rgb; float light = dot(base, vec3(0.3, 0.5, 0.2));
          ${head ? `float sk = ((vUv.x < 0.17 && vUv.y > 0.61) || (vUv.x < 0.36 && vUv.y > 0.8)) ? 0.0 : 1.0;
          diffuseColor.rgb = base * mix(vec3(1.0), uTint, sk);` : `vec4 km = texture2D(uMask, vUv);
          vec3 c = base * mix(vec3(1.0), uTint, km.b);
          c = mix(c, uKit * clamp(uTop.x + light * uTop.y, uTop.z, uTop.w), km.r);
          c = mix(c, uBot * clamp(uLow.x + light * uLow.y, uLow.z, uLow.w), km.g);
          diffuseColor.rgb = c;`}`)
        .replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', SKIN_FX + '\n gl_FragColor = vec4( outgoingLight, diffuseColor.a );');
    };
    m.customProgramCacheKey = () => 'mr-rb-' + (head ? 'head' : 'body');
    return m;
  }

  /* sportswear: knit fabric in the team colour, an elastic hem in the accent colour with a line of stitching above it */
  function kitMat(main, accent, U, map) {
    // ready-made garments (bra, briefs) bring a texture: its pattern (lace, seams) shades the team colour and its
    // see-through holes stay holes; the generated shorts have none and get an elastic hem and stitching instead
    const m = pbr({ color: 0xffffff, roughness: 0.62, side: THREE.DoubleSide, alphaTest: map ? 0.04 : 0, map: map ? srgb(map) : null }); m.skinning = true;
    const KU = Object.assign({}, U, { uMain: { value: main }, uAcc: { value: accent } });
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, KU);
      sh.vertexShader = 'attribute vec2 aJig;\nattribute vec2 aEdge;\nuniform vec3 uJig, uJig2;\nvarying vec2 vEdge;\nvarying vec3 vBind;\n' + sh.vertexShader
        .replace('#include <skinning_vertex>', '#include <skinning_vertex>\n transformed += uJig * aJig.x + uJig2 * aJig.y; vEdge = aEdge; vBind = position;');
      sh.fragmentShader = 'uniform vec3 uMain, uAcc;\nvarying vec2 vEdge;\nvarying vec3 vBind;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', map ? `#include <map_fragment>
          float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          diffuseColor.rgb = uMain * (0.72 + 1.6 * lum);` : `
          float d = vEdge.x;
          float hem = 1.0 - smoothstep(0.0085, 0.0105, d);
          float stitch = 1.0 - smoothstep(0.0003, 0.0008, abs(d - 0.0125));
          float rib = 0.5 + 0.5 * sin(vBind.x * 1900.0 + sin(vBind.y * 300.0) * 2.0);
          float mot = 0.5 + 0.5 * sin(vBind.y * 97.0 + vBind.x * 61.0) * sin(vBind.z * 83.0 - vBind.y * 41.0);
          vec3 c = mix(uMain, uAcc, hem) * (0.94 + 0.06 * rib) * (0.97 + 0.05 * mot);
          c *= 1.0 - 0.35 * stitch * (1.0 - hem);
          diffuseColor.rgb = c;`);
    };
    m.customProgramCacheKey = () => map ? 'mr-pbr-kit-tex' : 'mr-pbr-kit';
    return m;
  }

  /* ---------- dressing one athlete ---------- */
  const ZERO = (() => { const p = mkPose(); POSE_KEYS.forEach(k => p[k] = 0); return p; })();
  function dress(ath) {
    const o = ath.o, sx = o.bt ? 'f' : 'm', build = o.build != null ? o.build : (o.number || 0) % 3;
    const t = (!o.suit && T['r' + sx]) || T[sx + build] || T[sx + '0'], hr = t && t.rb ? null : HR[sx]; if (!t || ath.model) return;
    const root = THREE.SkeletonUtils.clone(t.scene);
    const meshes = {}; root.traverse(m => { if (m.isSkinnedMesh) meshes[m.name] = m; });
    const body = meshes[t.body.name], bones = {}; body.skeleton.bones.forEach(b => bones[b.name] = b);
    // materials: painted kit on the body, tinted hair, eyes as they are
    const col = h => lin(h);
    const U = { uKit: { value: col(o.color || 0xd62828) }, uKit2: { value: col(o.color2 || 0x15151a) }, uShoe: { value: col(o.shoe || 0xf2f2f2) },
      uTint: { value: col(o.skin || 0xc68c62).multiply(new THREE.Color(1 / t.skinAvg.r, 1 / t.skinAvg.g, 1 / t.skinAvg.b)).multiplyScalar(0.95) },
      uSkinC: { value: col(o.skin || 0xc68c62).multiplyScalar(0.95) }, uSuit: { value: o.suit ? 1 : 0 }, uPaint: { value: 1 }, uJig: { value: V() }, uJig2: { value: V() }, uFront: { value: t.front }, uKY: { value: t.kitLines.y }, uKX: { value: t.kitLines.x }, uKZ: { value: t.kitLines.z }, uFem: { value: t.fem ? 1 : 0 } };
    const UH = { uKit: U.uKit, uKit2: U.uKit2, uShoe: U.uShoe, uSuit: U.uSuit, uPaint: { value: 0 }, uJig: { value: V() }, uJig2: { value: V() }, uFront: U.uFront, uKY: U.uKY, uKX: U.uKX, uKZ: U.uKZ, uFem: U.uFem, uSkinC: U.uSkinC };
    // hair and brows: each style has its own see-through texture, tinted to the athlete's hair colour
    const hairMat = (map, a, nmap) => { a = a || new THREE.Color(0.3, 0.3, 0.3);
      const m = bodyMat(map, Object.assign({}, UH, { uTint: { value: col(o.hair || 0x1b120c).multiply(new THREE.Color(1 / Math.max(0.05, a.r), 1 / Math.max(0.05, a.g), 1 / Math.max(0.05, a.b))) } }), false);
      if (nmap) { m.normalMap = nmap; m.normalScale.set(0.8, 0.8); }
      m.alphaTest = 0.5; m.side = THREE.DoubleSide; m.roughness = 0.45; return m; };
    if (t.rb) {
      // Rocketbox: the men pick one of three heads by hair style; skin tone matched separately on body and head
      const X = RBX[sx], hi = sx === 'm' ? (o.hairStyle || 0) % 3 : 0, target = col(o.skin || 0xc68c62).multiplyScalar(0.95);
      const inv = c => new THREE.Color(1 / Math.max(0.02, c.r), 1 / Math.max(0.02, c.g), 1 / Math.max(0.02, c.b));
      U.uTint.value = target.clone().multiply(inv(X.skin)); U.uTintH = { value: target.clone().multiply(inv(X.skinH[hi])) };
      meshes.Body.material = rbMat(X, 'body', U, sx);
      if (meshes.Head0) { meshes.Head0.visible = hi < 2; if (hi < 2) meshes.Head0.material = rbMat(X, hi, U, sx); }
      if (meshes.Head2) { meshes.Head2.visible = hi === 2; if (hi === 2) meshes.Head2.material = rbMat(X, 2, U, sx); }
      if (meshes.Hair2) {
        meshes.Hair2.visible = hi === 2;
        if (hi === 2) { const hm = pbr({ map: X.hair, roughness: 0.85, alphaTest: 0.4, side: THREE.DoubleSide }); hm.skinning = true; meshes.Hair2.material = hm; }
      }
    }
    const bm = t.rb ? null : bodyMat(t.body.material.map, U);
    const em = t.rb ? null : pbr({ map: srgb(t.meshes.Eyes.material.map), roughness: 0.08 }); if (em) em.skinning = true;
    if (!t.rb) Object.entries(meshes).forEach(([k, m]) => {
      if (m === body) m.material = bm;
      else if (k === 'Eyes') { m.material = em; m.castShadow = false; }
      else if (k === 'Eyebrows') { m.material = hairMat(t.meshes[k].material.map, t.avg[k]); m.castShadow = false; }
      else if (k === 'KitTop') { m.material = kitMat(U.uKit.value, U.uKit2.value, U, t.meshes[k].material.map); m.visible = !o.suit; }
      else if (k === 'KitBottom') { m.material = kitMat(U.uKit.value, U.uKit2.value, U, t.meshes[k].material.map); m.visible = !o.suit; }
      else if (k === 'Shoes') { const a = t.avg[k] || new THREE.Color(0.7, 0.7, 0.7);
        m.material = bodyMat(t.meshes[k].material.map, Object.assign({}, UH, { uTint: { value: U.uShoe.value.clone().multiply(new THREE.Color(1 / Math.max(0.05, a.r), 1 / Math.max(0.05, a.g), 1 / Math.max(0.05, a.b))).multiplyScalar(0.9) } }), false); }
      else m.visible = false;
    });
    // unused parts (the other heads, kit under a suit) leave this athlete altogether: never drawn, skinned or updated
    Object.keys(meshes).forEach(k => { const m = meshes[k]; if (!m.visible) { m.parent.remove(m); delete meshes[k]; } });
    // one skeleton per athlete; only the body, heads and hair cast shadows (eyes, brows, shoes, kit vanish in them)
    Object.entries(meshes).forEach(([k, m]) => { if (m !== body && t.share.has(k)) m.skeleton = body.skeleton; m.castShadow = m === body || /^Head/.test(k); });
    // hair: the chosen style, fitted to this body and bound to its skeleton
    if (hr && hr.names.length) {
      const f = fitHair(t, hr, hr.names[(o.hairStyle || 0) % hr.names.length]);
      const inv = t.body.skeleton.boneInverses, sk = f.sh ? body.skeleton : new THREE.Skeleton(f.names.map(n => bones[n]), f.names.map(n => inv[t.boneIx[n]].clone()));
      const hm = new THREE.SkinnedMesh(f.geo, hairMat(f.map, f.avg, f.nmap)); hm.name = 'Hair'; hm.castShadow = true;
      body.parent.add(hm); hm.bind(sk, body.bindMatrix); meshes.Hair = hm;
    }
    // size: each body keeps its real height (metres), within limits; then the skeleton takes the model's proportions
    const J = t.J, L = t.L, R = t.R, fr = t.front;
    const legM = J['calf_' + L].distanceTo(J['thigh_' + L]) + J['foot_' + L].distanceTo(J['calf_' + L]);
    // MakeHuman bodies are in metres: keep their real heights (tall jumpers, compact sprinters) within what the events allow
    const k = THREE.MathUtils.clamp(legM, 0.8, 0.96) / legM; root.scale.setScalar(k); if (fr < 0) root.rotation.y = Math.PI;
    const m2g = p => _v.copy(p).multiplyScalar(k).set(_v.x * fr, _v.y, _v.z * fr);   // model space -> athlete body space
    const P0 = m2g(J.pelvis).clone(), S1 = m2g(J.spine_01).clone(), S3 = m2g(J.spine_03).clone(), HD = m2g(J.Head).clone();
    ath.hipH = P0.y; ath.pelvis.position.set(0, P0.y, 0);
    ath.spine.position.copy(S1).sub(P0).setX(0); ath.chest.position.copy(S3).sub(S1).setX(0); ath.headG.position.copy(HD).sub(S3).setX(0);
    [[ath.aL, L], [ath.aR, R]].forEach(([a, sd]) => {
      a.sh.position.copy(m2g(J['upperarm_' + sd])).sub(S3);
      a.el.position.set(0, -J['lowerarm_' + sd].distanceTo(J['upperarm_' + sd]) * k, 0);
      a.wr.position.set(0, -J['hand_' + sd].distanceTo(J['lowerarm_' + sd]) * k, 0);
    });
    [[ath.lL, L], [ath.lR, R]].forEach(([l, sd]) => {
      l.hp.position.copy(m2g(J['thigh_' + sd])).sub(P0);
      l.kn.position.set(0, -J['calf_' + sd].distanceTo(J['thigh_' + sd]) * k, 0);
      l.an.position.set(0, -J['foot_' + sd].distanceTo(J['calf_' + sd]) * k, 0);
    });
    // hide the old shapes, move the bibs onto the new chest
    // (taken out of the scene graph, so the ~40 hidden shapes don't cost matrix updates every frame; kept for disposal)
    ath.rigOff = new THREE.Group(); ath.rigMeshes.forEach(m => { m.visible = false; ath.rigOff.add(m); });
    // no tops to pin a bib on: the numbers go on the hips, one on each side, as in sprint races
    if (ath.bibs && !o.suit) ath.bibs.forEach((b, i) => {
      const sg = i ? -1 : 1; ath.pelvis.add(b); b.visible = true;
      b.position.set(sg * t.hip.x * k, t.hip.y * k - P0.y, t.hip.z * k - P0.z);
      b.rotation.set(0, sg * Math.PI / 2, 0); b.scale.setScalar(0.5);
    });
    if (ath.band) { const B = t.band; ath.band.visible = true; ath.band.position.set(0, B.y * k, B.z * k); ath.band.scale.set(B.rx * k / 0.108, B.rz * k / 0.108, 1.2); }
    ath.body.add(root);
    // calibrate, all in the athlete's body space: game skeleton in its rest pose (arms and legs straight down)
    // <-> model bind pose with its limbs rotated straight down
    const keep = copyPose(ath.pose, {}); ath.setPose(ZERO);
    const ALIGN = { ['upperarm_' + L]: 'lowerarm_' + L, ['lowerarm_' + L]: 'hand_' + L, ['hand_' + L]: 'middle_01_' + L, ['upperarm_' + R]: 'lowerarm_' + R, ['lowerarm_' + R]: 'hand_' + R, ['hand_' + R]: 'middle_01_' + R,
      ['thigh_' + L]: 'calf_' + L, ['calf_' + L]: 'foot_' + L, ['thigh_' + R]: 'calf_' + R, ['calf_' + R]: 'foot_' + R };
    const KEY = { pelvis: 'P', spine_01: 'S', spine_02: 'S',   // the game's spine bends at spine_01 and is rigid up to the chest: match it so hands and props line up
      spine_03: 'Ch', neck_01: 'nk', Head: 'Hd',
      ['upperarm_' + L]: 'Ls', ['lowerarm_' + L]: 'Le', ['hand_' + L]: 'Lw', ['upperarm_' + R]: 'Rs', ['lowerarm_' + R]: 'Re', ['hand_' + R]: 'Rw',
      ['thigh_' + L]: 'Lh', ['calf_' + L]: 'Lk', ['foot_' + L]: 'La', ['thigh_' + R]: 'Rh', ['calf_' + R]: 'Rk', ['foot_' + R]: 'Ra' };
    const RQ = rigCache(); rigQuats(ath, RQ);
    const rootBone = body.skeleton.bones.find(b => !b.parent || !b.parent.isBone);
    // body-space rotation of everything between the athlete's body group and the first bone (model root, armature)
    const Aq = Q(); { const chain = []; let n = rootBone.parent; while (n && n !== ath.body) { chain.unshift(n); n = n.parent; } chain.forEach(c => Aq.multiply(c.quaternion)); }
    const need = new Set(); Object.keys(KEY).forEach(n => { let b = bones[n]; while (b && b.isBone) { need.add(b); b = b.parent; } });
    const ord = [], idx = new Map(), down = V().set(0, -1, 0);
    const walk = (b, pi) => {
      if (!need.has(b)) return;
      const w = (pi < 0 ? Aq : ord[pi].cal).clone().multiply(b.quaternion);
      if (ALIGN[b.name]) { const dir = _v2.copy(bones[ALIGN[b.name]].position).applyQuaternion(w).normalize(); w.premultiply(_q.setFromUnitVectors(dir, down)); }
      const key = KEY[b.name] || null;
      const e = { b, pi, key, C: key ? RQ[key].clone().invert().multiply(w) : null, cal: w, W: Q() };
      idx.set(b, ord.length); ord.push(e);
      b.children.forEach(c => walk(c, idx.get(b)));
    };
    walk(rootBone, -1);
    // pelvis bone position: body space -> its parent bone's space (constant chain)
    ath.body.updateMatrixWorld(true);
    const Kinv = new THREE.Matrix4().copy(ath.body.matrixWorld).invert().multiply(bones.pelvis.parent.matrixWorld).invert();
    const Mq = ath.body.getWorldQuaternion(Q()).invert().multiply(body.getWorldQuaternion(Q()));   // mesh rotation inside the body group
    const base = [ath.aL.wr.children.length, ath.aR.wr.children.length];
    const limb = k => ({ k, q: Q(), v: V(), on: false });
    ath.model = { root, meshes, body, U, UH, ord, Aq, Kinv, Mq, RQ, pelvisBone: bones.pelvis, headBone: bones.Head, k, base, fem: !!t.fem,
      limbs: [[limb('Le'), limb('Lw')], [limb('Re'), limb('Rw')]],
      spr: { seat: tissue(), chest: tissue(), hair: tissue(), lag: Q(), la: 0, lv: 0 }, bibBase: ath.bibs ? ath.bibs.map(b => b.position.clone()) : [], bibW: t.bibW };
    // collarbones shrug up when an arm goes above the shoulder (otherwise the skin over the shoulder caves in)
    ath.model.clav = ['l', 'r'].map(sd => {
      const b = bones['clavicle_' + sd], i = idx.get(b); if (!b || i == null || !bones['upperarm_' + sd]) return null;
      const dir = bones['upperarm_' + sd].position.clone().applyQuaternion(ord[i].cal);
      return { i, s: Math.sign(dir.x) || 1, key: sd === L ? 'Ls' : 'Rs', q0: b.quaternion.clone(), a: 0 };
    }).filter(Boolean);
    ath.model.clavAt = new Map(ath.model.clav.map(c => [c.i, c]));
    // palm points (game left, game right) for props held in the hand
    ath.model.palm = [L, R].map(sd => [bones['hand_' + sd], bones['middle_01_' + sd]]);
    ath.setPose(keep);
    ath.model.fax = t.rb ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);   // finger joints bend round local X (MakeHuman) or Z (3ds Max biped)
    ath.model.fing = finger(bones, L, R, ath.model.fax); ath.model.gk = 0;
    // bones nothing ever moves (face, toes, twist helpers): local matrix once, no recompose each frame
    const moved = new Set(need); ath.model.fing.forEach(f => moved.add(f.b));
    body.skeleton.bones.forEach(b => { if (!moved.has(b)) { b.updateMatrix(); b.matrixAutoUpdate = false; } });
    Object.assign(ath.model, { list: Object.values(meshes), cull: true, acc: 0, slot: slotN++, far: false, rs: false });
    sync(ath, 0);
  }
  /* relaxed half-fist instead of the flat T-pose hand */
  function finger(bones, L, R, ax) {
    const out = [];
    [L, R].forEach(sd => ['index', 'middle', 'ring', 'pinky'].forEach((f, i) => [1, 2, 3].forEach(j => {
      const b = bones[`${f}_0${j}_${sd}`]; if (!b) return; b.rotateOnAxis(ax, -(0.45 + 0.12 * i) * (j === 1 ? 0.8 : 1));
      out.push({ b, rest: b.quaternion.clone(), curl: [1.05, 1.15, 0.75][j - 1] });   // extra curl for a closed grip
    })));
    return out;
  }
  const _xa = new THREE.Vector3(1, 0, 0), _cq = new THREE.Quaternion();
  /* fingers close round whatever the hand holds (a bar, a javelin) and relax again after */
  function grip(ath, M, dt) {
    if (!M.fing) return;
    const on = ath.grip && performance.now() - ath.grip < 400 ? 1 : 0;
    const gk = dt > 0 ? M.gk + (on - M.gk) * Math.min(1, dt * 12) : on;
    if (Math.abs(gk - M.gk) < 1e-3 && dt > 0) return; M.gk = gk;
    for (let i = 0; i < M.fing.length; i++) { const f = M.fing[i]; f.b.quaternion.copy(f.rest).multiply(_cq.setFromAxisAngle(M.fax, -f.curl * gk)); }
  }
  /* the game skeleton's joint rotations in body space, from its local rotations only (no matrix updates) */
  function rigCache() { const o = {}; ['P', 'S', 'Ch', 'Hd', 's1', 's2', 'nk', 'Ls', 'Le', 'Lw', 'Rs', 'Re', 'Rw', 'Lh', 'Lk', 'La', 'Rh', 'Rk', 'Ra'].forEach(k => o[k] = Q()); return o; }
  function rigQuats(a, o) {
    o.P.copy(a.pelvis.quaternion); o.S.copy(o.P).multiply(a.spine.quaternion); o.Ch.copy(o.S).multiply(a.chest.quaternion); o.Hd.copy(o.Ch).multiply(a.headG.quaternion);
    o.nk.copy(o.Ch).slerp(o.Hd, 0.5);
    o.Ls.copy(o.Ch).multiply(a.aL.sh.quaternion); o.Le.copy(o.Ls).multiply(a.aL.el.quaternion); o.Lw.copy(o.Le).multiply(a.aL.wr.quaternion);
    o.Rs.copy(o.Ch).multiply(a.aR.sh.quaternion); o.Re.copy(o.Rs).multiply(a.aR.el.quaternion); o.Rw.copy(o.Re).multiply(a.aR.wr.quaternion);
    o.Lh.copy(o.P).multiply(a.lL.hp.quaternion); o.Lk.copy(o.Lh).multiply(a.lL.kn.quaternion); o.La.copy(o.Lk).multiply(a.lL.an.quaternion);
    o.Rh.copy(o.P).multiply(a.lR.hp.quaternion); o.Rk.copy(o.Rh).multiply(a.lR.kn.quaternion); o.Ra.copy(o.Rk).multiply(a.lR.an.quaternion);
  }

  /* ---------- per-frame: copy the game skeleton onto the model, then springs ---------- */
  const _t = Q(), _gq = Q(), _gp = V(), _gs = V(), _sq = Q(), _sv = V();
  function sync(ath, dt) {
    const M = ath.model; if (!M) return;
    rigQuats(ath, M.RQ);
    follow(ath, M, dt);
    const lagOn = M.spr.la !== 0;
    for (let j = 0; j < M.clav.length; j++) { const c = M.clav[j];
      _sv.set(0, -1, 0).applyQuaternion(_sq.copy(M.RQ.Ch).invert().multiply(M.RQ[c.key]));
      const elev = Math.acos(Math.max(-1, Math.min(1, -_sv.y)));             // 0 arm hanging, PI straight up
      const tgt = Math.pow(Math.max(0, Math.min(1, (elev - 1.1) / (Math.PI - 1.1))), 1.2) * 0.7;   // the shoulder blade takes about a third of an overhead raise
      c.a = dt > 0 ? c.a + (tgt - c.a) * Math.min(1, dt * 14) : tgt;
    }
    for (let i = 0; i < M.ord.length; i++) {
      const e = M.ord[i], pw = e.pi < 0 ? M.Aq : M.ord[e.pi].W;
      if (e.key) {
        _t.copy(M.RQ[e.key]).multiply(e.C);
        if (lagOn && e.b === M.headBone) _t.premultiply(M.spr.lag);
        e.b.quaternion.copy(pw).invert().multiply(_t); e.W.copy(_t);
      } else if (M.clavAt && M.clavAt.has(i)) {
        const c = M.clavAt.get(i);
        _t.copy(pw).multiply(c.q0).premultiply(_sq.setFromAxisAngle(_sv.set(0, 0, 1).applyQuaternion(M.RQ.Ch), c.s * c.a));
        e.b.quaternion.copy(pw).invert().multiply(_t); e.W.copy(_t);
      } else e.W.copy(pw).multiply(e.b.quaternion);
    }
    grip(ath, M, dt);
    M.pelvisBone.position.copy(ath.pelvis.position).applyMatrix4(M.Kinv);   // pelvis follows the game pelvis exactly
    // frustum culling uses a sphere round the feet: off while the pelvis is far from them (a ragdoll moves the pelvis, not the root)
    const pp = ath.pelvis.position, cull = pp.x * pp.x + pp.z * pp.z + (pp.y - ath.hipH) * (pp.y - ath.hipH) < 0.64;
    if (cull !== M.cull) { M.cull = cull; for (let j = 0; j < M.list.length; j++) M.list[j].frustumCulled = cull; }
    if (dt > 0) { if (M.far) M.rs = true; else springs(ath, M, dt); }   // far away the jiggle can't be seen: restart it when close again
  }
  /* follow-through: forearms and hands trail the upper arm on a slightly bouncy spring, so swings whip and settle like
     real limbs. A hand that holds something (a child on the wrist, or a prop placed at handPos lately) stays rigid. */
  const _fl = Q(), _fd = Q(), _fi = Q(), _fe = V();
  function follow(ath, M, dt) {
    const RQ = M.RQ, now = performance.now(), gripping = ath.grip && now - ath.grip < 400;
    for (let s = 0; s < 2; s++) {
      const [el, wr] = M.limbs[s], w = s ? ath.aR.wr : ath.aL.wr;
      const hold = gripping || w.children.length > M.base[s] || ath.noFollow;
      // the hand's target rides on the sprung forearm
      _fl.copy(RQ[el.k]).invert().multiply(RQ[wr.k]);
      spring(el, RQ[el.k], dt, hold, 2200, 62);
      RQ[wr.k].copy(el.q).multiply(_fl);
      spring(wr, RQ[wr.k], dt, hold, 1500, 46);
    }
  }
  function spring(S, tgt, dt, hold, K, D) {
    if (!S.on || hold || dt <= 0) { S.q.copy(tgt); S.v.set(0, 0, 0); S.on = true; return; }
    _fd.copy(tgt).multiply(_fi.copy(S.q).invert()); if (_fd.w < 0) { _fd.x = -_fd.x; _fd.y = -_fd.y; _fd.z = -_fd.z; _fd.w = -_fd.w; }
    const sn = Math.sqrt(_fd.x * _fd.x + _fd.y * _fd.y + _fd.z * _fd.z), ang = 2 * Math.atan2(sn, _fd.w);
    if (ang > 1.1) { S.q.copy(tgt); S.v.set(0, 0, 0); return; }   // a snapped pose: don't swing across it
    _fe.set(_fd.x, _fd.y, _fd.z); if (sn > 1e-6) _fe.multiplyScalar(ang / sn);
    const n = dt > 1 / 50 ? 2 : 1, h = Math.min(dt, 1 / 25) / n;
    for (let i = 0; i < n; i++) {
      S.v.addScaledVector(_fe, K * h).multiplyScalar(1 / (1 + D * h));
      const w = S.v.length(); if (w > 1e-6) { S.q.premultiply(_fd.setFromAxisAngle(_v2.copy(S.v).divideScalar(w), w * h)); _fe.addScaledVector(S.v, -h); }
    }
    S.q.normalize(); tgt.slerp(S.q, 0.55);   // keep part of the lag: a whip, not a floppy arm
  }
  /* soft tissue: each region is a mass on a damped spring, pushed by the acceleration of a point on the body it hangs
     from. Running bounces the body at about twice the stride rate (4-5 Hz at full speed), close to the natural rate of
     the tissue, so it bobs and lags like the real thing; stops, landings and hits set it wobbling and it settles. */
  const tissue = () => ({ p: null, v: V(), a: V(), x: V(), xv: V() });
  const _acc = V(), _vel = V();
  function tissueStep(T, p, dt, K, C, gain, max) {
    if (!T.p) { T.p = p.clone(); return; }
    _vel.copy(p).sub(T.p).divideScalar(dt);
    _acc.copy(_vel).sub(T.v).divideScalar(dt).clampLength(0, 90); T.a.lerp(_acc, 0.6);   // smooth out frame-time jitter
    T.v.copy(_vel); T.p.copy(p);
    const n = Math.ceil(dt * 240), h = dt / n;
    for (let i = 0; i < n; i++) {
      T.xv.addScaledVector(T.a, -gain * h).addScaledVector(T.x, -K * h).addScaledVector(T.xv, -C * h);
      T.x.addScaledVector(T.xv, h);
      if (T.x.length() > max) { T.x.setLength(max); T.xv.multiplyScalar(0.5); }
    }
  }
  function tissueReset(T, p) { if (T.p) T.p.copy(p); else T.p = p.clone(); T.v.set(0, 0, 0); T.a.set(0, 0, 0); T.x.set(0, 0, 0); T.xv.set(0, 0, 0); }
  const _bp = V(), _wp = V(), _wq = Q();
  // a point given in the space of a rig joint (body-space rotation q, body-space origin o) -> world
  function toWorld(ath, o, q, lx, ly, lz, out) {
    const b = ath.body;
    return out.set(lx, ly, lz).applyQuaternion(q).add(o).multiplyScalar(b.scale.x).applyQuaternion(b.quaternion).add(b.position).applyMatrix4(ath.g.matrixWorld);
  }
  const _oP = V(), _oS = V(), _oC = V(), _pS = V(), _pC = V(), _pH = V(), _off = V();
  function springs(ath, M, dt) {
    const S = M.spr; dt = Math.min(dt, 1 / 30);
    ath.g.updateWorldMatrix(true, false); ath.g.matrixWorld.decompose(_gp, _gq, _gs); _gq.multiply(ath.body.quaternion);
    const sc = _gs.x * ath.body.scale.x, RQ = M.RQ;
    // joint origins in body space: pelvis -> spine -> chest
    _oP.copy(ath.pelvis.position);
    _oS.copy(ath.spine.position).applyQuaternion(RQ.P).add(_oP);
    _oC.copy(ath.chest.position).applyQuaternion(RQ.S).add(_oS);
    // the points the tissue hangs from: behind the hips, in front of the chest, the crown of the head
    toWorld(ath, _oP, RQ.P, 0, -0.04, -0.11, _pS);
    toWorld(ath, _oC, RQ.Ch, 0, -0.06, 0.12, _pC);
    toWorld(ath, _oC, RQ.Ch, ath.headG.position.x, ath.headG.position.y + 0.1, ath.headG.position.z, _pH);
    if (M.rs || (S.seat.p && _pS.distanceToSquared(S.seat.p) > (25 * dt) * (25 * dt))) { M.rs = false; tissueReset(S.seat, _pS); tissueReset(S.chest, _pC); tissueReset(S.hair, _pH); }   // teleported
    const fem = M.fem;
    tissueStep(S.seat, _pS, dt, 850, fem ? 13 : 19, fem ? 0.7 : 0.5, fem ? 0.03 : 0.016);
    tissueStep(S.chest, _pC, dt, fem ? 600 : 1100, fem ? 10 : 20, fem ? 0.8 : 0.55, fem ? 0.042 : 0.012);
    tissueStep(S.hair, _pH, dt, 70, 5, 0.9, 0.07);
    // world offsets -> the mesh's own space (undo its rotation and scale)
    _q2.copy(_gq).multiply(M.Mq).invert(); const ms = sc * M.k;
    M.U.uJig.value.copy(S.chest.x).applyQuaternion(_q2).divideScalar(ms);
    M.U.uJig2.value.copy(S.seat.x).applyQuaternion(_q2).divideScalar(ms);
    M.UH.uJig.value.copy(S.hair.x).applyQuaternion(_q2).divideScalar(ms);
    // the bib rides on the chest: give it the share of the movement the chest under it has
    if (M.bibW > 0.01 && ath.bibs) {
      _wq.copy(_gq).multiply(RQ.Ch).invert();
      _off.copy(S.chest.x).applyQuaternion(_wq).divideScalar(sc).multiplyScalar(M.bibW);
      ath.bibs[0].position.copy(M.bibBase[0]).add(_off);
    }
    // the head lags a touch behind sudden moves: speeding up tips it back, landing nods it down
    const a = S.seat.a, fwd = _v.set(0, 0, 1).applyQuaternion(_gq);
    const tgt = THREE.MathUtils.clamp(-a.dot(fwd) * 0.004 + a.y * 0.002, -0.14, 0.14);
    S.lv += ((tgt - S.la) * 140 - S.lv * 16) * dt; S.la += S.lv * dt;
    S.lag.setFromAxisAngle(_v.set(1, 0, 0), THREE.MathUtils.clamp(S.la, -0.18, 0.18));
  }

  /* Rocketbox textures: colour (sRGB), normal and kit mask; glTF UVs, so no vertical flip */
  function loadRB() {
    const TL = new THREE.TextureLoader(), dir = 'assets/models/rb/', v = '?v=1';
    const tex = (f, color) => new Promise((res, rej) => TL.load(dir + f + v, t => { t.flipY = false; if (color) t.encoding = THREE.sRGBEncoding;
      t.anisotropy = 4; World.share(t); res(t); }, null, rej));
    const one = async (sx, heads) => {
      const X = { head: [], headN: [] };
      [X.body, X.bodyN, X.bodyK] = await Promise.all([tex(sx + '_body_c.jpg', true), tex(sx + '_body_n.jpg'), tex(sx + '_body_k.png')]);
      for (let i = 0; i < heads; i++) [X.head[i], X.headN[i]] = await Promise.all([tex(sx + '_head' + i + '_c.jpg', true), tex(sx + '_head' + i + '_n.jpg')]);
      if (sx === 'm') X.hair = await tex('m_hair2.png', true);
      X.skin = skinAvg(X.body.image, X.bodyK.image); X.skinH = X.head.map(h => skinAvg(h.image, null));
      RBX[sx] = X;
    };
    return Promise.all([one('m', 3), one('f', 1)]);
  }
  /* average skin colour (linear) of a texture: where the mask says skin, or for a head the middle of the face */
  function skinAvg(img, mask) {
    try {
      const n = 64, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d');
      g.drawImage(img, 0, 0, n, n); const d = g.getImageData(0, 0, n, n).data;
      let k = null; if (mask) { g.clearRect(0, 0, n, n); g.drawImage(mask, 0, 0, n, n); k = g.getImageData(0, 0, n, n).data; }
      let r = 0, gg = 0, b = 0, w = 0;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const i = (y * n + x) * 4; let wt;
        if (k) wt = k[i + 2] > 200 && k[i] < 40 && k[i + 1] < 40 ? 1 : 0;
        else wt = x > n * 0.3 && x < n * 0.7 && y > n * 0.12 && y < n * 0.5 ? 1 : 0;
        if (!wt || d[i] - d[i + 2] < 20) continue;
        const L = v => Math.pow(v / 255, 2.2); r += L(d[i]); gg += L(d[i + 1]); b += L(d[i + 2]); w++;
      }
      return w ? new THREE.Color(r / w, gg / w, b / w) : new THREE.Color(0.45, 0.28, 0.2);
    } catch (e) { return new THREE.Color(0.45, 0.28, 0.2); }
  }

  return {
    get ready() { return ready; }, get failed() { return failed; },
    load() {
      if (!THREE.GLTFLoader || !THREE.SkeletonUtils) { failed = true; return Promise.resolve(false); }
      const L = new THREE.GLTFLoader();
      if (THREE.DRACOLoader) { const D = new THREE.DRACOLoader(); D.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/libs/draco/gltf/'); L.setDRACOLoader(D); }
      const one = (key, url) => new Promise((res, rej) => L.load(url, g => {
        try {
          g.scene.traverse(o => { if (o.isSkinnedMesh) o.geometry.userData.boneNames = o.skeleton.bones.map(b => b.name); });
          if (key.startsWith('hair_')) HR[key[5]] = prepHair(g); else if (key[0] === 'r') T[key] = prep(g, key[1] === 'f', true); else T[key] = prep(g, key[0] === 'f');
          res();
        } catch (e) { rej(e); }
      }, null, rej));
      return Promise.all(Object.entries(AthModels.files).map(([k, u]) => one(k, u)).concat(loadRB()))
        .then(() => { ready = true; live.forEach(a => dress(a)); return true; })
        .catch(e => { failed = true; console.warn('athlete models off', e); return false; });
    },
    add(ath) { live.add(ath); if (ready) dress(ath); },
    remove(ath) { live.delete(ath); },
    /* call once per frame before rendering */
    /* off-screen athletes are posed at a quarter of the frame rate (their shadows and props barely show it) */
    syncAll(dt) {
      const cam = World.camera; cam.updateMatrixWorld(); _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm); frameN++;
      for (const a of live) {
        const M = a.model; if (!M || !a.g.visible || !a.g.parent) continue;
        M.acc += dt;
        if (M.cull && dt > 0) {
          a.g.updateWorldMatrix(true, false); _cs.center.set(0, 1, 0).applyMatrix4(a.g.matrixWorld); _cs.radius = 3 * a.body.scale.x;
          M.far = _cs.center.distanceToSquared(cam.position) > 45 * 45;
          if (!_fr.intersectsSphere(_cs) && ((frameN + M.slot) & 3)) continue;
        } else M.far = false;
        sync(a, Math.min(M.acc, 0.25)); M.acc = 0;
      }
    },
    sync,
    files: Object.assign(Object.fromEntries(['m0', 'f0', 'hair_m', 'hair_f'].map(k => [k, 'assets/models/' + (k.startsWith('hair') ? k : 'ath_' + k) + '.glb?v=8'])),
      { rm: 'assets/models/rb/rb_m.glb?v=2', rf: 'assets/models/rb/rb_f.glb?v=2' })
  };
})();
