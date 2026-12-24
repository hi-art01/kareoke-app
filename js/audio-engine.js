import { midiToFreq } from './pitch.js';

const TAU = Math.PI * 2;
const MIX = {
  drums: 0.9,
  bass: 0.96,
  chord: 1,
  pad: 0.95,
  arp: 1,
  delayWet: 0.2,
  delayFeedback: 0.26,
  master: 0.82,
};

function makeNoise(ctx, seconds = 2) {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x2f6e2b1;
  for (let i = 0; i < data.length; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return buffer;
}

function makeDistortionCurve(amount = 3.2) {
  const curve = new Float32Array(2048);
  for (let i = 0; i < curve.length; i += 1) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * amount) * 0.82;
  }
  return curve;
}

function normalizeAudio(buffer, { targetRms = 0.12, ceiling = 0.93, maxBoost = 3.2 } = {}) {
  let peak = 0;
  let sumSquares = 0;
  let count = 0;
  for (let c = 0; c < buffer.numberOfChannels; c += 1) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i += 1) {
      const v = Math.abs(data[i]);
      if (v > peak) peak = v;
      sumSquares += data[i] * data[i];
      count += 1;
    }
  }
  if (peak < 1e-6 || count === 0) return buffer;
  const rms = Math.sqrt(sumSquares / count);
  const scale = Math.min(ceiling / peak, targetRms / Math.max(rms, 1e-5), maxBoost);
  for (let c = 0; c < buffer.numberOfChannels; c += 1) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i += 1) data[i] *= scale;
  }
  return buffer;
}

function parseStepPattern(pattern) {
  const events = [];
  let current = null;
  for (let step = 0; step < pattern.length; step += 1) {
    const ch = pattern[step];
    if (ch === '-' && current) {
      current.len += 1;
    } else if (ch === '.' || ch === ' ') {
      current = null;
    } else {
      current = { step, len: 1, char: ch };
      events.push(current);
    }
  }
  return events;
}

function playStepHits(barStart, stepLen, pattern, callback) {
  if (!pattern) return;
  for (let step = 0; step < pattern.length && step < 16; step += 1) {
    const ch = pattern[step];
    if (ch === '.' || ch === '-' || ch === ' ') continue;
    let velocity = 1;
    if (ch === 'o') velocity = 0.52;
    else if (ch === 'X') velocity = 0.82;
    else if (ch === 'g') velocity = 0.32;
    callback(barStart + step * stepLen, velocity, step);
  }
}

const DRUM_STYLES = {
  synthpop: {
    verse: { kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.58 },
    intro: { kick: 'x...x...x...x...', hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.52, openHat: '..o...o...o...o.', openVel: 0.3 },
    chorus: { kick: 'x...x...x...x...', snare: '....x.......x...', clap: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.76, openHat: '..o...o...o...o.', openVel: 0.48, crash: true },
    bridge: { kick: 'x...x...x...x...', snare: '....x.......x...', clap: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.6 },
    outro: { kick: 'x...x...x...x...', hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.45, openHat: '..o...o...o...o.', openVel: 0.28 },
  },
  indie: {
    verse: { kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.46, shaker: 'o.o.o.o.o.o.o.o.', shakerVel: 0.7 },
    intro: { kick: 'x.......x.x.....', hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.5, shaker: 'o.o.o.o.o.o.o.o.', shakerVel: 0.8 },
    chorus: { kick: 'x.......x.x.....', snare: '....x.......x...', clap: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.64, shaker: 'xoxoxoxoxoxoxoxo', shakerVel: 0.92, crash: true, openHat: '..o...o...o...o.', openVel: 0.34 },
    bridge: { kick: 'x.......x.x.....', clap: '....x.......x...', shaker: 'o.o.o.o.o.o.o.o.', shakerVel: 0.85, hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.38 },
    outro: { kick: 'x.......x.x.....', hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.4, shaker: 'o.o.o.o.o.o.o.o.', shakerVel: 0.65 },
  },
  dreampop: {
    verse: { kick: 'x.......x.......', snare: '....o.......o...', snareVel: 0.62, shaker: 'o.o.o.o.o.o.o.o.', shakerVel: 0.72, hat: 'x...x...x...x...', hatVel: 0.28 },
    intro: { kick: 'x.......x.......', shaker: 'o.o.o.o.o.o.o.o.', shakerVel: 0.68, hat: 'x...x...x...x...', hatVel: 0.26 },
    chorus: { kick: 'x...x...x...x...', snare: '....x.......x...', snareVel: 0.8, hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.48, shaker: 'o.o.o.o.o.o.o.o.', shakerVel: 0.85, crash: true },
    bridge: { kick: 'x.......x.......', snare: '....o.......o...', snareVel: 0.54, shaker: 'o.o.o.o.o.o.o.o.', shakerVel: 0.65, hat: 'x...x...x...x...', hatVel: 0.22 },
    outro: { kick: 'x.......x.......', shaker: 'o.o.o.o.o.o.o.o.', shakerVel: 0.6, hat: 'x...x...x...x...', hatVel: 0.24 },
  },
  rock: {
    verse: { kick: 'x..x....x..x....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.62 },
    intro: { kick: 'x..x....x..x....', hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.6, snare: '....x.......x...' },
    chorus: { kick: 'x..x..x.x..x..x.', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.8, openHat: '..o...o...o...o.', openVel: 0.38, crash: true },
    bridge: { kick: 'x.......x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.55, crash: true },
    outro: { kick: 'x..x....x..x....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.58, crash: true },
  },
  disco: {
    verse: { kick: 'x...x...x...x...', snare: '....x.......x...', clap: '....o.......o...', openHat: '..o...o...o...o.', openVel: 0.56, hat: 'o.o.o.o.o.o.o.o.', hatVel: 0.44 },
    intro: { kick: 'x...x...x...x...', openHat: '..o...o...o...o.', openVel: 0.55, hat: 'o.o.o.o.o.o.o.o.', hatVel: 0.42, clap: '....o.......o...' },
    chorus: { kick: 'x...x...x...x...', snare: '....x.......x...', clap: '....x.......x...', openHat: '..x...x...x...x.', openVel: 0.66, hat: 'xoxoxoxoxoxoxoxo', hatVel: 0.5, shaker: 'o.o.o.o.o.o.o.o.', shakerVel: 0.8, crash: true },
    bridge: { kick: 'x...x...x...x...', clap: '....x.......x...', openHat: '..x...x...x...x.', openVel: 0.6, hat: 'o.o.o.o.o.o.o.o.', hatVel: 0.42, shaker: 'o.o.o.o.o.o.o.o.', shakerVel: 0.78 },
    outro: { kick: 'x...x...x...x...', openHat: '..o...o...o...o.', openVel: 0.46, hat: 'o.o.o.o.o.o.o.o.', hatVel: 0.38, clap: '....o.......o...' },
  },
  citypop: {
    verse: { kick: 'x.......x.x.....', snare: '....o.......o...', snareVel: 0.72, hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.42, shaker: 'o.o.o.o.o.o.o.o.', shakerVel: 0.72 },
    intro: { kick: 'x.......x.x.....', hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.38, shaker: 'o.o.o.o.o.o.o.o.', shakerVel: 0.66 },
    chorus: { kick: 'x.......x.x.....', snare: '....x.......x...', snareVel: 0.82, hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.55, openHat: '..o...o...o...o.', openVel: 0.34, shaker: 'xoxoxoxoxoxoxoxo', shakerVel: 0.82, crash: true },
    bridge: { kick: 'x.......x.x.....', snare: '....o.......o...', snareVel: 0.68, hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.38, shaker: 'o.o.o.o.o.o.o.o.', shakerVel: 0.7 },
    outro: { kick: 'x.......x.x.....', hat: 'x.x.x.x.x.x.x.x.', hatVel: 0.36, shaker: 'o.o.o.o.o.o.o.o.', shakerVel: 0.6 },
  },
};

function createNoiseSource(ctx, noise, t, duration, offsetSeed = 0) {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const maxOffset = Math.max(0, noise.duration - duration - 0.02);
  const offset = maxOffset > 0 ? Math.abs(Math.sin((t + offsetSeed) * 12.9898) * 43758.5453) % maxOffset : 0;
  src.start(t, offset, duration);
  return src;
}

function scheduleDrums(ctx, drums, drumsBus, noise, song) {
  const style = DRUM_STYLES[song.arrangement.style] || DRUM_STYLES.synthpop;
  const stepLen = song.beatSec / 4;
  const barLen = 16 * stepLen;

  const kick = (t, vel) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(148, t);
    osc.frequency.exponentialRampToValueAtTime(47, t + 0.115);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.95 * vel, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
    osc.connect(gain).connect(drumsBus);
    osc.start(t);
    osc.stop(t + 0.4);
  };

  const snare = (t, vel) => {
    const dur = 0.24;
    const src = createNoiseSource(ctx, noise, t, dur, 1.3);
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 1750;
    hp.Q.value = 0.7;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.linearRampToValueAtTime(0.32 * vel, t + 0.002);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    src.connect(hp).connect(ng).connect(drumsBus);

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(195, t);
    osc.frequency.exponentialRampToValueAtTime(122, t + 0.1);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.linearRampToValueAtTime(0.2 * vel, t + 0.003);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.connect(og).connect(drumsBus);
    osc.start(t);
    osc.stop(t + 0.16);
  };

  const clap = (t, vel) => {
    [0, 0.012, 0.025].forEach((delay, i) => {
      const src = createNoiseSource(ctx, noise, t + delay, 0.16, 2.7 + i);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1250;
      bp.Q.value = 1.2;
      const gain = ctx.createGain();
      const peak = (i === 2 ? 0.2 : 0.12) * vel;
      const decay = i === 2 ? 0.17 : 0.035;
      gain.gain.setValueAtTime(0.0001, t + delay);
      gain.gain.linearRampToValueAtTime(peak, t + delay + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + delay + decay);
      src.connect(bp).connect(gain).connect(drumsBus);
    });
  };

  const hat = (t, vel, open = false) => {
    const decay = open ? 0.25 : 0.045;
    const src = createNoiseSource(ctx, noise, t, decay + 0.03, open ? 4.1 : 0.2);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = open ? 6800 : 7600;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime((open ? 0.14 : 0.145) * vel, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    src.connect(hp).connect(gain).connect(drumsBus);
  };

  const shaker = (t, vel) => {
    const src = createNoiseSource(ctx, noise, t, 0.09, 5.5);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 5200;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.075 * vel, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
    src.connect(hp).connect(gain).connect(drumsBus);
  };

  const crash = (t, vel) => {
    const dur = 1.25;
    const src = createNoiseSource(ctx, noise, t, dur, 6.4);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3600;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.2 * vel, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur - 0.02);
    src.connect(hp).connect(gain).connect(drumsBus);
  };

  for (let bar = 0; bar < song.totalBars; bar += 1) {
    const section = song.sections.find((s) => bar >= s.startBar && bar < s.startBar + s.bars);
    const type = section ? section.type : 'verse';
    const cfg = style[type] || style.verse;
    const barStart = bar * barLen;
    const firstOfSection = section && bar === section.startBar;
    const isLastBar = bar === song.totalBars - 1;

    playStepHits(barStart, stepLen, cfg.kick, (t, vel) => kick(t, vel));
    playStepHits(barStart, stepLen, cfg.snare, (t, vel) => snare(t, vel * (cfg.snareVel ?? 1)));
    playStepHits(barStart, stepLen, cfg.clap, (t, vel) => clap(t, vel));
    playStepHits(barStart, stepLen, cfg.hat, (t, vel) => hat(t, vel * (cfg.hatVel ?? 0.6), false));
    playStepHits(barStart, stepLen, cfg.openHat, (t, vel) => hat(t, vel * (cfg.openVel ?? 0.45), true));
    playStepHits(barStart, stepLen, cfg.shaker, (t, vel) => shaker(t, vel * (cfg.shakerVel ?? 0.7)));
    if (cfg.crash && firstOfSection && !isLastBar) crash(barStart, 0.85);
    if (isLastBar) crash(barStart, 0.55);
    if (type === 'verse' && bar === section.startBar + section.bars - 1 && style[type].snare && cfg !== style.intro) {
      // light snare pickup into the chorus
      snare(barStart + 14 * stepLen, 0.32);
      snare(barStart + 15 * stepLen, 0.45);
    }
  }
}

function chordIntervals(chord, arr) {
  const third = chord[1] === 'm' ? 3 : 4;
  if (arr.chordStyle === 'distort') return [0, 7, 12, 19];
  if (arr.chordExt) return [0, third, 7, chord[1] === 'm' ? 10 : 11];
  return [0, third, 7, 12];
}

function scheduleBass(ctx, bassBus, song, transpose) {
  const arr = song.arrangement;
  const style = arr.style;
  const events = parseStepPattern(arr.bassPattern || 'R---R---R---R---');
  const stepLen = song.beatSec / 4;
  const barLen = 16 * stepLen;
  const offsetMap = { R: 0, O: 12, F: 7, L: -12 };
  const cutoffByStyle = { rock: 1150, disco: 950, dreampop: 480, citypop: 680, indie: 640, synthpop: 780 };
  const baseCutoff = cutoffByStyle[style] || 700;
  const sectionEnergy = { intro: 0.82, verse: 0.88, chorus: 1, bridge: 0.82, outro: 0.72 };

  for (let bar = 0; bar < song.totalBars; bar += 1) {
    const section = song.sections.find((s) => bar >= s.startBar && bar < s.startBar + s.bars);
    const type = section ? section.type : 'verse';
    const energy = sectionEnergy[type] ?? 0.9;
    const chord = song.chords[bar % song.chords.length];
    const rootPc = (((song.keyPc + chord[0] + transpose) % 12) + 12) % 12;
    const rootMidi = 36 + rootPc;
    const barStart = bar * barLen;

    for (const event of events) {
      const semis = offsetMap[event.char] ?? 0;
      const t = barStart + event.step * stepLen;
      const dur = Math.max(0.09, event.len * stepLen * 0.88);
      const freq = midiToFreq(rootMidi + semis);
      const accent = event.step === 0 ? 1 : event.step % 4 === 0 ? 0.92 : 0.82;
      const peak = 0.27 * accent * energy;
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.Q.value = style === 'rock' ? 2.4 : 1.3;
      filt.frequency.setValueAtTime(baseCutoff * (style === 'disco' ? 1.7 : 1.25) * accent, t);
      filt.frequency.exponentialRampToValueAtTime(baseCutoff * (style === 'dreampop' ? 0.7 : 0.42), t + Math.max(0.12, dur + 0.06));
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.007);
      gain.gain.setValueAtTime(peak * 0.82, t + Math.max(0.03, dur * 0.55));
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.055);
      filt.connect(gain).connect(bassBus);

      const saw = ctx.createOscillator();
      saw.type = style === 'dreampop' || style === 'citypop' ? 'triangle' : 'sawtooth';
      saw.frequency.value = freq;
      saw.detune.value = -4;
      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.value = freq;
      const subGain = ctx.createGain();
      subGain.gain.value = style === 'dreampop' ? 0.7 : 0.55;
      const sawGain = ctx.createGain();
      sawGain.gain.value = 0.72;
      saw.connect(sawGain).connect(filt);
      sub.connect(subGain).connect(filt);
      saw.start(t);
      sub.start(t);
      saw.stop(t + dur + 0.08);
      sub.stop(t + dur + 0.08);
    }
  }
}

function schedulePad(ctx, padBus, song, transpose) {
  const arr = song.arrangement;
  if (!arr.pad) return;
  const energyBySection = { intro: 0.72, verse: 0.74, chorus: 0.98, bridge: 0.8, outro: 0.62 };
  const gainScale = (arr.padLevel ?? 0.22) * 0.9;
  for (let bar = 0; bar < song.totalBars; bar += 1) {
    const barStart = bar * song.barSec;
    if (barStart > song.duration - 0.8) continue;
    const section = song.sections.find((s) => bar >= s.startBar && bar < s.startBar + s.bars);
    const type = section ? section.type : 'verse';
    const energy = energyBySection[type] ?? 0.8;
    const chord = song.chords[bar % song.chords.length];
    const rootPc = (((song.keyPc + chord[0] + transpose) % 12) + 12) % 12;
    const rootMidi = 52 + rootPc;
    const intervals = chordIntervals(chord, { ...arr, chordExt: false, chordStyle: 'pad' });
    const notes = intervals.map((i) => rootMidi + i);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(type === 'chorus' ? 1700 : 1250, barStart);
    filter.Q.value = 0.6;
    const gain = ctx.createGain();
    const peak = gainScale * energy;
    gain.gain.setValueAtTime(0.0001, barStart);
    gain.gain.linearRampToValueAtTime(peak, barStart + Math.min(0.45, song.beatSec * 0.55));
    gain.gain.setValueAtTime(peak, barStart + song.barSec - 0.12);
    gain.gain.exponentialRampToValueAtTime(0.0001, barStart + song.barSec + 0.35);
    filter.connect(gain).connect(padBus);

    notes.forEach((midi, index) => {
      const freq = midiToFreq(midi);
      const oscA = ctx.createOscillator();
      oscA.type = 'triangle';
      oscA.frequency.value = freq;
      oscA.detune.value = -5;
      const oscB = ctx.createOscillator();
      oscB.type = 'sawtooth';
      oscB.frequency.value = freq;
      oscB.detune.value = 6;
      const aGain = ctx.createGain();
      aGain.gain.value = 0.55;
      const bGain = ctx.createGain();
      bGain.gain.value = 0.17;
      oscA.connect(aGain).connect(filter);
      oscB.connect(bGain).connect(filter);
      oscA.start(barStart);
      oscB.start(barStart);
      oscA.stop(barStart + song.barSec + 0.4);
      oscB.stop(barStart + song.barSec + 0.4);
    });
  }
}

function scheduleChords(ctx, chordBus, song, transpose) {
  const arr = song.arrangement;
  const hits = arr.chordHits || [[0, 0.8, 0.8]];
  const energyBySection = { intro: 0.78, verse: 0.8, chorus: 1, bridge: 0.84, outro: 0.7 };
  const levelScale = (arr.chordLevel ?? 0.5) / 0.5;
  const style = arr.chordStyle || 'stab';
  const distortion = makeDistortionCurve(3.2);

  for (let bar = 0; bar < song.totalBars; bar += 1) {
    const section = song.sections.find((s) => bar >= s.startBar && bar < s.startBar + s.bars);
    const type = section ? section.type : 'verse';
    const energy = energyBySection[type] ?? 0.85;
    const chord = song.chords[bar % song.chords.length];
    const rootPc = (((song.keyPc + chord[0] + transpose) % 12) + 12) % 12;
    const rootMidi = 52 + rootPc;
    const intervals = chordIntervals(chord, arr);
    const notes = intervals.map((i) => rootMidi + i);
    const barStart = bar * song.barSec;

    for (const [beat, durBeats, vel] of hits) {
      const t = barStart + beat * song.beatSec;
      if (t >= song.duration - 0.25) continue;
      const hitDur = Math.max(0.12, durBeats * song.beatSec);
      const accent = vel * energy * levelScale;

      if (style === 'distort') {
        const shaper = ctx.createWaveShaper();
        shaper.curve = distortion;
        shaper.oversample = '2x';
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(type === 'chorus' ? 2100 : 1650, t);
        filter.Q.value = 0.8;
        const gain = ctx.createGain();
        const peak = 0.16 * accent;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(peak, t + 0.008);
        gain.gain.setValueAtTime(peak * 0.82, t + hitDur * 0.72);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + hitDur + 0.09);
        shaper.connect(filter).connect(gain).connect(chordBus);
        notes.forEach((midi) => {
          const f = midiToFreq(midi);
          [-6, 6].forEach((detune) => {
            const osc = ctx.createOscillator();
            osc.type = 'sawtooth';
            osc.frequency.value = f;
            osc.detune.value = detune;
            const og = ctx.createGain();
            og.gain.value = 0.34;
            osc.connect(og).connect(shaper);
            osc.start(t);
            osc.stop(t + hitDur + 0.12);
          });
        });
      } else if (style === 'pluck') {
        notes.forEach((midi, index) => {
          const nt = t + index * 0.011;
          const f = midiToFreq(midi);
          const oscA = ctx.createOscillator();
          oscA.type = 'triangle';
          oscA.frequency.value = f;
          const oscB = ctx.createOscillator();
          oscB.type = 'sawtooth';
          oscB.frequency.value = f;
          oscB.detune.value = 4;
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(2500, nt);
          filter.frequency.exponentialRampToValueAtTime(700, nt + hitDur + 0.3);
          const gain = ctx.createGain();
          const peak = 0.115 * accent;
          gain.gain.setValueAtTime(0.0001, nt);
          gain.gain.linearRampToValueAtTime(peak, nt + 0.006);
          gain.gain.exponentialRampToValueAtTime(0.0001, nt + hitDur + 0.36);
          const mix = ctx.createGain();
          mix.gain.value = 0.6;
          const mixB = ctx.createGain();
          mixB.gain.value = 0.26;
          oscA.connect(mix).connect(filter);
          oscB.connect(mixB).connect(filter);
          filter.connect(gain).connect(chordBus);
          oscA.start(nt);
          oscB.start(nt);
          oscA.stop(nt + hitDur + 0.4);
          oscB.stop(nt + hitDur + 0.4);
        });
      } else if (style === 'keys') {
        notes.forEach((midi) => {
          const f = midiToFreq(midi);
          const carrier = ctx.createOscillator();
          carrier.type = 'sine';
          carrier.frequency.value = f;
          const mod = ctx.createOscillator();
          mod.type = 'sine';
          mod.frequency.value = f * 2.0;
          const modGain = ctx.createGain();
          const startIndex = f * 1.55;
          modGain.gain.setValueAtTime(startIndex, t);
          modGain.gain.exponentialRampToValueAtTime(f * 0.12, t + Math.min(0.8, hitDur + 0.2));
          mod.connect(modGain).connect(carrier.frequency);
          const tone = ctx.createGain();
          tone.gain.value = 0.58;
          const octave = ctx.createOscillator();
          octave.type = 'sine';
          octave.frequency.value = f * 2;
          const octGain = ctx.createGain();
          octGain.gain.value = 0.07;
          const gain = ctx.createGain();
          const peak = 0.14 * accent;
          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.linearRampToValueAtTime(peak, t + 0.008);
          gain.gain.exponentialRampToValueAtTime(peak * 0.45, t + Math.min(0.7, hitDur * 0.7 + 0.2));
          gain.gain.setValueAtTime(peak * 0.4, t + Math.max(0.1, hitDur));
          gain.gain.exponentialRampToValueAtTime(0.0001, t + hitDur + 0.42);
          carrier.connect(tone).connect(gain);
          octave.connect(octGain).connect(gain);
          gain.connect(chordBus);
          [carrier, mod, octave].forEach((osc) => { osc.start(t); osc.stop(t + hitDur + 0.46); });
        });
      } else {
        // synth stab / funk stab: detuned saw pair through a shaped lowpass
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.value = style === 'funk' ? 2.2 : 1.3;
        const cutoff = style === 'funk' ? 2500 : 1900;
        filter.frequency.setValueAtTime(cutoff * accent, t);
        filter.frequency.exponentialRampToValueAtTime((style === 'funk' ? 850 : 760), t + Math.min(0.4, hitDur + 0.1));
        const gain = ctx.createGain();
        const peak = 0.14 * accent;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(peak, t + 0.006);
        gain.gain.setValueAtTime(peak * 0.72, t + Math.max(0.04, hitDur * 0.7));
        gain.gain.exponentialRampToValueAtTime(0.0001, t + hitDur + 0.1);
        filter.connect(gain).connect(chordBus);
        notes.forEach((midi) => {
          const f = midiToFreq(midi);
          const oscA = ctx.createOscillator();
          oscA.type = 'sawtooth';
          oscA.frequency.value = f;
          oscA.detune.value = -6;
          const oscB = ctx.createOscillator();
          oscB.type = style === 'funk' ? 'square' : 'sawtooth';
          oscB.frequency.value = f;
          oscB.detune.value = 6;
          const mixA = ctx.createGain();
          mixA.gain.value = 0.32;
          const mixB = ctx.createGain();
          mixB.gain.value = 0.2;
          oscA.connect(mixA).connect(filter);
          oscB.connect(mixB).connect(filter);
          oscA.start(t);
          oscB.start(t);
          oscA.stop(t + hitDur + 0.14);
          oscB.stop(t + hitDur + 0.14);
        });
      }
    }
  }
}

function scheduleArp(ctx, arpBus, song, transpose) {
  const arr = song.arrangement;
  if (!arr.arp || arr.arp.type === 'off' || !arr.arp.pattern) return;
  const { type, pattern } = arr.arp;
  const stepLen = song.beatSec / 4;
  const barLen = song.barSec;
  const energyBySection = { intro: 0.95, verse: 0.7, chorus: 1, bridge: 0.8, outro: 0.8 };
  const levelScale = (arr.arpLevel ?? 0.25) / 0.25;

  const tone = (t, midi, vel, accent) => {
    const f = midiToFreq(midi);
    const gain = ctx.createGain();
    if (type === 'bell') {
      const oscA = ctx.createOscillator();
      oscA.type = 'sine';
      oscA.frequency.value = f;
      const oscB = ctx.createOscillator();
      oscB.type = 'sine';
      oscB.frequency.value = f * 2.005;
      const gB = ctx.createGain();
      gB.gain.value = 0.22;
      const peak = 0.125 * accent * vel * levelScale;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.58);
      oscA.connect(gain);
      oscB.connect(gB).connect(gain);
      oscA.start(t);
      oscB.start(t);
      oscA.stop(t + 0.62);
      oscB.stop(t + 0.62);
    } else if (type === 'saw') {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, t);
      filter.frequency.exponentialRampToValueAtTime(720, t + 0.24);
      const oscA = ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.value = f;
      oscA.detune.value = -7;
      const oscB = ctx.createOscillator();
      oscB.type = 'sawtooth';
      oscB.frequency.value = f;
      oscB.detune.value = 7;
      const mix = ctx.createGain();
      mix.gain.value = 0.28;
      const peak = 0.11 * accent * vel * levelScale;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      oscA.connect(mix);
      oscB.connect(mix);
      mix.connect(filter).connect(gain).connect(arpBus);
      oscA.start(t);
      oscB.start(t);
      oscA.stop(t + 0.25);
      oscB.stop(t + 0.25);
      return;
    } else {
      const oscA = ctx.createOscillator();
      oscA.type = 'triangle';
      oscA.frequency.value = f;
      const oscB = ctx.createOscillator();
      oscB.type = 'square';
      oscB.frequency.value = f;
      oscB.detune.value = 3;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2600, t);
      filter.frequency.exponentialRampToValueAtTime(900, t + 0.22);
      const gB = ctx.createGain();
      gB.gain.value = 0.2;
      const peak = 0.14 * accent * vel * levelScale;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      oscA.connect(filter);
      oscB.connect(gB).connect(filter);
      filter.connect(gain).connect(arpBus);
      oscA.start(t);
      oscB.start(t);
      oscA.stop(t + 0.27);
      oscB.stop(t + 0.27);
    }
    gain.connect(arpBus);
  };

  for (let bar = 0; bar < song.totalBars; bar += 1) {
    const section = song.sections.find((s) => bar >= s.startBar && bar < s.startBar + s.bars);
    const typeName = section ? section.type : 'verse';
    const energy = energyBySection[typeName] ?? 0.8;
    const chord = song.chords[bar % song.chords.length];
    const rootPc = (((song.keyPc + chord[0] + transpose) % 12) + 12) % 12;
    const rootMidi = 60 + rootPc;
    const third = chord[1] === 'm' ? 3 : 4;
    const tones = [0, third, 7, 12, 12 + third].map((i) => rootMidi + i);
    const barStart = bar * barLen;
    for (let step = 0; step < pattern.length && step < 16; step += 1) {
      const ch = pattern[step];
      if (ch === '.' || ch === ' ') continue;
      const index = Number(ch);
      if (!Number.isFinite(index) || index < 0 || index >= tones.length) continue;
      const t = barStart + step * stepLen;
      if (t >= song.duration - 0.2) continue;
      const accent = step % 4 === 0 ? 1 : step % 2 === 0 ? 0.82 : 0.72;
      tone(t, tones[index], 1, accent * energy);
    }
  }
}

export async function renderBacking(song, { transpose = 0, sampleRate = 44100 } = {}) {
  const tail = 0.35;
  const total = song.duration + tail;
  const ctx = new OfflineAudioContext(2, Math.ceil(total * sampleRate), sampleRate);
  const noise = makeNoise(ctx, 2.2);

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, 0);
  master.gain.exponentialRampToValueAtTime(MIX.master, 0.1);
  master.gain.setValueAtTime(MIX.master, Math.max(0.2, total - 1.7));
  master.gain.linearRampToValueAtTime(0.0001, total - 0.02);
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -15;
  compressor.knee.value = 18;
  compressor.ratio.value = 3.2;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.18;
  master.connect(compressor).connect(ctx.destination);

  const drumsBus = ctx.createGain(); drumsBus.gain.value = MIX.drums; drumsBus.connect(master);
  const bassBus = ctx.createGain(); bassBus.gain.value = MIX.bass; bassBus.connect(master);
  const chordBus = ctx.createGain(); chordBus.gain.value = MIX.chord; chordBus.connect(master);
  const padBus = ctx.createGain(); padBus.gain.value = MIX.pad; padBus.connect(master);
  const arpBus = ctx.createGain(); arpBus.gain.value = MIX.arp;

  const delay = ctx.createDelay(1.2);
  delay.delayTime.value = Math.min(0.95, song.beatSec * 0.75);
  const feedback = ctx.createGain(); feedback.gain.value = MIX.delayFeedback;
  const delayFilter = ctx.createBiquadFilter(); delayFilter.type = 'lowpass'; delayFilter.frequency.value = 2800;
  const wet = ctx.createGain(); wet.gain.value = MIX.delayWet;
  arpBus.connect(master);
  arpBus.connect(delay);
  delay.connect(delayFilter).connect(feedback).connect(delay);
  delayFilter.connect(wet).connect(master);

  scheduleDrums(ctx, drumsBus, noise, song);
  scheduleBass(ctx, bassBus, song, transpose);
  schedulePad(ctx, padBus, song, transpose);
  scheduleChords(ctx, chordBus, song, transpose);
  scheduleArp(ctx, arpBus, song, transpose);

  const rendered = await ctx.startRendering();
  return normalizeAudio(rendered, { targetRms: 0.115, ceiling: 0.93, maxBoost: 3.4 });
}

export async function renderGuide(song, { transpose = 0, sampleRate = 44100 } = {}) {
  const tail = 0.35;
  const total = song.duration + tail;
  const ctx = new OfflineAudioContext(1, Math.ceil(total * sampleRate), sampleRate);
  const master = ctx.createGain();
  master.gain.value = 0.55;
  master.connect(ctx.destination);

  for (const note of song.notes) {
    const start = note.start;
    const dur = Math.max(0.12, note.end - note.start);
    const freq = midiToFreq(note.midi + transpose);
    const gain = ctx.createGain();
    const attack = Math.min(0.035, dur * 0.25);
    const release = 0.09;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.36, start + attack);
    gain.gain.setValueAtTime(0.3, start + Math.max(attack + 0.01, dur - 0.03));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur + release);

    const oscA = ctx.createOscillator();
    oscA.type = 'triangle';
    oscA.frequency.value = freq;
    const oscB = ctx.createOscillator();
    oscB.type = 'sine';
    oscB.frequency.value = freq * 2;
    const gB = ctx.createGain();
    gB.gain.value = 0.13;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2600;
    oscA.connect(filter);
    oscB.connect(gB).connect(filter);
    filter.connect(gain).connect(master);
    oscA.start(start);
    oscB.start(start);
    oscA.stop(start + dur + release + 0.02);
    oscB.stop(start + dur + release + 0.02);
  }

  const rendered = await ctx.startRendering();
  return normalizeAudio(rendered, { targetRms: 0.105, ceiling: 0.58, maxBoost: 3 });
}

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.cache = new Map();
    this.maxCache = 4;
    this.playing = false;
    this.mode = 'idle';
    this.song = null;
    this.transpose = 0;
    this.entry = null;
    this.offset = 0;
    this.startCtx = 0;
    this.backingNode = null;
    this.guideNode = null;
    this.backingGain = null;
    this.guideGain = null;
    this.masterGain = null;
    this.backingVol = 0.82;
    this.guideVol = 0.38;
    this.guideOn = true;
    this.loading = new Map();
  }

  async ensureContext() {
    if (!this.ctx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) throw new Error('Web Audio is not supported in this browser.');
      this.ctx = new Ctor({ latencyHint: 'interactive' });
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    return this.ctx;
  }

  cacheKey(songId, transpose) {
    return `${songId}:${transpose}`;
  }

  async prepare(song, transpose = 0) {
    const ctx = await this.ensureContext();
    if (song.custom) return null;
    const key = this.cacheKey(song.id, transpose);
    if (this.cache.has(key)) {
      const existing = this.cache.get(key);
      this.cache.delete(key);
      this.cache.set(key, existing);
      return existing;
    }
    if (this.loading.has(key)) return this.loading.get(key);
    const job = (async () => {
      const sampleRate = 44100;
      const [backing, guide] = await Promise.all([
        renderBacking(song, { transpose, sampleRate }),
        renderGuide(song, { transpose, sampleRate }),
      ]);
      const entry = { backing, guide, sampleRate };
      this.cache.set(key, entry);
      while (this.cache.size > this.maxCache) {
        const oldest = this.cache.keys().next().value;
        this.cache.delete(oldest);
      }
      return entry;
    })();
    this.loading.set(key, job);
    try {
      return await job;
    } finally {
      this.loading.delete(key);
    }
  }

  isPrepared(songId, transpose) {
    return this.cache.has(this.cacheKey(songId, transpose));
  }

  start(song, transpose = 0, offset = 0) {
    if (!this.ctx) throw new Error('Audio context is not ready.');
    const entry = this.cache.get(this.cacheKey(song.id, transpose));
    if (!entry) throw new Error('Track has not been prepared yet.');
    this._stopSources();
    this.song = song;
    this.transpose = transpose;
    this.entry = entry;
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.86;
    this.masterGain.connect(this.ctx.destination);
    this._startSources(offset);
  }

  _startSources(offset) {
    if (!this.entry) return;
    const entry = this.entry;
    const ctx = this.ctx;
    const startTime = ctx.currentTime + 0.035;
    this.offset = Math.max(0, offset);
    this.startCtx = startTime - this.offset;

    this.backingGain = ctx.createGain();
    this.backingGain.gain.value = this.backingVol;
    this.backingGain.connect(this.masterGain);
    const backing = ctx.createBufferSource();
    backing.buffer = entry.backing;
    backing.connect(this.backingGain);
    backing.start(startTime, Math.min(this.offset, Math.max(0, entry.backing.duration - 0.01)));
    this.backingNode = backing;

    this.guideGain = ctx.createGain();
    this.guideGain.gain.value = this.guideOn ? this.guideVol : 0.0001;
    this.guideGain.connect(this.masterGain);
    const guide = ctx.createBufferSource();
    guide.buffer = entry.guide;
    guide.connect(this.guideGain);
    guide.start(startTime, Math.min(this.offset, Math.max(0, entry.guide.duration - 0.01)));
    this.guideNode = guide;

    this.playing = true;
    this.mode = 'playing';
  }

  _stopSources() {
    for (const node of [this.backingNode, this.guideNode]) {
      if (!node) continue;
      try {
        node.onended = null;
        node.stop();
      } catch { /* already stopped */ }
      try { node.disconnect(); } catch { /* noop */ }
    }
    for (const gain of [this.backingGain, this.guideGain]) {
      if (gain) { try { gain.disconnect(); } catch { /* noop */ } }
    }
    if (this.masterGain) {
      try { this.masterGain.disconnect(); } catch { /* noop */ }
    }
    this.backingNode = null;
    this.guideNode = null;
    this.backingGain = null;
    this.guideGain = null;
    this.masterGain = null;
  }

  getTime() {
    if (this.mode !== 'playing' || !this.entry) return this.offset;
    const t = this.ctx.currentTime - this.startCtx;
    return Math.max(0, Math.min(this.song.duration, t));
  }

  pause() {
    if (this.mode !== 'playing') return;
    this.offset = this.getTime();
    this._stopSources();
    this.playing = false;
    this.mode = 'paused';
  }

  resume() {
    if (this.mode !== 'paused' || !this.entry) return;
    this._startSources(this.offset);
  }

  seek(offset) {
    if (!this.entry) return;
    const clamped = Math.max(0, Math.min(this.song.duration - 0.05, offset));
    if (this.mode === 'playing') {
      this._stopSources();
      this._startSources(clamped);
    } else {
      this.offset = clamped;
    }
  }

  stop() {
    this.offset = 0;
    this._stopSources();
    this.playing = false;
    this.mode = 'idle';
    this.song = null;
    this.entry = null;
  }

  setGuide(on) {
    this.guideOn = Boolean(on);
    if (this.guideGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.guideGain.gain.cancelScheduledValues(now);
      this.guideGain.gain.setTargetAtTime(this.guideOn ? this.guideVol : 0.0001, now, 0.03);
    }
  }

  setBackingVolume(value) {
    this.backingVol = Math.max(0, Math.min(1, value));
    if (this.backingGain && this.ctx) {
      this.backingGain.gain.setTargetAtTime(this.backingVol, this.ctx.currentTime, 0.03);
    }
  }

  setGuideVolume(value) {
    this.guideVol = Math.max(0, Math.min(1, value));
    if (this.guideGain && this.ctx && this.guideOn) {
      this.guideGain.gain.setTargetAtTime(this.guideVol, this.ctx.currentTime, 0.03);
    }
  }

  beep(frequency = 660, duration = 0.12, volume = 0.16) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }
}
