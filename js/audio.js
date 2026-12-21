'use strict';
/* ============================================================
   AUDIO: synthesized crowd, starting gun, cheers, clanks, voice
   ============================================================ */
window.Audio2 = (() => {
  let ctx = null, master, crowdG, crowdF, crowdG2, muted = false;
  try { muted = localStorage.getItem('mr_mute') === '1'; } catch (e) { }
  function noiseBuf(sec, pink) {
    const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (pink) { b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18; } else d[i] = w; }
    return b;
  }
  let nb, pb;
  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
    nb = noiseBuf(1.5, false); pb = noiseBuf(4, true);
    // crowd bed: pink noise, band-limited, with a babble layer
    const src = ctx.createBufferSource(); src.buffer = pb; src.loop = true;
    crowdF = ctx.createBiquadFilter(); crowdF.type = 'bandpass'; crowdF.frequency.value = 700; crowdF.Q.value = 0.6;
    crowdG = ctx.createGain(); crowdG.gain.value = 0;
    src.connect(crowdF); crowdF.connect(crowdG); crowdG.connect(master); src.start();
    const src2 = ctx.createBufferSource(); src2.buffer = pb; src2.loop = true; src2.playbackRate.value = 1.7;
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1800; f2.Q.value = 1.2;
    crowdG2 = ctx.createGain(); crowdG2.gain.value = 0.0;
    src2.connect(f2); f2.connect(crowdG2); crowdG2.connect(master); src2.start();
  }
  function crowdLevel(ex, wave) {
    if (!ctx) return;
    const t = ctx.currentTime;
    // no constant murmur (it read as static hiss): the crowd is only heard when it gets excited
    const loud = Math.max(0, ex - 0.35) / 0.65;
    crowdG.gain.setTargetAtTime(loud * (0.6 + wave * 0.15), t, 0.15);
    crowdF.frequency.setTargetAtTime(600 + ex * 900, t, 0.2);
    crowdG2.gain.setTargetAtTime(Math.max(0, ex - 0.35) * 0.5, t, 0.15);
  }
  function burst(dur, freq, q, gain, type = 'lowpass', at = 0) {
    if (!ctx) return;
    const t = ctx.currentTime + at, s = ctx.createBufferSource(); s.buffer = nb;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.05);
  }
  function tone(freq, dur, type = 'sine', gain = 0.2, at = 0, slide = 0) {
    if (!ctx) return;
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  /* ---------- athlete effort voices: a voice-like source (pitch with a little jitter) shaped by three vowel
     formants, plus breath noise and a touch of rasp. Women's voices sit about an octave higher, with formants ~17%
     higher; each athlete has their own pitch so a field of them doesn't sound like one person. ---------- */
  const VOWEL = { a: [800, 1250, 2600], u: [380, 900, 2400], e: [560, 1700, 2550], o: [520, 950, 2450], n: [300, 1100, 2500] };
  let raspCurve;
  function vox(v, o) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + (o.at || 0), d = o.dur, f0 = v.f0, fk = v.fem ? 1.17 : 1;
    const out = ctx.createGain(); out.gain.value = 1;
    if (!raspCurve) { raspCurve = new Float32Array(256); for (let i = 0; i < 256; i++) raspCurve[i] = Math.tanh((i / 128 - 1) * 2.2); }
    const rasp = ctx.createWaveShaper(); rasp.curve = raspCurve;
    // the voice: sawtooth with a pitch contour, slight vibrato and jitter
    const src = ctx.createOscillator(); src.type = 'sawtooth';
    const pc = o.pitch || [1, 1];
    src.frequency.setValueAtTime(f0 * pc[0], t);
    for (let i = 1; i < pc.length; i++) src.frequency.linearRampToValueAtTime(f0 * pc[i], t + d * i / (pc.length - 1));
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 5 + Math.random() * 3; lg.gain.value = f0 * (o.wobble || 0.015);
    lfo.connect(lg); lg.connect(src.frequency);
    const drive = ctx.createGain(); drive.gain.value = o.harsh ? 1.8 : 0.9;
    src.connect(drive);
    const sh = ctx.createGain(); sh.gain.value = 0.35; drive.connect(o.harsh ? rasp : sh); if (o.harsh) rasp.connect(sh);
    // vowel formants (parallel band-passes), gliding from one vowel to the next
    const V0 = VOWEL[o.vowel[0]], V1 = VOWEL[o.vowel[1] || o.vowel[0]];
    [1, 0.5, 0.22].forEach((gk, k) => {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = k ? 9 : 6;
      bp.frequency.setValueAtTime(V0[k] * fk, t); bp.frequency.linearRampToValueAtTime(V1[k] * fk, t + d * 0.6);
      const g = ctx.createGain(); g.gain.value = gk * 2.4; sh.connect(bp); bp.connect(g); g.connect(out);
    });
    // breath: an aspirated onset ('h') and some air through the whole sound
    const n = ctx.createBufferSource(); n.buffer = nb; const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1800 * fk; nf.Q.value = 0.8;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(o.breath || 0.12, t); ng.gain.linearRampToValueAtTime((o.breath || 0.12) * 0.35, t + Math.min(0.08, d * 0.3));
    n.connect(nf); nf.connect(ng); ng.connect(out);
    // loudness envelope: quick attack, a held middle, falling off
    const env = ctx.createGain(), g0 = (o.gain || 0.5) * (v.vol || 1);
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(g0, t + (o.attack || 0.025));
    env.gain.setValueAtTime(g0, t + d * (o.hold || 0.45)); env.gain.exponentialRampToValueAtTime(0.0001, t + d);
    out.connect(env); env.connect(master);
    src.start(t); lfo.start(t); n.start(t); src.stop(t + d + 0.05); lfo.stop(t + d + 0.05); n.stop(t + d + 0.05);
  }
  const EFFORT = {
    jump: v => vox(v, { dur: 0.22, vowel: 'ua', pitch: [1.05, 1.25, 1.1], gain: 0.42, breath: 0.25 }),                       // "hup!"
    throw: v => vox(v, { dur: 0.5, vowel: 'aa', pitch: [1.3, 1.35, 0.95], gain: 0.55, harsh: 1, breath: 0.2, hold: 0.35 }),   // "HAAH!"
    heave: v => vox(v, { dur: 0.75, vowel: 'oa', pitch: [1.15, 1.45, 1.0], gain: 0.6, harsh: 1, breath: 0.22, hold: 0.5 }),  // long throws: hammer, discus
    strain: v => vox(v, { dur: 1.1, vowel: 'nu', pitch: [0.95, 1.05, 1.18], gain: 0.3, harsh: 1, wobble: 0.04, breath: 0.08, attack: 0.15, hold: 0.7 }),   // "nnngh"
    lift: v => vox(v, { dur: 0.38, vowel: 'ea', pitch: [1.2, 1.4, 1.05], gain: 0.55, harsh: 1, breath: 0.18 }),             // "HYAH!"
    punch: v => vox(v, { dur: 0.1, vowel: 'uu', pitch: [1.1, 0.95], gain: 0.22, breath: 0.45, attack: 0.008 }),             // "tss"
    hit: v => vox(v, { dur: 0.2, vowel: 'oo', pitch: [1.0, 0.8], gain: 0.3, breath: 0.35 }),                               // "oof"
  };
  const _lastFx = new Map();
  /* an athlete's voice, from their sex and number (stable across the session) */
  function voiceOf(ath) {
    const o = (ath && ath.o) || {}, fem = !!o.bt, k = ((o.number || 7) * 2654435761 >>> 0) % 1000 / 1000;
    return { fem, f0: fem ? 205 + k * 70 : 105 + k * 40, vol: 0.85 + k * 0.3 };
  }
  function effort(ath, kind) {
    const f = EFFORT[kind]; if (!f || !ctx) return;
    const now = ctx.currentTime, key = ath || 0; if (now - (_lastFx.get(key) || 0) < 0.12) return; _lastFx.set(key, now);
    f(voiceOf(ath));
  }
  const A = {
    init, crowdLevel, effort,
    gun() { burst(0.5, 3000, 0.4, 1.2); burst(1.2, 400, 0.6, 0.6); tone(90, 0.25, 'sine', 0.6, 0, 0.5); },
    tap() { tone(1500, 0.03, 'square', 0.03); },
    beep(hi) { tone(hi ? 1320 : 880, 0.12, 'sine', 0.18); },
    cheer(n = 1) { burst(2.2 * n, 1400, 0.5, 0.35 * n, 'bandpass'); burst(1.6 * n, 900, 0.7, 0.25 * n, 'bandpass', 0.05); },
    ooh() { tone(330, 0.9, 'sawtooth', 0.04, 0, 0.7); burst(1.0, 500, 1.5, 0.2, 'bandpass'); },
    thud() { tone(70, 0.3, 'sine', 0.5, 0, 0.6); burst(0.25, 300, 0.7, 0.4); },
    boom(dist = 40) { const g = Math.max(0.08, Math.min(0.5, 14 / (dist + 10))); tone(55, 0.9, 'sine', g, 0, 0.5); burst(0.6, 600, 0.6, g * 0.8); [0.25, 0.4, 0.55, 0.7].forEach(t => burst(0.05, 3000 + Math.random() * 2000, 1, g * 0.35, 'highpass', t + Math.random() * 0.1)); },
    bell() { [0, 0.42, 0.84].forEach(t => { tone(1180, 1.1, 'triangle', 0.3, t, 0.995); tone(2370, 0.7, 'sine', 0.12, t); tone(590, 1.2, 'sine', 0.18, t); }); },
    punch() { tone(110 + Math.random() * 50, 0.12, 'sine', 0.45, 0, 0.5); burst(0.08, 900 + Math.random() * 600, 0.8, 0.35); },
    clank() { tone(220, 0.6, 'triangle', 0.25, 0, 0.98); tone(447, 0.4, 'triangle', 0.12); burst(0.3, 2500, 1, 0.3, 'highpass'); tone(60, 0.4, 'sine', 0.5, 0, 0.6); },
    whoosh() { burst(0.6, 1200, 2, 0.35, 'bandpass'); },
    sand() { burst(0.5, 900, 0.5, 0.45); },
    fanfare() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.5, 'triangle', 0.16, i * 0.16)); tone(1047, 1.2, 'triangle', 0.14, 0.7); tone(784, 1.2, 'triangle', 0.1, 0.7); },
    fail() { tone(300, 0.35, 'square', 0.08, 0, 0.6); tone(200, 0.5, 'square', 0.08, 0.3, 0.6); },
    hurdle() { tone(160, 0.2, 'triangle', 0.3, 0, 0.7); burst(0.2, 1800, 1, 0.3, 'bandpass'); },
    say(text) {
      if (muted || !window.speechSynthesis) return;
      try { const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; u.pitch = 0.9; u.volume = 0.9; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { }
    },
    toggle() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.8; try { localStorage.setItem('mr_mute', muted ? '1' : '0'); } catch (e) { } if (muted && window.speechSynthesis) speechSynthesis.cancel(); return !muted; },
    get muted() { return muted; }
  };
  return A;
})();
