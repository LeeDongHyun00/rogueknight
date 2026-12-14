// WebAudio-synthesised SFX (no files). Silent until the first user gesture; never in capture mode.
export function createAudio(ctx) {
  let ac = null, master = null, noiseBuf = null, enabled = false;
  let chimeStep = 0, chimeT = -9;
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16];
  const last = {};

  function init() {
    if (ac || ctx.capture) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ac = new AC();
      master = ac.createGain(); master.gain.value = 0.55;
      const comp = ac.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4;
      master.connect(comp); comp.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0); let s = 12345;
      for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = (s / 2147483647) * 2 - 1; }
      enabled = true;
    } catch { ac = null; }
  }
  const gesture = () => { init(); if (ac && ac.state === 'suspended') ac.resume(); };
  if (!ctx.capture) for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, gesture, { passive: true });

  function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
  function noise(t, dur, f0, f1, q, peak, type = 'bandpass') {
    const src = ac.createBufferSource(); src.buffer = noiseBuf; src.playbackRate.value = 1;
    const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ac.createGain(); env(g, t, 0.008, peak, dur);
    src.connect(f); f.connect(g); g.connect(master); src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
  }
  function tone(t, freq, dur, peak, type = 'sine', f1 = 0, a = 0.005) {
    const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ac.createGain(); env(g, t, a, peak, dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }

  const SFX = {
    swish: (t) => noise(t, 0.16, 2400, 500, 1.2, 0.18),
    swishHeavy: (t) => { noise(t, 0.24, 1800, 300, 1.0, 0.24); tone(t, 140, 0.2, 0.05, 'triangle', 70); },
    hit: (t) => { tone(t, 150, 0.12, 0.28, 'sine', 55); noise(t, 0.06, 3500, 1200, 0.8, 0.16, 'highpass'); },
    hitHeavy: (t) => { tone(t, 120, 0.2, 0.36, 'sine', 40); noise(t, 0.1, 2800, 700, 0.7, 0.22); },
    hitBoss: (t) => { tone(t, 220, 0.35, 0.08, 'triangle', 180); tone(t, 331, 0.3, 0.05, 'sine'); },
    hurt: (t) => { tone(t, 90, 0.25, 0.35, 'sine', 45); noise(t, 0.15, 900, 200, 0.7, 0.18, 'lowpass'); },
    dodge: (t) => noise(t, 0.22, 600, 1600, 0.9, 0.1),
    glint: (t) => { tone(t, 2600, 0.12, 0.018, 'sine', 3400); },
    enemySwing: (t) => noise(t, 0.14, 1600, 400, 1.4, 0.09),
    bolt: (t) => { noise(t, 0.3, 900, 3000, 3, 0.05); },
    shard: (t) => {
      if (t - chimeT > 0.9) chimeStep = 0;
      chimeT = t;
      const n = PENTA[Math.min(PENTA.length - 1, chimeStep++)];
      const f = 880 * Math.pow(2, n / 12);
      tone(t, f, 0.35, 0.045, 'sine'); tone(t, f * 2.01, 0.2, 0.015, 'sine');
    },
    level: (t) => { [0, 4, 7, 12].forEach((n, i) => tone(t + i * 0.07, 523 * Math.pow(2, n / 12), 0.7, 0.06, 'sine')); },
    lantern: (t) => { tone(t, 98, 2.6, 0.16, 'sine', 0, 0.01); tone(t, 196.5, 2.0, 0.06, 'sine'); tone(t, 293, 1.4, 0.035, 'sine'); tone(t, 523, 1.0, 0.02, 'triangle'); },
    finisher: (t) => { tone(t, 82, 0.5, 0.42, 'sine', 32); noise(t, 0.3, 2200, 260, 0.8, 0.26); tone(t + 0.02, 1320, 0.6, 0.035, 'sine', 990); },
    perfect: (t) => { tone(t, 1175, 0.45, 0.045, 'sine', 1568); tone(t + 0.05, 1760, 0.5, 0.03, 'sine'); noise(t, 0.25, 4000, 1500, 2, 0.05, 'highpass'); },
    ward: (t) => { tone(t, 1760, 0.5, 0.05, 'sine'); tone(t, 2637, 0.4, 0.03, 'sine'); },
    wave: (t) => noise(t, 0.4, 1200, 4000, 2, 0.1),
    select: (t) => { tone(t, 660, 0.25, 0.05, 'sine'); tone(t + 0.06, 990, 0.3, 0.04, 'sine'); },
    boss: (t) => { tone(t, 55, 3.0, 0.3, 'sawtooth', 40, 0.3); noise(t, 2.5, 200, 60, 0.5, 0.12, 'lowpass'); },
    victory: (t) => { [0, 7, 12, 16, 19].forEach((n, i) => tone(t + i * 0.16, 392 * Math.pow(2, n / 12), 1.6, 0.06, 'sine')); },
    defeat: (t) => { tone(t, 110, 2.5, 0.15, 'sine', 55, 0.05); },
  };

  return {
    play(name) {
      if (!enabled || !ac || ac.state !== 'running') return;
      const t = ac.currentTime;
      if (last[name] !== undefined && t - last[name] < 0.035) return;
      last[name] = t;
      try { SFX[name]?.(t); } catch {}
    },
    get enabled() { return enabled; },
  };
}
