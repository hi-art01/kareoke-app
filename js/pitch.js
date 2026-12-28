export const A4 = 440;
export const SCORE_WEIGHTS = Object.freeze({ pitch: 0.45, timing: 0.20, control: 0.20, presence: 0.15 });
export const IN_TUNE_CENTS = 45;
export const VOICE_RMS_FLOOR = 0.009;
export const VOICE_CLARITY_FLOOR = 0.62;

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function midiToFreq(midi) {
  return A4 * Math.pow(2, (midi - 69) / 12);
}

export function freqToMidi(freq) {
  return 69 + 12 * Math.log2(freq / A4);
}

export function centsBetween(freq, targetMidi) {
  return 1200 * Math.log2(freq / midiToFreq(targetMidi));
}

/**
 * YIN pitch estimator for a short time-domain frame.
 * Returns null when the frame is quiet, unpitched, or outside the vocal band.
 */
export function detectPitch(buffer, sampleRate, options = {}) {
  const minFreq = options.minFreq ?? 75;
  const maxFreq = options.maxFreq ?? 1000;
  const threshold = options.threshold ?? 0.15;
  const rmsFloor = options.rmsFloor ?? VOICE_RMS_FLOOR;
  const clarityFloor = options.clarityFloor ?? VOICE_CLARITY_FLOOR;
  const length = buffer.length;

  let sum = 0;
  let mean = 0;
  for (let i = 0; i < length; i += 1) {
    sum += buffer[i] * buffer[i];
    mean += buffer[i];
  }
  const rms = Math.sqrt(sum / length);
  mean /= length;
  if (rms < rmsFloor) return null;

  const maxTau = Math.min(Math.floor(sampleRate / minFreq), Math.floor(length / 2) - 2);
  const minTau = Math.max(2, Math.floor(sampleRate / maxFreq));
  const window = Math.min(1024, length - maxTau);
  if (window < 256 || maxTau <= minTau) return null;

  const diff = new Float32Array(maxTau + 1);
  for (let tau = 1; tau <= maxTau; tau += 1) {
    let total = 0;
    for (let i = 0; i < window; i += 1) {
      const delta = (buffer[i] - mean) - (buffer[i + tau] - mean);
      total += delta * delta;
    }
    diff[tau] = total;
  }

  const cmnd = new Float32Array(maxTau + 1);
  cmnd[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= maxTau; tau += 1) {
    running += diff[tau];
    cmnd[tau] = running > 0 ? (diff[tau] * tau) / running : 1;
  }

  let tauEstimate = -1;
  for (let tau = minTau; tau <= maxTau; tau += 1) {
    if (cmnd[tau] < threshold) {
      while (tau + 1 <= maxTau && cmnd[tau + 1] < cmnd[tau]) tau += 1;
      tauEstimate = tau;
      break;
    }
  }
  if (tauEstimate === -1) return null;

  const clarity = 1 - cmnd[tauEstimate];
  if (clarity < clarityFloor) return null;

  let refined = tauEstimate;
  if (tauEstimate > 1 && tauEstimate < maxTau) {
    const y0 = cmnd[tauEstimate - 1];
    const y1 = cmnd[tauEstimate];
    const y2 = cmnd[tauEstimate + 1];
    const denom = 2 * (2 * y1 - y2 - y0);
    if (Math.abs(denom) > 1e-9) refined += (y2 - y0) / denom;
  }

  const freq = sampleRate / refined;
  if (!Number.isFinite(freq) || freq < minFreq || freq > maxFreq) return null;
  return { freq, clarity, rms, midi: freqToMidi(freq) };
}

export function gradeFor(score) {
  if (score >= 92) {
    return {
      grade: 'S',
      label: 'Showstopper',
      note: 'You did not just sing it. You owned the room.',
    };
  }
  if (score >= 84) {
    return {
      grade: 'A',
      label: 'Headliner',
      note: 'Strong pitch and real stage presence. The encore is yours.',
    };
  }
  if (score >= 74) {
    return {
      grade: 'B',
      label: 'Warm-Up Act',
      note: 'A confident take. A little more breath support and you are headlining.',
    };
  }
  if (score >= 60) {
    return {
      grade: 'C',
      label: 'Open Mic',
      note: 'The bones are there. Turn the guide up and run it back.',
    };
  }
  return {
    grade: 'D',
    label: 'Brave Encore',
    note: 'Every great singer starts somewhere. Sing it again and beat this score.',
  };
}

function findNoteAt(notes, time) {
  let low = 0;
  let high = notes.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const note = notes[mid];
    if (time < note.start) high = mid - 1;
    else if (time >= note.end) low = mid + 1;
    else return mid;
  }
  return -1;
}

function findNextNote(notes, time) {
  let low = 0;
  let high = notes.length - 1;
  let result = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (notes[mid].start > time) {
      result = mid;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }
  return result;
}

function makeNoteStat(note, index) {
  return {
    index,
    start: note.start,
    end: note.end,
    dur: note.end - note.start,
    midi: note.midi,
    lineIndex: note.lineIndex,
    elapsed: 0,
    voiced: 0,
    qualitySum: 0,
    centsSum: 0,
    centsSqSum: 0,
    onsetVoiced: 0,
    earlyVoiced: 0,
    frames: 0,
  };
}

function summarizeNotes(stats, { final = false, minElapsed = 0.06 } = {}) {
  let elapsedTotal = 0;
  let voicedTotal = 0;
  let qualityTotal = 0;
  let voicedForQuality = 0;
  let timingWeighted = 0;
  let timingWeightTotal = 0;
  let controlWeighted = 0;
  let controlWeightTotal = 0;
  let perfect = 0;
  let missed = 0;
  let started = 0;

  const isPartial = final === 'partial';
  const isFinal = Boolean(final) && !isPartial;

  for (const note of stats) {
    const dur = Math.min(note.dur, isFinal ? note.dur : note.elapsed);
    if (dur <= 0) continue;
    started += 1;
    const span = dur;
    elapsedTotal += dur;
    voicedTotal += Math.min(note.voiced, dur);

    if (note.voiced > 0) {
      qualityTotal += note.qualitySum;
      voicedForQuality += note.voiced;
    }

    const onsetNeed = Math.min(0.12, Math.max(0.055, note.dur * 0.32));
    const onsetRatio = clamp((note.onsetVoiced + note.earlyVoiced) / onsetNeed, 0, 1);
    const sustain = clamp(note.voiced / Math.max(span, 1e-6), 0, 1);
    const noteTiming = 0.6 * onsetRatio + 0.4 * sustain;

    if (final || note.elapsed >= minElapsed) {
      timingWeighted += noteTiming * span;
      timingWeightTotal += span;
    }

    if (note.voiced >= 0.08 && (final || note.frames >= 3)) {
      const mean = note.centsSum / note.voiced;
      const variance = Math.max(0, note.centsSqSum / note.voiced - mean * mean);
      const std = Math.sqrt(variance);
      const steady = clamp(1 - std / 70, 0, 1);
      controlWeighted += steady * note.voiced;
      controlWeightTotal += note.voiced;
    }

    if (note.voiced > 0 && note.elapsed >= Math.min(note.dur, 0.2)) {
      const coverage = note.voiced / Math.max(span, 1e-6);
      const accuracy = note.qualitySum / Math.max(note.voiced, 1e-6);
      const earlyEnough = note.onsetVoiced + note.earlyVoiced >= onsetNeed * 0.75;
      if (coverage >= 0.62 && accuracy >= 0.78 && earlyEnough) perfect += 1;
      if (coverage < 0.22 || accuracy < 0.22) missed += 1;
    } else if (dur >= Math.min(note.dur, 0.28) && note.voiced === 0) {
      missed += 1;
    }
  }

  const pitch = voicedForQuality > 0 ? qualityTotal / voicedForQuality : 0;
  const timing = timingWeightTotal > 0 ? timingWeighted / timingWeightTotal : 0;
  const control = controlWeightTotal > 0 ? controlWeighted / controlWeightTotal : 0;
  const presence = elapsedTotal > 0 ? clamp(voicedTotal / elapsedTotal, 0, 1) : 0;
  const raw = 100 * (
    SCORE_WEIGHTS.pitch * pitch +
    SCORE_WEIGHTS.timing * timing +
    SCORE_WEIGHTS.control * control +
    SCORE_WEIGHTS.presence * presence
  );
  return {
    rawScore: raw,
    score: Math.round(raw * 10) / 10,
    metrics: {
      pitch: Math.round(pitch * 1000) / 10,
      timing: Math.round(timing * 1000) / 10,
      control: Math.round(control * 1000) / 10,
      presence: Math.round(presence * 1000) / 10,
    },
    perfect,
    missed,
    started,
    elapsedTotal,
    voicedTotal,
  };
}

/**
 * Streaming scorer. Feed one frame per animation tick:
 *   scorer.addFrame(timeSec, pitchResult | null, deltaSec)
 * then call getLive() while singing or finalize() at the end.
 */
export class Scorer {
  constructor(notes, { transpose = 0, lineCount = 0 } = {}) {
    this.notes = notes.map((note) => ({ ...note }));
    this.transpose = transpose;
    this.lineCount = lineCount || (notes.reduce((max, note) => Math.max(max, note.lineIndex + 1), 0));
    this.stats = this.notes.map(makeNoteStat);
    this.currentStreak = 0;
    this.bestStreak = 0;
    this.voicedTime = 0;
    this.inTuneTime = 0;
    this.frames = 0;
    this.lastTime = null;
  }

  addFrame(time, pitch, delta = 1 / 60) {
    const dt = clamp(delta, 0.004, 0.2);
    this.frames += 1;
    const voiced = Boolean(pitch && pitch.freq && pitch.clarity >= VOICE_CLARITY_FLOOR && pitch.rms >= VOICE_RMS_FLOOR);
    const index = findNoteAt(this.notes, time);
    let counted = false;
    let inTune = false;

    if (index >= 0) {
      const note = this.stats[index];
      const base = this.notes[index];
      const remaining = Math.max(0, note.dur - note.elapsed);
      const step = Math.min(dt, remaining);
      note.elapsed = Math.min(note.dur, note.elapsed + step);
      note.frames += 1;
      counted = true;
      if (voiced) {
        const cents = centsBetween(pitch.freq, base.midi + this.transpose);
        const quality = Math.exp(-Math.pow(cents / 60, 2));
        const onsetWindow = Math.min(0.32, note.dur * 0.85);
        note.voiced += step;
        note.qualitySum += quality * step;
        note.centsSum += cents * step;
        note.centsSqSum += cents * cents * step;
        if (time - note.start <= onsetWindow) note.onsetVoiced += step;
        this.voicedTime += step;
        if (Math.abs(cents) <= IN_TUNE_CENTS) {
          this.inTuneTime += step;
          this.currentStreak += step;
          this.bestStreak = Math.max(this.bestStreak, this.currentStreak);
          inTune = true;
        } else {
          this.currentStreak = 0;
        }
      } else {
        this.currentStreak = 0;
      }
    } else {
      const nextIndex = findNextNote(this.notes, time);
      if (nextIndex >= 0) {
        const next = this.stats[nextIndex];
        if (next.start - time <= 0.14) {
          const note = this.stats[nextIndex];
          const base = this.notes[nextIndex];
          note.frames += 1;
          if (voiced) {
            const cents = centsBetween(pitch.freq, base.midi + this.transpose);
            if (Math.abs(cents) <= 95) note.earlyVoiced += dt;
          }
        }
      }
      this.currentStreak = 0;
    }

    this.lastTime = time;
    return { counted, inTune };
  }

  getLive() {
    const summary = summarizeNotes(this.stats, { final: false });
    return {
      score: summary.score,
      rawScore: summary.rawScore,
      metrics: summary.metrics,
      streak: this.currentStreak,
      bestStreak: this.bestStreak,
      perfect: summary.perfect,
      started: summary.started,
      voicedTime: this.voicedTime,
      inTuneRatio: this.voicedTime > 0 ? this.inTuneTime / this.voicedTime : 0,
    };
  }

  finalize({ partial = false } = {}) {
    const summary = summarizeNotes(this.stats, { final: partial ? 'partial' : true });
    const lines = [];
    for (let lineIndex = 0; lineIndex < this.lineCount; lineIndex += 1) {
      const subset = this.stats.filter((note) => note.lineIndex === lineIndex);
      const lineSummary = summarizeNotes(subset, { final: partial ? 'partial' : true });
      const started = lineSummary.started > 0;
      lines.push({
        index: lineIndex,
        score: started ? lineSummary.score : null,
        metrics: lineSummary.metrics,
        started,
        missed: lineSummary.missed,
        perfect: lineSummary.perfect,
      });
    }
    const overall = Math.round(summary.rawScore * 10) / 10;
    const grade = gradeFor(overall);
    return {
      score: overall,
      grade: grade.grade,
      label: grade.label,
      note: grade.note,
      metrics: summary.metrics,
      lines,
      perfectNotes: summary.perfect,
      missedNotes: summary.missed,
      totalNotes: this.stats.length,
      bestStreak: Math.round(this.bestStreak * 10) / 10,
      inTunePct: this.voicedTime > 0 ? Math.round((this.inTuneTime / this.voicedTime) * 100) : 0,
      sungSeconds: Math.round(summary.voicedTotal * 10) / 10,
      partial,
    };
  }
}

/** A note this far from true pitch, in cents, still counts as in tune without a melody. */
export const FREE_TUNE_CENTS = 20;
const MIN_NOTE_SECONDS = 0.12;
/** Share of a song that is singing rather than intro, breaths and solos. */
const SUNG_SHARE = 0.4;

/**
 * Grades a voice with no melody to compare it to (YouTube songs and imports).
 * Every held note is measured against the nearest true semitone, so it hears
 * flat, sharp and wobbly singing but cannot tell whether it was the right tune.
 * Timing needs the melody too, so its weight is shared out among the rest.
 */
export class FreeScorer {
  constructor() {
    this.note = null;
    this.noteTime = 0;
    this.tuneTotal = 0;
    this.steadyTotal = 0;
    this.inTuneTime = 0;
    this.notes = 0;
    this.perfect = 0;
    this.missed = 0;
    this.voicedTime = 0;
    this.totalTime = 0;
    this.streak = 0;
    this.bestStreak = 0;
  }

  addFrame(time, pitch, delta = 1 / 60) {
    const dt = clamp(delta, 0.004, 0.2);
    this.totalTime += dt;
    const voiced = Boolean(pitch && pitch.freq && pitch.clarity >= VOICE_CLARITY_FLOOR && pitch.rms >= VOICE_RMS_FLOOR);
    if (!voiced) {
      this.closeNote();
      return;
    }
    this.voicedTime += dt;
    // wide enough for vibrato, too narrow for the next note of the tune
    if (this.note && Math.abs(pitch.midi - this.note.sum / this.note.dur) > 0.6) this.closeNote();
    this.note ??= { dur: 0, sum: 0, squares: 0 };
    this.note.dur += dt;
    this.note.sum += pitch.midi * dt;
    this.note.squares += pitch.midi * pitch.midi * dt;
  }

  closeNote() {
    const { note } = this;
    this.note = null;
    if (!note || note.dur < MIN_NOTE_SECONDS) return; // a slide between notes
    const mean = note.sum / note.dur;
    const off = Math.abs(mean - Math.round(mean)) * 100;
    const wobble = Math.sqrt(Math.max(0, note.squares / note.dur - mean * mean)) * 100;
    this.noteTime += note.dur;
    this.tuneTotal += Math.exp(-0.5 * (off / 20) ** 2) * note.dur;
    this.steadyTotal += clamp(1 - wobble / 70, 0, 1) * note.dur;
    this.notes += 1;
    if (off <= FREE_TUNE_CENTS) {
      this.perfect += 1;
      this.inTuneTime += note.dur;
      this.streak += note.dur;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
    } else {
      this.streak = 0;
      if (off > 35) this.missed += 1;
    }
  }

  getLive() {
    const heard = this.noteTime || 1;
    // random notes average about 0.5 here and a trained voice about 0.9
    const pitch = clamp((this.tuneTotal / heard - 0.4) / 0.5, 0, 1);
    const control = this.steadyTotal / heard;
    const presence = this.totalTime > 0 ? clamp(this.voicedTime / (this.totalTime * SUNG_SHARE), 0, 1) : 0;
    const { pitch: p, control: c, presence: s } = SCORE_WEIGHTS;
    const percent = (value) => Math.round(value * 1000) / 10;
    return {
      score: percent((p * pitch + c * control + s * presence) / (p + c + s)),
      metrics: { pitch: percent(pitch), control: percent(control), presence: percent(presence) },
      streak: this.streak,
      perfect: this.perfect,
      started: this.notes,
    };
  }

  finalize({ partial = false } = {}) {
    this.closeNote();
    const { score, metrics } = this.getLive();
    const grade = gradeFor(score);
    return {
      score,
      grade: grade.grade,
      label: grade.label,
      // the usual C note is about the guide melody, and there is none here
      note: grade.grade === 'C' ? 'The bones are there. Hold each note a little longer and run it back.' : grade.note,
      metrics,
      perfectNotes: this.perfect,
      missedNotes: this.missed,
      totalNotes: this.notes,
      bestStreak: Math.round(this.bestStreak * 10) / 10,
      inTunePct: this.noteTime > 0 ? Math.round((this.inTuneTime / this.noteTime) * 100) : 0,
      sungSeconds: Math.round(this.voicedTime * 10) / 10,
      partial,
    };
  }
}
