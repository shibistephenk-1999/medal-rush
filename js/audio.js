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
    setTimeout(loadVox, 500);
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
  let lastEx = -1, lastWave = -1;
  function crowdLevel(ex, wave) {
    // called every frame: only schedule new ramps when the level really moved (each call queues automation events)
    if (!ctx || (Math.abs(ex - lastEx) < 0.01 && Math.abs(wave - lastWave) < 0.02)) return;
    lastEx = ex; lastWave = wave;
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
  /* ---------- athlete effort voices: real recorded grunts (voice actors, CC BY / CC BY-SA, see assets/voices/CREDITS.txt).
     One woman's and one man's voice; each athlete gets a slightly different pitch so a field doesn't sound like one person,
     and never the same clip twice in a row. Clips load after the first click (audio unlock) and are tiny (~6 KB each). ---------- */
  const VOX = {
    f: { jump: ['f1_11', 'f1_23', 'f1_24', 'f1_25', 'f1_27', 'f1_28', 'f1_31', 'f1_32', 'f1_33', 'f1_34'], throw: ['f1_03', 'f1_29', 'f1_30', 'f1_35'], lift: ['f1_10', 'f1_12'] },
    m: { jump: ['m1_10', 'm1_19', 'm1_20', 'm1_26'], throw: ['m1_21', 'm1_22', 'm1_23', 'm1_28', 'm1_29', 'm1_30', 'm1_35', 'm1_36', 'm1_37'], lift: ['m1_24', 'm1_27', 'm1_34'] },
  };
  // game moment -> clip group, loudness, pitch nudge
  const EFFORT = { jump: ['jump', 0.85, 1], throw: ['throw', 1, 1], heave: ['throw', 1, 0.97], strain: ['lift', 0.8, 0.98], lift: ['lift', 1, 1], punch: ['jump', 0.45, 1.04], hit: ['jump', 0.7, 0.9] };
  const voxBuf = {}; let voxLoading = false;
  function loadVox() {
    if (voxLoading || !ctx) return; voxLoading = true;
    Object.values(VOX).forEach(g => Object.values(g).forEach(l => l.forEach(id => {
      fetch('assets/voices/' + id + '.mp3?v=1').then(r => r.arrayBuffer()).then(b => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no))).then(buf => { voxBuf[id] = buf; }).catch(() => { });
    })));
  }
  const _lastFx = new Map(), _lastClip = {};
  function voiceOf(ath) {
    const o = (ath && ath.o) || {}, k = ((o.number || 7) * 2654435761 >>> 0) % 1000 / 1000;
    return { sx: o.bt ? 'f' : 'm', rate: 0.94 + k * 0.12 };
  }
  function effort(ath, kind) {
    const e = EFFORT[kind]; if (!e || !ctx || muted) return;
    loadVox();
    const now = ctx.currentTime, key = ath || 0; if (now - (_lastFx.get(key) || 0) < 0.25) return;
    if (kind === 'punch' && Math.random() < 0.5) return;   // not every jab
    const v = voiceOf(ath), list = (VOX[v.sx][e[0]] || []).filter(id => voxBuf[id]); if (!list.length) return;
    let id = list[(Math.random() * list.length) | 0]; if (id === _lastClip[v.sx] && list.length > 1) id = list[(list.indexOf(id) + 1) % list.length];
    _lastClip[v.sx] = id; _lastFx.set(key, now);
    const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = voxBuf[id];
    src.playbackRate.value = v.rate * e[2] * (0.98 + Math.random() * 0.04);
    g.gain.value = 0.9 * e[1]; src.connect(g); g.connect(master); src.start();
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
