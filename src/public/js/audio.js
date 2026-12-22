// Warm procedural Web Audio holiday sound engine + optional ambient soundscapes
// Uses /audio/santa-hohoho.mp3 for the sleigh-click Santa voice (CSP media-src 'self').

const MUTE_KEY = 'santa_audio_muted';
const AMBIENT_KEY = 'santa_ambient_mode'; // 'off' | 'fireplace' | 'wind'
const SANTA_VOICE_URL = '/audio/santa-hohoho.mp3';

let ctx = null;
let bus = null;
let noiseWhiteBuf = null;
let noisePinkBuf = null;
let santaVoiceAudio = null;
let ambientState = { mode: 'off', nodes: [], timerId: null };
let lifecycleBound = false;

export function isMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setMuted(muted) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage failures
  }
  if (ctx && bus) {
    const target = muted ? 0.0001 : 0.82;
    bus.master.gain.setTargetAtTime(target, ctx.currentTime, 0.06);
  }
  if (muted) {
    pauseAmbientNodes();
    if (santaVoiceAudio && !santaVoiceAudio.paused) {
      santaVoiceAudio.pause();
      santaVoiceAudio.currentTime = 0;
    }
  } else if (getAmbientMode() !== 'off') {
    startAmbientInternal(getAmbientMode());
  }
}

export function getAmbientMode() {
  try {
    const saved = localStorage.getItem(AMBIENT_KEY);
    if (saved === 'fireplace' || saved === 'wind' || saved === 'off') return saved;
  } catch {
    // Ignore storage failures
  }
  return 'off';
}

export function setAmbientMode(mode) {
  const safe = mode === 'fireplace' || mode === 'wind' ? mode : 'off';
  try {
    localStorage.setItem(AMBIENT_KEY, safe);
  } catch {
    // Ignore storage failures
  }
  pauseAmbientNodes();
  if (safe !== 'off' && !isMuted()) {
    startAmbientInternal(safe);
  }
  return safe;
}

function buildVelvetNoiseIR(audioCtx, durationSec = 2.0, preDelayMs = 28, density = 1300) {
  const sr = audioCtx.sampleRate;
  const length = Math.floor(sr * durationSec);
  const preDelaySamples = Math.floor((preDelayMs / 1000) * sr);
  const grid = Math.max(1, Math.floor(sr / density));
  const buffer = audioCtx.createBuffer(2, length, sr);

  for (let ch = 0; ch < 2; ch += 1) {
    const data = buffer.getChannelData(ch);
    for (let pos = preDelaySamples; pos < length; pos += grid) {
      const idx = pos + Math.floor(Math.random() * grid);
      if (idx >= length) break;
      const t = (idx - preDelaySamples) / Math.max(1, length - preDelaySamples);
      const decay = Math.exp(-6.91 * t);
      const sign = Math.random() < 0.5 ? -1 : 1;
      data[idx] = sign * decay * 0.72;
    }
  }
  return buffer;
}

function getWhiteNoiseBuffer(audioCtx) {
  if (noiseWhiteBuf) return noiseWhiteBuf;
  const len = Math.floor(audioCtx.sampleRate * 1.5);
  const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseWhiteBuf = buf;
  return buf;
}

function getPinkNoiseBuffer(audioCtx) {
  if (noisePinkBuf) return noisePinkBuf;
  // Paul Kellet's -3 dB/oct pink noise filter
  const len = Math.floor(audioCtx.sampleRate * 5);
  const buf = audioCtx.createBuffer(2, len, audioCtx.sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const data = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i += 1) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.045;
      b6 = w * 0.115926;
    }
  }
  noisePinkBuf = buf;
  return buf;
}

function makeSoftClipCurve(k = 10) {
  const n = 256;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.tanh(x * (1 + k * 0.03));
  }
  return curve;
}

function ensureAudio() {
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;

  if (!ctx) {
    ctx = new AudioCtor();

    const dry = ctx.createGain();
    dry.gain.value = 0.8;

    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 1.0;

    const convolver = ctx.createConvolver();
    convolver.normalize = true;
    convolver.buffer = buildVelvetNoiseIR(ctx);

    const revLP = ctx.createBiquadFilter();
    revLP.type = 'lowpass';
    revLP.frequency.value = 4600;
    revLP.Q.value = 0.707;

    const revHS = ctx.createBiquadFilter();
    revHS.type = 'highshelf';
    revHS.frequency.value = 2600;
    revHS.gain.value = -4;

    const wet = ctx.createGain();
    wet.gain.value = 0.34;

    const masterLP = ctx.createBiquadFilter();
    masterLP.type = 'lowpass';
    masterLP.frequency.value = 11000;
    masterLP.Q.value = 0.707;

    const saturator = ctx.createWaveShaper();
    saturator.curve = makeSoftClipCurve(9);
    saturator.oversample = '4x';

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 20;
    comp.ratio.value = 3.5;
    comp.attack.value = 0.005;
    comp.release.value = 0.25;

    const master = ctx.createGain();
    master.gain.value = isMuted() ? 0.0001 : 0.82;

    dry.connect(masterLP);
    reverbSend.connect(convolver);
    convolver.connect(revLP);
    revLP.connect(revHS);
    revHS.connect(wet);
    wet.connect(masterLP);

    masterLP.connect(saturator);
    saturator.connect(comp);
    comp.connect(master);
    master.connect(ctx.destination);

    bus = { dry, reverbSend, master };
  }

  if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
    ctx.resume().catch(() => {});
  }

  if (!lifecycleBound) {
    lifecycleBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        pauseAmbientNodes();
      } else if (ctx && (ctx.state === 'suspended' || ctx.state === 'interrupted')) {
        ctx.resume().catch(() => {});
        if (!isMuted() && getAmbientMode() !== 'off') {
          startAmbientInternal(getAmbientMode());
        }
      } else if (!isMuted() && getAmbientMode() !== 'off' && ambientState.nodes.length === 0) {
        startAmbientInternal(getAmbientMode());
      }
    });
  }

  return { audio: ctx, bus };
}

function connectToBus(node, sendAmt = 0.35, pan = 0) {
  let out = node;
  if (ctx.createStereoPanner) {
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-0.8, Math.min(0.8, pan));
    node.connect(panner);
    out = panner;
  }
  out.connect(bus.dry);
  if (sendAmt > 0) {
    const s = ctx.createGain();
    s.gain.value = sendAmt;
    out.connect(s);
    s.connect(bus.reverbSend);
  }
}

// Warm celesta / glockenspiel voice with steel-bar modes + felt-hammer softening
function playCelestaNote(freq, { at = 0, vel = 0.55, decay = 1.9, pan = 0, reverb = 0.42, bright = false } = {}) {
  const start = ctx.currentTime + at;
  const voiceLP = ctx.createBiquadFilter();
  voiceLP.type = 'lowpass';
  voiceLP.Q.value = 0.8;
  const openCutoff = Math.min(12000, freq * (bright ? 7.5 : 5.4) * (0.65 + 0.35 * vel));
  const settledCutoff = Math.max(600, freq * (bright ? 2.8 : 2.1));
  voiceLP.frequency.setValueAtTime(openCutoff, start);
  voiceLP.frequency.exponentialRampToValueAtTime(settledCutoff, start + 0.2);

  connectToBus(voiceLP, reverb, pan);

  const partials = [
    { ratio: 1.0, detune: 0, gain: 0.22, dur: decay },
    { ratio: 1.0, detune: 3.5, gain: 0.055, dur: decay * 0.72 },
    { ratio: 2.0, detune: 0, gain: bright ? 0.03 : 0.048, dur: decay * 0.48 },
    { ratio: 2.76, detune: 0, gain: bright ? 0.075 : 0.034, dur: bright ? decay * 0.46 : decay * 0.24 },
    { ratio: 5.4, detune: 0, gain: bright ? 0.032 : 0.011, dur: bright ? decay * 0.2 : decay * 0.09 },
  ];

  const attack = bright ? 0.003 : 0.009;
  for (const p of partials) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * p.ratio, start);
    if (p.detune) osc.detune.setValueAtTime(p.detune, start);

    const peak = Math.max(0.0005, p.gain * vel);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(peak, start + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, start + attack + p.dur);

    osc.connect(g);
    g.connect(voiceLP);
    osc.start(start);
    osc.stop(start + attack + p.dur + 0.05);
  }
}

// Gentle layered sleigh bells: filtered noise rattle + staggered micro-bell FM pings
function playSleighBellShake({ at = 0, intensity = 0.55 } = {}) {
  const start = ctx.currentTime + at;
  const noiseBuf = getWhiteNoiseBuffer(ctx);

  // Layer 1: noise grit through highpass + 3 metallic bandpass resonances
  const grit = ctx.createBufferSource();
  grit.buffer = noiseBuf;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 1500;
  grit.connect(hp);

  const bands = [3200, 5200, 7400];
  for (const bf of bands) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = bf;
    bp.Q.value = 4.2;

    const g = ctx.createGain();
    const peak = 0.065 * intensity;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(peak, start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);

    hp.connect(bp);
    bp.connect(g);
    connectToBus(g, 0.36, (Math.random() - 0.5) * 0.45);
  }
  grit.start(start, Math.random() * 0.8, 0.3);

  // Layer 2: 6 staggered metallic micro-bells
  const baseFreqs = [2488, 2794, 3136, 3520, 3951, 4435];
  for (let i = 0; i < 6; i += 1) {
    const offset = Math.random() * 0.042;
    const t = start + offset;
    const cf = baseFreqs[i] * (1 + (Math.random() - 0.5) * 0.02);

    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const bellGain = ctx.createGain();

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(cf, t);
    mod.type = 'sine';
    mod.frequency.setValueAtTime(cf * 1.42, t);

    modGain.gain.setValueAtTime(320 * intensity, t);
    modGain.gain.exponentialRampToValueAtTime(0.01, t + 0.14);

    const dur = 0.12 + Math.random() * 0.1;
    const peak = 0.026 * intensity * (0.65 + Math.random() * 0.45);
    bellGain.gain.setValueAtTime(0.0001, t);
    bellGain.gain.linearRampToValueAtTime(peak, t + 0.004);
    bellGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(bellGain);
    connectToBus(bellGain, 0.44, (Math.random() - 0.5) * 0.55);

    carrier.start(t);
    mod.start(t);
    carrier.stop(t + dur + 0.04);
    mod.stop(t + dur + 0.04);
  }
}

function playPaperRustle({ at = 0, duration = 0.28, intensity = 0.45 } = {}) {
  const start = ctx.currentTime + at;
  const noiseBuf = getWhiteNoiseBuffer(ctx);
  const bursts = 5;

  for (let i = 0; i < bursts; i += 1) {
    const bt = start + (i / bursts) * (duration * 0.65) + Math.random() * 0.02;
    const bdur = 0.08 + Math.random() * 0.09;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1700 + Math.random() * 2400;
    bp.Q.value = 1.6;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, bt);
    g.gain.linearRampToValueAtTime(0.07 * intensity, bt + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, bt + bdur);

    src.connect(bp);
    bp.connect(g);
    connectToBus(g, 0.16, (Math.random() - 0.5) * 0.4);
    src.start(bt, Math.random() * 0.7, bdur + 0.03);
  }
}

function playLidPop({ at = 0.12 } = {}) {
  const start = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(190, start);
  osc.frequency.exponentialRampToValueAtTime(360, start + 0.032);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.linearRampToValueAtTime(0.14, start + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, start + 0.068);
  osc.connect(g);
  connectToBus(g, 0.22, 0);
  osc.start(start);
  osc.stop(start + 0.09);

  // Soft air puff
  const src = ctx.createBufferSource();
  src.buffer = getWhiteNoiseBuffer(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1250;
  bp.Q.value = 1.4;
  const pg = ctx.createGain();
  pg.gain.setValueAtTime(0.0001, start);
  pg.gain.linearRampToValueAtTime(0.06, start + 0.006);
  pg.gain.exponentialRampToValueAtTime(0.0001, start + 0.045);
  src.connect(bp);
  bp.connect(pg);
  connectToBus(pg, 0.12, 0);
  src.start(start, 0.2, 0.06);
}

// Public SFX API
export function playUnwrapChime() {
  if (isMuted() || !ensureAudio()) return;

  playPaperRustle({ at: 0, duration: 0.28, intensity: 0.55 });
  playLidPop({ at: 0.14 });

  // Fadd9 warm opening roll
  const chord1 = [
    { f: 349.23, p: -0.32 }, // F4
    { f: 523.25, p: -0.16 }, // C5
    { f: 783.99, p: 0.02 },  // G5
    { f: 880.0, p: 0.18 },   // A5
    { f: 1046.5, p: 0.34 },  // C6
  ];
  chord1.forEach((n, i) => {
    playCelestaNote(n.f, { at: 0.12 + i * 0.055, vel: 0.58 + i * 0.04, decay: 1.85, pan: n.p });
  });

  // Cmaj9(#11) luminous holiday bloom
  const chord2 = [
    { f: 261.63, p: -0.36, b: false }, // C4
    { f: 392.0, p: -0.22, b: false },  // G4
    { f: 493.88, p: -0.08, b: false }, // B4
    { f: 587.33, p: 0.04, b: false },  // D5
    { f: 659.25, p: 0.16, b: false },  // E5
    { f: 739.99, p: 0.26, b: true },   // F#5 (Lydian sparkle)
    { f: 783.99, p: 0.34, b: true },   // G5
    { f: 1318.51, p: 0.42, b: true },  // E6
  ];
  chord2.forEach((n, i) => {
    playCelestaNote(n.f, {
      at: 0.58 + i * 0.056,
      vel: i === chord2.length - 1 ? 0.52 : 0.62,
      decay: 2.35,
      pan: n.p,
      bright: n.b,
    });
  });

  playSleighBellShake({ at: 0.55, intensity: 0.46 });
  playSleighBellShake({ at: 0.92, intensity: 0.34 });
}

export function playGrandRevealChime() {
  if (isMuted() || !ensureAudio()) return;
  const notes = [523.25, 659.25, 783.99, 987.77, 1174.66, 1318.51];
  notes.forEach((f, i) => {
    playCelestaNote(f, {
      at: i * 0.08,
      vel: 0.56,
      decay: 2.4,
      pan: -0.3 + i * 0.12,
      bright: i >= 4,
    });
  });
  playSleighBellShake({ at: 0.32, intensity: 0.4 });
}

export function playSendChime() {
  if (isMuted() || !ensureAudio()) return;
  playCelestaNote(783.99, { at: 0, vel: 0.34, decay: 0.48, pan: 0.12 });
  playCelestaNote(987.77, { at: 0.068, vel: 0.3, decay: 0.62, pan: 0.22 });
}

export function playSaveChime() {
  if (isMuted() || !ensureAudio()) return;
  playCelestaNote(659.25, { at: 0, vel: 0.36, decay: 0.55, pan: -0.08 });
  playCelestaNote(783.99, { at: 0.075, vel: 0.32, decay: 0.72, pan: 0.1 });
}

export function playSoftTap() {
  if (isMuted() || !ensureAudio()) return;
  const start = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(440 + Math.random() * 55, start);
  osc.frequency.exponentialRampToValueAtTime(160, start + 0.036);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.linearRampToValueAtTime(0.09, start + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, start + 0.048);
  osc.connect(g);
  connectToBus(g, 0.08, 0);
  osc.start(start);
  osc.stop(start + 0.06);
}

export function playSoftPing() {
  playSaveChime();
}

export function playThemeShift(resolvedTheme) {
  if (isMuted() || !ensureAudio()) return;
  if (resolvedTheme === 'light') {
    // Gentle rising frost-morning sparkle
    playCelestaNote(659.25, { at: 0, vel: 0.24, decay: 0.55, pan: 0.05 });
    playCelestaNote(987.77, { at: 0.07, vel: 0.22, decay: 0.78, pan: 0.16, bright: true });
  } else {
    // Mellow descending twilight bell
    playCelestaNote(783.99, { at: 0, vel: 0.22, decay: 0.65, pan: 0.06 });
    playCelestaNote(523.25, { at: 0.085, vel: 0.24, decay: 0.95, pan: -0.1 });
  }
}

export function playSleighBellEasterEgg() {
  if (isMuted() || !ensureAudio()) return;
  playSleighBellShake({ at: 0, intensity: 0.42 });
  playSleighBellShake({ at: 0.24, intensity: 0.28 });
  playCelestaNote(1046.5, { at: 0.06, vel: 0.26, decay: 0.9, pan: 0.12, bright: true });
  playCelestaNote(1318.51, { at: 0.15, vel: 0.2, decay: 1.05, pan: 0.24, bright: true });
}

// Plays the recorded "Ho Ho Ho Merry Christmas" Santa clip when clicking the sleigh
export function playSantaHoHoHo() {
  if (isMuted()) return;
  try {
    if (!santaVoiceAudio) {
      santaVoiceAudio = new Audio(SANTA_VOICE_URL);
      santaVoiceAudio.preload = 'auto';
      santaVoiceAudio.volume = 0.78;
    }
    if (!santaVoiceAudio.paused && !santaVoiceAudio.ended) {
      return; // Let the current Santa clip finish cleanly without chopping it off
    }
    santaVoiceAudio.currentTime = 0;
    const playPromise = santaVoiceAudio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {});
    }
  } catch {
    playSleighBellEasterEgg();
  }
}

// Optional Ambient Engine (Fireplace crackle or Distant Winter Wind)
function pauseAmbientNodes() {
  if (ambientState.timerId !== null) {
    clearTimeout(ambientState.timerId);
    ambientState.timerId = null;
  }
  const now = ctx ? ctx.currentTime : 0;
  for (const item of ambientState.nodes) {
    try {
      if (item.gain) {
        item.gain.gain.setTargetAtTime(0.0001, now, 0.08);
      }
      if (item.src && ctx) {
        item.src.stop(now + 0.25);
      }
    } catch {
      // Ignore already-stopped nodes
    }
  }
  ambientState.nodes = [];
  ambientState.mode = 'off';
}

function startAmbientInternal(mode) {
  if (!ensureAudio()) return;
  pauseAmbientNodes();
  ambientState.mode = mode;

  const pink = getPinkNoiseBuffer(ctx);
  if (mode === 'fireplace') {
    const src = ctx.createBufferSource();
    src.buffer = pink;
    src.loop = true;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 460;
    lp.Q.value = 0.8;

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.28;
    lfoGain.gain.value = 140;
    lfo.connect(lfoGain);
    lfoGain.connect(lp.frequency);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.setTargetAtTime(0.22, ctx.currentTime, 0.35);

    src.connect(lp);
    lp.connect(g);
    g.connect(bus.master);
    src.start();
    lfo.start();
    ambientState.nodes.push({ src, gain: g }, { src: lfo });

    const white = getWhiteNoiseBuffer(ctx);
    const scheduleCrackle = () => {
      if (ambientState.mode !== 'fireplace' || document.hidden || isMuted()) return;
      const t = ctx.currentTime;
      const cSrc = ctx.createBufferSource();
      cSrc.buffer = white;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1600 + Math.random() * 2400;
      bp.Q.value = 3.2;
      const cg = ctx.createGain();
      const peak = 0.015 + Math.random() * 0.048;
      cg.gain.setValueAtTime(0.0001, t);
      cg.gain.linearRampToValueAtTime(peak, t + 0.002);
      cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.018 + Math.random() * 0.018);
      cSrc.connect(bp);
      bp.connect(cg);
      cg.connect(bus.master);
      cSrc.start(t, Math.random() * 1.1, 0.045);

      const nextDelay = 70 + Math.random() * 340;
      ambientState.timerId = setTimeout(scheduleCrackle, nextDelay);
    };
    ambientState.timerId = setTimeout(scheduleCrackle, 180);
  } else if (mode === 'wind') {
    const configs = [
      { base: 290, lfoHz: 0.16, sweep: 130, pan: -0.4 },
      { base: 370, lfoHz: 0.21, sweep: 165, pan: 0.4 },
    ];
    for (const cfg of configs) {
      const src = ctx.createBufferSource();
      src.buffer = pink;
      src.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = cfg.base;
      bp.Q.value = 3.0;

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = cfg.lfoHz;
      lfoGain.gain.value = cfg.sweep;
      lfo.connect(lfoGain);
      lfoGain.connect(bp.frequency);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.setTargetAtTime(0.14, ctx.currentTime, 0.5);

      src.connect(bp);
      bp.connect(g);
      if (ctx.createStereoPanner) {
        const panner = ctx.createStereoPanner();
        panner.pan.value = cfg.pan;
        g.connect(panner);
        panner.connect(bus.master);
      } else {
        g.connect(bus.master);
      }
      src.start();
      lfo.start();
      ambientState.nodes.push({ src, gain: g }, { src: lfo });
    }
  }
}
