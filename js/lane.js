/**
 * The pitch lane: the gel card's evidence.
 * Expected notes are drawn in the song's gel; the singer's voice is drawn
 * in chalk with in-tune segments highlighted. Also holds the synthetic
 * singer used for the hidden demo flow.
 */
import { KEY_NAMES } from './songs.js';
import { Scorer, midiToFreq, freqToMidi } from './pitch.js';

const CHALK = 'rgba(243, 238, 226, 0.88)';
const GRID = 'rgba(243, 238, 226, 0.065)';
const GRID_C = 'rgba(243, 238, 226, 0.15)';
const LABEL = 'rgba(156, 151, 140, 0.92)';
const POCKET = '#FFC53D';
const MONO = '"Fragment Mono", ui-monospace, monospace';

export function noteIndexAt(notes, time) {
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

export function noteName(midi) {
  const rounded = Math.round(midi);
  return `${KEY_NAMES[((rounded % 12) + 12) % 12]}${Math.floor(rounded / 12) - 1}`;
}

function fmtClock(seconds) {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function songRange(song, transpose = 0, trace = null) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const note of song.notes) {
    const m = note.midi + transpose;
    lo = Math.min(lo, m);
    hi = Math.max(hi, m);
  }
  if (trace) {
    for (const point of trace) {
      if (point.midi == null) continue;
      if (point.midi < lo) lo = point.midi;
      if (point.midi > hi) hi = point.midi;
    }
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    lo = 57;
    hi = 69;
  }
  lo = Math.floor(lo) - 2;
  hi = Math.ceil(hi) + 2;
  if (hi - lo < 10) {
    const mid = (lo + hi) / 2;
    lo = Math.floor(mid - 5);
    hi = Math.ceil(mid + 5);
  }
  return { lo, hi };
}

function drawTrace(c, trace, { X, Y, tStart, tEnd, gel, mini, lineWidth }) {
  let prev = null;
  const step = trace.length > 1600 ? 2 : 1;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  for (let i = 0; i < trace.length; i += step) {
    const p = trace[i];
    if (p.t < tStart || p.t > tEnd || p.midi == null) {
      prev = null;
      continue;
    }
    const x = X(p.t);
    const y = Y(p.midi);
    if (prev) {
      c.strokeStyle = p.inTune ? gel : CHALK;
      c.lineWidth = p.inTune ? lineWidth : lineWidth * 0.8;
      c.beginPath();
      c.moveTo(prev.x, prev.y);
      c.lineTo(x, y);
      c.stroke();
    }
    prev = { x, y };
  }
  return prev;
}

/**
 * Draw a lane. Options:
 *  - song, transpose, trace, t (current song time)
 *  - full: whole-song view (scorecard previews and result sheet)
 *  - mini: compact preview in the scorecard column
 */
export function drawLane(canvas, options = {}) {
  if (!canvas) return;
  const { song, transpose = 0, trace = null, t = 0, full = false, mini = false } = options;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, canvas.clientWidth);
  const h = Math.max(1, canvas.clientHeight);
  const pw = Math.round(w * dpr);
  const ph = Math.round(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  const c = canvas.getContext('2d');
  if (!c) return;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);

  const notes = song.notes || [];
  const duration = Math.max(1, song.duration || 1);
  const gel = (song.gel && song.gel.hex) || '#FF5F7E';
  const hasTrace = Boolean(trace && trace.length);
  const range = songRange(song, transpose, hasTrace ? trace : null);

  const gutter = mini ? 24 : 34;
  const padTop = mini ? 5 : 10;
  const padBottom = mini ? 8 : 20;
  const plotL = gutter;
  const plotR = w - (mini ? 4 : 8);
  const plotW = Math.max(1, plotR - plotL);
  const plotTop = padTop;
  const plotBottom = h - padBottom;
  const plotH = Math.max(1, plotBottom - plotTop);

  const span = mini ? 0 : w < 720 ? 7.5 : 10;
  const tStart = full ? 0 : t - span * 0.27;
  const tEnd = full ? duration : tStart + span;
  const tNowLimit = full ? duration : t;
  const X = (time) => plotL + ((time - tStart) / (tEnd - tStart)) * plotW;
  const Y = (midi) => plotTop + (1 - (midi - range.lo) / (range.hi - range.lo)) * plotH;

  // --- horizontal pitch grid + octave labels
  c.font = `400 ${mini ? 10 : 12}px ${MONO}`;
  c.textAlign = 'right';
  c.textBaseline = 'middle';
  for (let m = range.lo; m <= range.hi; m += 1) {
    const isC = ((m % 12) + 12) % 12 === 0;
    if (!isC && (m - range.lo) % 2 !== 0) continue;
    const y = Math.round(Y(m)) + 0.5;
    if (y < plotTop - 1 || y > plotBottom + 1) continue;
    c.strokeStyle = isC ? GRID_C : GRID;
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(plotL, y);
    c.lineTo(plotR, y);
    c.stroke();
    if (isC) {
      c.fillStyle = LABEL;
      c.fillText(noteName(m), plotL - (mini ? 4 : 6), y);
    }
  }

  // --- time axis on whole-song views
  if (full && !mini) {
    const stepSec = duration > 70 ? 15 * Math.ceil(duration / 180) : 10;
    c.font = `400 11px ${MONO}`;
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    for (let sec = 0; sec <= duration; sec += stepSec) {
      const x = Math.round(X(sec)) + 0.5;
      if (x < plotL - 1 || x > plotR + 1) continue;
      c.strokeStyle = GRID;
      c.beginPath();
      c.moveTo(x, plotTop);
      c.lineTo(x, plotBottom + 4);
      c.stroke();
      c.fillStyle = LABEL;
      c.fillText(fmtClock(sec), Math.min(plotR - 10, Math.max(plotL + 10, x)), h - 4);
    }
  }
  if (full && mini) {
    // a light crop mark at the midpoint so the preview reads as a time axis
    c.strokeStyle = GRID;
    c.lineWidth = 1;
    for (let k = 1; k < 4; k += 1) {
      const x = Math.round(X((duration * k) / 4)) + 0.5;
      c.beginPath();
      c.moveTo(x, plotTop);
      c.lineTo(x, plotBottom);
      c.stroke();
    }
  }

  // --- expected melody
  const noteH = mini ? 2.8 : 5.5;
  const noteAlpha = hasTrace ? (mini ? 0.75 : 0.42) : mini ? 0.9 : 0.92;
  let activeNote = null;
  c.fillStyle = gel;
  for (const n of notes) {
    if (n.end < tStart || n.start > tEnd) continue;
    const x1 = Math.max(plotL, X(n.start));
    const x2 = Math.min(plotR, X(n.end));
    const width = x2 - x1;
    if (width < 0.4) continue;
    const y = Y(n.midi + transpose);
    const isActive = !full && n.start <= t && t < n.end;
    const isPast = !full && n.end < t;
    if (isActive) activeNote = n;
    c.globalAlpha = isPast ? noteAlpha * 0.42 : noteAlpha;
    c.fillRect(x1, y - noteH / 2, Math.max(1, width), noteH);
  }
  c.globalAlpha = 1;

  // --- the in-tune pocket around the note being sung right now
  if (!full && activeNote) {
    const x1 = Math.max(plotL, X(activeNote.start));
    const x2 = Math.min(plotR, X(activeNote.end));
    const y = Y(activeNote.midi + transpose);
    const half = Math.max(3.5, (0.45 / (range.hi - range.lo)) * plotH);
    c.globalAlpha = 0.2;
    c.fillStyle = POCKET;
    c.fillRect(x1, y - half, Math.max(1, x2 - x1), half * 2);
    c.globalAlpha = 1;
    c.strokeStyle = 'rgba(243, 238, 226, 0.75)';
    c.lineWidth = 1;
    c.strokeRect(x1 + 0.5, y - noteH / 2 - 0.5, Math.max(1, x2 - x1) - 1, noteH + 1);
  }

  // --- the singer
  let tip = null;
  if (hasTrace) {
    tip = drawTrace(c, trace, {
      X,
      Y,
      tStart,
      tEnd: Math.min(tEnd, tNowLimit),
      gel,
      mini,
      lineWidth: mini ? 1.3 : 2.5,
    });
  }
  if (!full && tip) {
    c.fillStyle = '#F3EEE2';
    c.beginPath();
    c.arc(tip.x, tip.y, mini ? 1.6 : 3, 0, Math.PI * 2);
    c.fill();
  }

  // --- playhead
  if (!full) {
    const px = Math.min(plotR, Math.max(plotL, X(t)));
    c.strokeStyle = 'rgba(243, 238, 226, 0.8)';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(px, plotTop - 4);
    c.lineTo(px, plotBottom + 4);
    c.stroke();
    c.fillStyle = '#F3EEE2';
    c.beginPath();
    c.moveTo(px - 4, plotTop - 5);
    c.lineTo(px + 4, plotTop - 5);
    c.lineTo(px, plotTop + 1);
    c.closePath();
    c.fill();
  }
}

/* -------------------------------------------------------------------------- */
/* Synthetic singer — used only by the hidden demo flow (?demo=1, ?demo=scorecard) */
/* -------------------------------------------------------------------------- */

export function makeDemoPlan(notes, seed = 1) {
  return notes.map((note, i) => {
    const h = (Math.imul(i + 1, 2654435761) ^ Math.imul(seed + 7, 40503)) >>> 0;
    const r = (h % 10000) / 10000;
    const bias = (r * 2 - 1) * 56;
    const skip = h % 41 === 3;
    const cutAt = h % 31 === 5 ? 0.6 + ((h >>> 8) % 25) / 100 : 1;
    return { bias, skip, cutAt };
  });
}

function demoCents(entry, t, i) {
  return entry.bias + Math.sin(t * 5.3 + i * 1.7) * 6 + Math.sin(t * 15.1 + i) * 2.5;
}

/** Pitch reading a synthetic-but-imperfect singer would produce at time t. */
export function demoPitchAt(notes, plan, t, transpose) {
  const i = noteIndexAt(notes, t);
  if (i < 0) return null;
  const note = notes[i];
  const entry = plan[i];
  if (entry.skip) return null;
  if (t > note.start + (note.end - note.start) * entry.cutAt) return null;
  const cents = demoCents(entry, t, i);
  const freq = midiToFreq(note.midi + transpose + cents / 100);
  return {
    freq,
    midi: freqToMidi(freq),
    clarity: 0.92,
    rms: 0.06,
    cents,
    inTune: Math.abs(cents) <= 45,
  };
}

/** Run a complete synthetic take through the real Scorer, offline. */
export function renderDemoTake(song, transpose = 0, seed = 1) {
  const scorer = new Scorer(song.notes, { transpose, lineCount: song.lineCount });
  const plan = makeDemoPlan(song.notes, seed);
  const trace = [];
  const dt = 1 / 60;
  let lastT = 0;
  let frame = 0;
  for (let t = 0; t <= song.duration + 0.001; t += dt) {
    const pitch = demoPitchAt(song.notes, plan, t, transpose);
    scorer.addFrame(t, pitch, Math.min(0.2, Math.max(0.004, t - lastT)));
    lastT = t;
    frame += 1;
    if (frame % 2 === 0) {
      trace.push(pitch
        ? { t, midi: pitch.midi, cents: pitch.cents, inTune: pitch.inTune }
        : { t, midi: null });
    }
  }
  return { result: scorer.finalize(), trace, plan };
}
