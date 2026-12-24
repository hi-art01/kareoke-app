/**
 * Belter audio engine.
 *
 * Everything you hear is synthesized in the browser: the backing band from
 * each song's arrangement, the guide melody from its scored notes, the
 * count-in clicks. The microphone path is separate from playback so the
 * meter and pitch detector always see the dry voice.
 */
import { detectPitch, VOICE_CLARITY_FLOOR, VOICE_RMS_FLOOR, midiToFreq } from './pitch.js';

const LOOKAHEAD_LEAD = 0.14;
/**
 * How far past the playhead the band is queued, and how often it is topped up.
 * Every queued oscillator costs CPU even before it sounds, so scheduling a
 * whole song at once (10k+ nodes) runs several times slower than real time.
 */
const SCHEDULE_AHEAD = 1.2;
const PUMP_MS = 120;
const RESUME_TIMEOUT = 1500;
/** Longest the recorded band can be held back to meet the voice. */
const MAX_TAPE_DELAY = 1.5;
const SECTION_ENERGY = { intro: 0.7, verse: 0.84, chorus: 1, bridge: 0.62, outro: 0.66 };

const EIGHTHS = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
const SIXTEENTHS = [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75];

const DRUMS = {
  synthpop: { kick: [0, 2, 2.5], snare: [1, 3], hat: EIGHTHS, hatBase: 0.075, open: [] },
  indie: { kick: [0, 2, 3.5], snare: [1, 3], hat: EIGHTHS, hatBase: 0.08, open: [] },
  dreampop: { kick: [0], snare: [2], hat: [1.5, 3.5], hatBase: 0.045, open: [] },
  rock: { kick: [0, 1.5, 2, 3.5], snare: [1, 3], hat: EIGHTHS, hatBase: 0.095, open: [] },
  disco: { kick: [0, 1, 2, 3], snare: [1, 3], hat: EIGHTHS, hatBase: 0.075, open: [0.5, 1.5, 2.5, 3.5], clap: true },
  citypop: { kick: [0, 2, 2.75], snare: [1, 3], hat: EIGHTHS, hatBase: 0.07, open: [1.5, 3.5] },
};

/** resume() can hang forever without a working output device; do not wait on it. */
function resumeContext(ctx) {
  return Promise.race([
    ctx.resume().catch(() => { /* the browser wants a gesture first */ }),
    new Promise((resolve) => { setTimeout(resolve, RESUME_TIMEOUT); }),
  ]);
}

export class Rig {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.comp = null;
    this.noise = null;
    /** Where recordings are mixed: the voice, plus the band by way of `tapeBand`. */
    this.tape = null;
    this.tapeBand = null;
    this.tapeOut = null;
  }

  async start() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error('This browser cannot play audio.');
      this.ctx = new AC({ latencyHint: 'interactive' });
      this.comp = this.ctx.createDynamicsCompressor();
      this.comp.threshold.value = -15;
      this.comp.knee.value = 20;
      this.comp.ratio.value = 3.5;
      this.comp.attack.value = 0.004;
      this.comp.release.value = 0.2;
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.92;
      this.master.connect(this.comp);
      this.comp.connect(this.ctx.destination);
      this.tape = this.ctx.createDynamicsCompressor();
      this.tapeBand = this.ctx.createDelay(MAX_TAPE_DELAY);
      this.tapeBand.connect(this.tape);
      const len = Math.floor(this.ctx.sampleRate * 1.2);
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state !== 'running') await resumeContext(this.ctx);
    return this.ctx;
  }

  now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  /**
   * A stream of the voice over the band, without guide or count-in. Nobody can
   * sing with the band until they hear it, and the mic adds a delay of its own,
   * so the band is held back by `delay` seconds to land where it was sung to.
   */
  startTape(delay) {
    this.stopTape();
    this.tapeBand.delayTime.value = Math.min(MAX_TAPE_DELAY, Math.max(0, delay));
    this.tapeOut = this.ctx.createMediaStreamDestination();
    this.tape.connect(this.tapeOut);
    return this.tapeOut.stream;
  }

  stopTape() {
    if (this.tapeOut) this.tape.disconnect(this.tapeOut);
    this.tapeOut = null;
  }

  async suspend() {
    if (this.ctx && this.ctx.state === 'running') {
      try { await this.ctx.suspend(); } catch { /* ignore */ }
    }
  }

  async resume() {
    if (this.ctx && this.ctx.state === 'suspended') await resumeContext(this.ctx);
  }
}

function noiseVoice(ctx, buffer, t, dur) {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.05);
  return src;
}

function setADSR(param, t, { peak = 1, attack = 0.006, hold = 0.08, decay = 0.1, release = 0.1, floor = 0.0001 }) {
  param.setValueAtTime(floor, t);
  param.linearRampToValueAtTime(peak, t + attack);
  param.setTargetAtTime(peak * 0.72, t + attack + hold, decay / 3);
  param.setTargetAtTime(floor, t + Math.max(attack + hold, 0.001), Math.max(0.01, release / 4));
}

function playKick(ctx, bus, t, vel) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(148, t);
  osc.frequency.exponentialRampToValueAtTime(46, t + 0.12);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(vel, t + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  osc.connect(gain); gain.connect(bus);
  osc.start(t); osc.stop(t + 0.32);
}

function playSnare(ctx, noise, bus, t, vel, clap = false) {
  const src = noiseVoice(ctx, noise, t, 0.22);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = clap ? 1250 : 1900;
  filter.Q.value = clap ? 0.9 : 0.7;
  const gain = ctx.createGain();
  const g = gain.gain;
  g.setValueAtTime(0.0001, t);
  if (clap) {
    for (let i = 0; i < 3; i += 1) {
      const at = t + i * 0.012;
      g.setValueAtTime(vel * (0.7 + i * 0.1), at);
      g.exponentialRampToValueAtTime(0.02, at + 0.011);
    }
    g.setValueAtTime(vel, t + 0.04);
    g.exponentialRampToValueAtTime(0.0001, t + 0.2);
  } else {
    g.linearRampToValueAtTime(vel, t + 0.003);
    g.exponentialRampToValueAtTime(0.0001, t + 0.18);
  }
  src.connect(filter); filter.connect(gain); gain.connect(bus);
  const body = ctx.createOscillator();
  body.type = 'triangle';
  body.frequency.setValueAtTime(clap ? 210 : 185, t);
  const bodyGain = ctx.createGain();
  bodyGain.gain.setValueAtTime(clap ? vel * 0.25 : vel * 0.5, t);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  body.connect(bodyGain); bodyGain.connect(bus);
  body.start(t); body.stop(t + 0.1);
}

function playHat(ctx, noise, bus, t, vel, open) {
  const dur = open ? 0.24 : 0.05;
  const src = noiseVoice(ctx, noise, t, dur);
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = open ? 6500 : 7600;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(vel, t + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter); filter.connect(gain); gain.connect(bus);
}

function playBass(ctx, bus, t, freq, dur, vel) {
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.value = freq;
  const sub = ctx.createOscillator();
  sub.type = 'triangle';
  sub.frequency.value = freq;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 1.4;
  filter.frequency.setValueAtTime(520, t);
  filter.frequency.exponentialRampToValueAtTime(170, t + Math.max(0.08, dur));
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(vel, t + 0.006);
  gain.gain.setTargetAtTime(vel * 0.62, t + 0.02, 0.09);
  gain.gain.setTargetAtTime(0.0001, t + Math.max(0.03, dur - 0.02), 0.025);
  const subGain = ctx.createGain();
  subGain.gain.value = 0.85;
  osc.connect(filter); filter.connect(gain);
  sub.connect(subGain); subGain.connect(gain);
  gain.connect(bus);
  osc.start(t); sub.start(t);
  osc.stop(t + dur + 0.14); sub.stop(t + dur + 0.14);
}

function playArp(ctx, bus, t, freq, dur, vel, type) {
  const gain = ctx.createGain();
  if (type === 'bell') {
    const a = ctx.createOscillator();
    a.type = 'sine'; a.frequency.value = freq;
    const b = ctx.createOscillator();
    b.type = 'sine'; b.frequency.value = freq * 2.76;
    const bg = ctx.createGain(); bg.gain.value = 0.16;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vel, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    a.connect(gain); b.connect(bg); bg.connect(gain); gain.connect(bus);
    a.start(t); b.start(t); a.stop(t + 1.15); b.stop(t + 1.15);
    return;
  }
  const a = ctx.createOscillator();
  a.type = type === 'saw' ? 'sawtooth' : 'triangle';
  a.frequency.value = freq;
  const b = ctx.createOscillator();
  b.type = 'sawtooth';
  b.frequency.value = freq * 1.003;
  const bg = ctx.createGain(); bg.gain.value = type === 'saw' ? 0.45 : 0.16;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 0.8;
  filter.frequency.setValueAtTime(type === 'saw' ? 2200 : 3200, t);
  filter.frequency.exponentialRampToValueAtTime(700, t + Math.max(0.1, dur));
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(vel, t + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.18, dur + 0.14));
  a.connect(filter); b.connect(bg); bg.connect(filter); filter.connect(gain); gain.connect(bus);
  a.start(t); b.start(t); a.stop(t + dur + 0.3); b.stop(t + dur + 0.3);
}

function playChord(ctx, rig, bus, t, freqs, dur, vel, style) {
  const kind = style || 'stab';
  const attack = kind === 'keys' ? 0.025 : kind === 'distort' ? 0.008 : 0.01;
  const release = kind === 'keys' ? 0.5 : kind === 'stab' ? 0.16 : 0.2;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = kind === 'funk' ? 2 : 1;
  if (kind === 'stab') {
    filter.frequency.setValueAtTime(4200, t);
    filter.frequency.exponentialRampToValueAtTime(900, t + Math.max(0.12, dur));
  } else if (kind === 'distort') {
    filter.frequency.value = 1500;
  } else if (kind === 'keys') {
    filter.frequency.value = 2600;
  } else {
    filter.frequency.setValueAtTime(3400, t);
    filter.frequency.exponentialRampToValueAtTime(1100, t + Math.max(0.1, dur));
  }

  const gain = ctx.createGain();
  const peak = vel * (kind === 'distort' ? 0.2 : kind === 'keys' ? 0.24 : 0.25);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(peak, t + attack);
  if (kind === 'keys') {
    gain.gain.setTargetAtTime(peak * 0.55, t + attack + 0.05, 0.35);
    gain.gain.setTargetAtTime(0.0001, t + Math.max(attack, dur - 0.04), release / 4);
  } else if (kind === 'distort') {
    gain.gain.setTargetAtTime(peak * 0.8, t + attack + 0.05, 0.3);
    gain.gain.setTargetAtTime(0.0001, t + Math.max(attack, dur - 0.02), 0.05);
  } else {
    gain.gain.setTargetAtTime(peak * 0.5, t + attack + 0.02, 0.08);
    gain.gain.setTargetAtTime(0.0001, t + Math.max(attack, dur - 0.03), 0.03);
  }

  let output = gain;
  if (kind === 'distort') {
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(512);
    for (let i = 0; i < 512; i += 1) {
      const x = (i / 511) * 2 - 1;
      curve[i] = Math.tanh(x * 2.4);
    }
    shaper.curve = curve;
    gain.connect(shaper);
    shaper.connect(filter);
    filter.connect(bus);
  } else {
    gain.connect(filter);
    filter.connect(bus);
  }

  const stopAt = t + dur + release + 0.5;
  freqs.forEach((freq, index) => {
    const a = ctx.createOscillator();
    a.type = kind === 'keys' ? 'sine' : kind === 'distort' ? 'sawtooth' : 'sawtooth';
    a.frequency.value = freq;
    a.detune.value = kind === 'distort' ? 0 : (index % 2 === 0 ? -6 : 6);
    const level = ctx.createGain();
    level.gain.value = kind === 'keys' ? (index === 0 ? 1 : 0.42) : 0.5;
    a.connect(level); level.connect(gain);
    a.start(t); a.stop(stopAt);
    if (kind === 'keys' || kind === 'distort' || kind === 'funk') {
      const b = ctx.createOscillator();
      b.type = kind === 'keys' ? 'triangle' : 'square';
      b.frequency.value = freq / 2;
      b.detune.value = 4;
      const bl = ctx.createGain();
      bl.gain.value = kind === 'keys' ? 0.32 : 0.22;
      b.connect(bl); bl.connect(gain);
      b.start(t); b.stop(stopAt);
    }
  });
  void output;
}

function playPad(ctx, bus, t, freqs, dur, level) {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 780;
  filter.Q.value = 0.4;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(level, t + 0.45);
  gain.gain.setValueAtTime(level, t + Math.max(0.5, dur - 0.1));
  gain.gain.setTargetAtTime(0.0001, t + Math.max(0.5, dur - 0.05), 0.22);
  filter.connect(gain); gain.connect(bus);
  freqs.forEach((freq) => {
    for (const detune of [-7, 7]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      osc.detune.value = detune;
      osc.connect(filter);
      osc.start(t); osc.stop(t + dur + 1.1);
    }
  });
}

function playGuide(ctx, bus, t, freq, dur, level, vibrato = true) {
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.value = freq;
  const sine = ctx.createOscillator();
  sine.type = 'sine';
  sine.frequency.value = freq;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 2300;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(level, t + 0.035);
  gain.gain.setTargetAtTime(level * 0.82, t + 0.05, 0.2);
  gain.gain.setTargetAtTime(0.0001, t + Math.max(0.04, dur - 0.06), 0.03);
  const og = ctx.createGain(); og.gain.value = 0.68;
  const sg = ctx.createGain(); sg.gain.value = 0.32;
  osc.connect(og); og.connect(filter); sine.connect(sg); sg.connect(filter);
  filter.connect(gain); gain.connect(bus);
  if (vibrato && dur > 0.32) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.2;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(0, t + 0.16);
    depth.gain.linearRampToValueAtTime(9, t + 0.4);
    lfo.connect(depth); depth.connect(osc.detune); depth.connect(sine.detune);
    lfo.start(t); lfo.stop(t + dur + 0.2);
  }
  osc.start(t); sine.start(t);
  osc.stop(t + dur + 0.16); sine.stop(t + dur + 0.16);
}

function playClick(ctx, bus, t, accent) {
  const osc = ctx.createOscillator();
  osc.type = 'square';
  osc.frequency.value = accent ? 1560 : 1040;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(accent ? 0.16 : 0.1, t + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 2400;
  osc.connect(filter); filter.connect(gain); gain.connect(bus);
  osc.start(t); osc.stop(t + 0.07);
}

const mod12 = (n) => ((n % 12) + 12) % 12;

function chordTones(song, transpose, barIndex, ext) {
  const [offset, quality] = song.chords[barIndex % song.chords.length];
  const root = 48 + mod12(song.keyPc + offset + transpose);
  const third = quality === 'm' ? 3 : 4;
  const tones = [root, root + third, root + 7];
  if (ext) tones.push(root + (quality === 'm' ? 10 : 11), root + 14);
  return { root, third, tones };
}

/**
 * Start a take: backing from `from` to the end of the song, plus optional
 * count-in clicks and guide melody. Built-in songs are synthesized bar by bar
 * just ahead of the playhead; imports play their decoded `audioBuffer`, or
 * silence when they have none. Returns a controller.
 */
export function scheduleTake(rig, song, options = {}) {
  const ctx = rig.ctx;
  const {
    from = 0,
    transpose = 0,
    backing = 0.8,
    guide = 0.3,
    guideOn = true,
    countInBeats = 0,
    countInBpm = song.bpm,
    endAt = song.duration,
  } = options;

  const startWall = ctx.currentTime + LOOKAHEAD_LEAD;
  const countSpan = countInBeats * (60 / countInBpm);
  const startAt = startWall + countSpan;
  const at = (songTime) => startAt + (songTime - from);
  const endTime = Math.min(song.duration, endAt);

  const backingBus = ctx.createGain();
  backingBus.gain.value = backing;
  backingBus.connect(rig.master);
  if (rig.tapeBand) backingBus.connect(rig.tapeBand);
  const guideBus = ctx.createGain();
  guideBus.gain.value = guideOn ? guide : 0;
  guideBus.connect(rig.master);
  const clickBus = ctx.createGain();
  clickBus.gain.value = 0.9;
  clickBus.connect(rig.master);

  // count-in clicks
  for (let i = 0; i < countInBeats; i += 1) {
    const t = startWall + i * (60 / countInBpm);
    if (t < startAt - 0.01) playClick(ctx, clickBus, t, i % 4 === 0);
  }

  let source = null;
  if (song.audioBuffer && from < song.audioBuffer.duration) {
    source = ctx.createBufferSource();
    source.buffer = song.audioBuffer;
    source.connect(backingBus);
    source.start(startAt, from);
  }

  const arrangement = song.arrangement;
  const drumKit = DRUMS[arrangement?.style] || DRUMS.synthpop;
  const beat = song.beatSec;
  const bar = song.barSec;
  const firstBar = Math.max(0, Math.floor(from / bar));
  const lastBar = Math.ceil(endTime / bar) - 1;
  const introBars = song.introBars;
  const outroStartBar = song.totalBars - (song.outroBars ?? 4);

  const scheduleBar = (barIndex) => {
    const barStart = barIndex * bar;
    const section = song.sections.find((s) => barIndex >= s.startBar && barIndex < s.startBar + s.bars);
    const type = section ? section.type : 'verse';
    const energy = SECTION_ENERGY[type] ?? 0.85;
    const isIntro = barIndex < introBars;
    const introProgress = isIntro ? (barIndex + 1) / Math.max(1, introBars) : 1;
    const isOutro = barIndex >= outroStartBar;
    const outroProgress = isOutro ? 1 - (barIndex - outroStartBar) / Math.max(1, song.totalBars - outroStartBar) : 1;
    const full = isIntro ? 0.35 + 0.65 * introProgress : energy;
    const { root, third, tones } = chordTones(song, transpose, barIndex, Boolean(arrangement.chordExt));

    // --- drums
    const drumOn = (!isIntro || barIndex >= introBars - 2) && (!isOutro || outroProgress > 0.35);
    if (drumOn) {
      const d = full;
      for (const b of drumKit.kick) {
        const t = at(barStart + b * beat);
        if (barStart + b * beat >= from && t < at(endTime) - 0.05) playKick(ctx, backingBus, t, 0.62 * d);
      }
      for (const b of drumKit.snare) {
        const songT = barStart + b * beat;
        if (songT < from) continue;
        playSnare(ctx, rig.noise, backingBus, at(songT), 0.34 * d, Boolean(drumKit.clap));
      }
      const hatLevel = (drumKit.hatBase + (arrangement.groove || 0) * 0.7) * d;
      for (const b of drumKit.hat) {
        const songT = barStart + b * beat;
        if (songT < from) continue;
        const open = (drumKit.open || []).includes(b);
        const offbeat = b % 1 === 0.5;
        playHat(ctx, rig.noise, backingBus, at(songT), hatLevel * (offbeat ? 1 : 0.55), open);
      }
    }

    // --- pad
    if (arrangement.pad && !isOutro) {
      const padFreqs = tones.slice(0, 3).map((m) => midiToFreq(m));
      playPad(ctx, backingBus, at(Math.max(barStart, from)), padFreqs, bar, (arrangement.padLevel || 0.2) * 0.34 * full);
    }

    // --- chords
    const chordLevel = (arrangement.chordLevel || 0.45) * full;
    for (const [hitBeat, hitDurBeats, hitVel] of arrangement.chordHits) {
      const songT = barStart + hitBeat * beat;
      if (songT < from - 0.001 || songT >= endTime) continue;
      playChord(ctx, rig, backingBus, at(songT), tones.map((m) => midiToFreq(m)), hitDurBeats * beat, hitVel * chordLevel, arrangement.chordStyle);
    }

    // --- bass
    const bassRoot = 36 + mod12(root);
    const pattern = arrangement.bassPattern || 'R-R-R-R-R-R-R-R-';
    for (let step = 0; step < 16; step += 1) {
      const ch = pattern[step] || '-';
      if (ch === '-') continue;
      let held = 1; // "R---" is one note held for four steps
      while (step + held < 16 && pattern[step + held] === '-') held += 1;
      const songT = barStart + step * (beat / 4);
      if (songT < from || songT >= endTime) continue;
      const freq = ch === 'O' ? midiToFreq(bassRoot + 12) : ch === 'F' ? midiToFreq(bassRoot + 7) : midiToFreq(bassRoot);
      const accent = step % 4 === 0 ? 1 : 0.78;
      playBass(ctx, backingBus, at(songT), freq, held * (beat / 4) * 0.92, 0.34 * accent * (isIntro ? 0.8 : 1));
    }

    // --- arp
    if (arrangement.arp && !(isOutro && outroProgress < 0.55)) {
      const arpPattern = arrangement.arp.pattern || '';
      const arpType = arrangement.arp.type || 'pluck';
      const arpLevel = (arrangement.arpLevel || 0.24) * (isIntro && introProgress < 0.5 ? 0.4 : 1) * energy;
      const arpTones = [root + 12, root + 12 + third, root + 12 + 7, root + 24, root + 24 + third];
      for (let step = 0; step < 16; step += 1) {
        const ch = arpPattern[step];
        if (ch === undefined || ch === '.') continue;
        const degree = Number(ch);
        if (!Number.isFinite(degree) || degree < 0 || degree >= arpTones.length) continue;
        const songT = barStart + step * (beat / 4);
        if (songT < from || songT >= endTime) continue;
        playArp(ctx, backingBus, at(songT), midiToFreq(arpTones[degree]), (beat / 4) * 1.6, arpLevel * 0.42, arpType);
      }
    }
  };

  // --- guide melody
  const guideNotes = guideOn
    ? song.notes.filter((note) => note.end > from && note.start < endTime)
    : [];
  const scheduleGuide = (note) => {
    const start = Math.max(note.start, from);
    const dur = Math.min(note.end, endTime) - start;
    if (dur > 0.04) playGuide(ctx, guideBus, at(start), midiToFreq(note.midi + transpose), dur, 0.36, dur > 0.4);
  };

  // --- keep a short stretch of music queued ahead of the playhead
  let nextBar = arrangement ? firstBar : lastBar + 1;
  let nextNote = 0;
  const pump = () => {
    const horizon = ctx.currentTime + SCHEDULE_AHEAD;
    while (nextBar <= lastBar && at(nextBar * bar) < horizon) {
      scheduleBar(nextBar);
      nextBar += 1;
    }
    while (nextNote < guideNotes.length && at(guideNotes[nextNote].start) < horizon) {
      scheduleGuide(guideNotes[nextNote]);
      nextNote += 1;
    }
    return nextBar <= lastBar || nextNote < guideNotes.length;
  };
  let pumpTimer = 0;
  if (pump()) {
    pumpTimer = setInterval(() => { if (!pump()) clearInterval(pumpTimer); }, PUMP_MS);
  }

  return {
    startAt,
    countSpan,
    from,
    startWall,
    at,
    endTime,
    guideBus,
    backingBus,
    setBacking(level) { backingBus.gain.setTargetAtTime(level, ctx.currentTime, 0.03); },
    setGuide(level) { guideBus.gain.setTargetAtTime(level, ctx.currentTime, 0.03); },
    stop() {
      clearInterval(pumpTimer);
      const now = ctx.currentTime;
      try {
        backingBus.gain.setTargetAtTime(0, now, 0.02);
        guideBus.gain.setTargetAtTime(0, now, 0.02);
        clickBus.gain.setTargetAtTime(0, now, 0.01);
      } catch { /* ignore */ }
      for (const node of [backingBus, guideBus, clickBus]) {
        setTimeout(() => { try { node.disconnect(); } catch { /* ignore */ } }, 500);
      }
      if (source) { try { source.stop(now + 0.4); } catch { /* ignore */ } }
    },
  };
}

/** Microphone capture, level metering and pitch analysis. */
export class Mic {
  constructor(rig) {
    this.rig = rig;
    this.stream = null;
    this.source = null;
    this.gain = null;
    this.analyser = null;
    this.buffer = null;
    this.gainValue = 1;
    /** Called when the device goes away on its own (unplugged, permission pulled). */
    this.onLost = null;
  }

  get isOpen() {
    return Boolean(this.stream);
  }

  async open(deviceId = '') {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('This browser cannot reach a microphone. Try Chrome, Edge or Firefox on localhost.');
    }
    await this.rig.start();
    if (this.stream) return this.stream;
    const audio = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
    };
    if (deviceId) audio.deviceId = { exact: deviceId };
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio, video: false });
    } catch (err) {
      if (deviceId && (err.name === 'OverconstrainedError' || err.name === 'NotFoundError')) {
        delete audio.deviceId;
        this.stream = await navigator.mediaDevices.getUserMedia({ audio, video: false });
      } else {
        throw err;
      }
    }
    this.stream.getAudioTracks()[0]?.addEventListener('ended', () => this.onLost?.());
    const ctx = this.rig.ctx;
    this.source = ctx.createMediaStreamSource(this.stream);
    this.gain = ctx.createGain();
    this.gain.gain.value = this.gainValue;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0;
    this.source.connect(this.gain);
    this.gain.connect(this.analyser);
    this.gain.connect(this.rig.tape);
    this.buffer = new Float32Array(this.analyser.fftSize);
    return this.stream;
  }

  /**
   * Drop whatever the browser queued while the audio clock was stopped. Left
   * alone, that backlog makes the voice arrive late for the rest of the take.
   */
  flush() {
    if (!this.stream) return;
    this.source.disconnect();
    this.source = this.rig.ctx.createMediaStreamSource(this.stream);
    this.source.connect(this.gain);
  }

  setGain(value) {
    this.gainValue = value;
    if (this.gain) this.gain.gain.value = value;
  }

  close() {
    if (this.stream) this.stream.getTracks().forEach((track) => track.stop());
    try { this.source?.disconnect(); this.gain?.disconnect(); this.analyser?.disconnect(); } catch { /* ignore */ }
    this.stream = null;
    this.source = null;
    this.gain = null;
    this.analyser = null;
    this.buffer = null;
  }

  read() {
    if (!this.analyser) {
      return { rms: 0, level: 0, freq: null, midi: null, clarity: 0, voiced: false };
    }
    this.analyser.getFloatTimeDomainData(this.buffer);
    let sum = 0;
    for (let i = 0; i < this.buffer.length; i += 1) {
      const v = this.buffer[i];
      sum += v * v;
    }
    const rms = Math.sqrt(sum / this.buffer.length);
    const level = Math.min(1, Math.pow(rms * 3.4, 0.62));
    const pitch = detectPitch(this.buffer, this.rig.ctx.sampleRate);
    if (pitch && pitch.clarity >= VOICE_CLARITY_FLOOR && pitch.rms >= VOICE_RMS_FLOOR) {
      return { rms, level, freq: pitch.freq, midi: pitch.midi, clarity: pitch.clarity, voiced: true };
    }
    return { rms, level, freq: null, midi: null, clarity: pitch ? pitch.clarity : 0, voiced: false };
  }

  static async devices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      return list.filter((d) => d.kind === 'audioinput');
    } catch {
      return [];
    }
  }
}

/** Session-only take recorder (MediaRecorder → Blob in memory). */
export class TakeRecorder {
  constructor() {
    this.rec = null;
    this.chunks = [];
  }

  static get supported() {
    return typeof MediaRecorder !== 'undefined';
  }

  start(stream) {
    if (!TakeRecorder.supported || !stream) return false;
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    const mime = candidates.find((type) => {
      try { return MediaRecorder.isTypeSupported(type); } catch { return false; }
    });
    try {
      this.rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    } catch {
      try { this.rec = new MediaRecorder(stream); } catch { return false; }
    }
    this.chunks = [];
    this.rec.ondataavailable = (event) => {
      if (event.data && event.data.size) this.chunks.push(event.data);
    };
    try {
      this.rec.start(250);
      return true;
    } catch {
      this.rec = null;
      return false;
    }
  }

  pause() {
    if (this.rec?.state === 'recording') this.rec.pause();
  }

  resume() {
    if (this.rec?.state === 'paused') this.rec.resume();
  }

  stop() {
    return new Promise((resolve) => {
      const rec = this.rec;
      if (!rec) { resolve(null); return; }
      const finish = () => {
        const type = rec.mimeType || 'audio/webm';
        const blob = new Blob(this.chunks, { type });
        this.rec = null;
        this.chunks = [];
        resolve(blob.size > 1200 ? blob : null);
      };
      if (rec.state === 'inactive') { finish(); return; }
      rec.onstop = finish;
      try { rec.stop(); } catch { resolve(null); }
    });
  }
}

