// MORPHWING sound: synthesized engine, morph servos, ring chimes, alarms.
// No audio files; everything is oscillators + filtered noise, started on
// the first user gesture so the page never autoplays.

export function createAudio() {
  let ctx = null, engine = null, engineGain = null, wind = null, windGain = null;
  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    engine = ctx.createOscillator();
    engine.type = 'sawtooth';
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass'; lowpass.frequency.value = 420;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engine.connect(lowpass).connect(engineGain).connect(ctx.destination);
    engine.start();
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    wind = ctx.createBufferSource();
    wind.buffer = buffer; wind.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass'; band.frequency.value = 900; band.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    wind.connect(band).connect(windGain).connect(ctx.destination);
    wind.start();
    return true;
  }
  function blip(freq, dur, type = 'sine', gain = 0.16, slideTo = null) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type; osc.frequency.value = freq;
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + dur + 0.02);
  }
  return {
    unlock() { ensure(); },
    update(plane) {
      if (!ctx) return;
      const t = ctx.currentTime;
      engine.frequency.setTargetAtTime(52 + plane.throttle * 88 + plane.speed * 0.22, t, 0.08);
      engineGain.gain.setTargetAtTime(plane.crashed ? 0 : 0.028 + plane.throttle * 0.05, t, 0.1);
      windGain.gain.setTargetAtTime(Math.min(0.11, plane.speed / 1500), t, 0.15);
    },
    morph() { blip(220, 0.9, 'triangle', 0.12, 660); blip(110, 0.9, 'sine', 0.08, 330); },
    ring() { blip(880, 0.22, 'sine', 0.16); setTimeout(() => blip(1318, 0.3, 'sine', 0.14), 90); },
    legDone() { [659, 880, 1174].forEach((f, i) => setTimeout(() => blip(f, 0.34, 'triangle', 0.15), i * 110)); },
    alarm() { blip(1180, 0.16, 'square', 0.05); },
    splash() { blip(320, 0.5, 'sine', 0.14, 90); },
    thud() { blip(74, 0.4, 'sine', 0.24, 42); },
  };
}
