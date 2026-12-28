/**
 * The printed scorecard. One sheet for a scored take, with or without a melody
 * behind it, a listen-through, or an ungraded open-mic take from an older save.
 */
import { findSong, GEL_BY_ID, GELS } from './songs.js';
import { drawLane } from './lane.js';
import { bestLine } from './store.js';
import { SCORE_WEIGHTS } from './pitch.js';

const $ = (id) => document.getElementById(id);

const SIGNALS = [
  ['pitch', 'Pitch'],
  ['timing', 'Timing'],
  ['control', 'Control'],
  ['presence', 'Presence'],
];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function signalRow(name, weight, value, width) {
  const li = el('li', 'result-signal');
  const head = el('div', 'result-signal-head');
  head.append(el('span', 'result-signal-name', name));
  head.append(el('span', 'result-signal-weight', weight));
  head.append(el('span', 'result-signal-val', value));
  const bar = el('div', 'result-signal-bar');
  const fill = el('i');
  fill.style.width = `${Math.max(0, Math.min(100, width))}%`;
  bar.append(fill);
  li.append(head, bar);
  return li;
}

function markFor(score, missed) {
  if (score == null) return 'none';
  if (score >= 80 && !missed) return 'perfect';
  if (score >= 60) return 'good';
  return 'missed';
}

export function showResult(take, options = {}) {
  const { trace = null, best = null, voiceUrl = null, voiceExt = 'webm' } = options;
  const song = findSong(take.songId);
  const gel = GEL_BY_ID[take.gelId] || GELS[0];
  const kind = take.kind || 'scored';
  const isOpen = kind === 'open';
  const isListen = kind === 'listen';

  document.documentElement.style.setProperty('--gel', gel.hex);
  const root = $('result');
  root.dataset.kind = kind;
  root.dataset.gel = gel.id;
  root.hidden = false;
  root.scrollTop = 0;

  $('resultKicker').textContent = isOpen
    ? `Open mic${take.demo ? ' · synthetic demo' : ''}`
    : isListen
      ? 'Listen-through'
      : `Scorecard · Take ${pad2(take.number)}${take.demo ? ' · synthetic demo take' : ''}`;

  const unlocked = take.unlocked || [];
  $('resultUnlocked').hidden = !unlocked.length;
  $('resultUnlocked').textContent = `Unlocked: ${unlocked.join(', ')}`;

  $('resultTitle').textContent = take.title || song?.title || 'Untitled';
  $('resultSub').textContent = isOpen
    ? `${take.artist || 'Open mic'} · ${gel.code} ${gel.name} · unscored`
    : `${take.artist || ''} · ${gel.code} ${gel.name} · ${take.keyLabel || ''}`;

  const stamp = $('resultStamp');
  stamp.style.setProperty('--gel', gel.hex);
  const stampTop = stamp.querySelector('.stamp-top');
  if (stampTop) stampTop.textContent = isListen ? 'Not a take' : isOpen ? 'No grade' : 'Belter grade';
  $('gradeLetter').textContent = isListen || isOpen ? '—' : take.grade || '—';
  $('gradeLabel').textContent = isListen ? 'No score' : isOpen ? 'Open mic' : take.label || '';

  const scoreValue = $('resultScore');
  const outof = document.querySelector('.result-outof');
  const bestEl = $('resultBest');
  const note = $('resultNote');
  const quick = $('resultQuick');
  const mid = document.querySelector('.result-mid');
  const linesSection = document.querySelector('.result-lines');
  const laneLegend = document.querySelector('.lane-legend-text');

  bestEl.classList.remove('is-best');

  if (isListen) {
    scoreValue.textContent = '—';
    outof.textContent = 'not a take';
    bestEl.textContent = 'Listen-throughs are not saved';
    note.textContent = 'You heard the guide and followed the lyrics. Listening is not a take — press Start singing when you want the room to grade you.';
    quick.hidden = true;
    mid.hidden = true;
    linesSection.hidden = true;
    $('resultFootNote').textContent = 'Nothing was recorded. Nothing was uploaded.';
  } else if (isOpen) {
    scoreValue.textContent = '—';
    outof.textContent = 'unscored';
    bestEl.textContent = take.demo
      ? 'Synthetic demo — nothing saved'
      : 'No reference melody — no grade invented';
    note.textContent = 'Belter monitored your voice instead of scoring pitch. Here is what the room heard.';
    quick.hidden = false;
    mid.hidden = false;
    linesSection.hidden = true;
    $('quickPerfect').textContent = `${take.monitor?.presence ?? 0}%`;
    $('quickMissed').textContent = `${take.monitor?.stability ?? 0}%`;
    $('quickStreak').textContent = `${(take.monitor?.hold ?? 0).toFixed(1)}s`;
    $('quickInTune').textContent = `${(take.monitor?.range ?? 0).toFixed(1)} st`;
    ['Presence', 'Steadiness', 'Longest hold', 'Range'].forEach((label, i) => {
      const dt = quick.querySelectorAll('dt')[i];
      if (dt) dt.textContent = label;
    });
    $('resultFootNote').textContent = take.demo
      ? 'Synthetic demo monitor · nothing was saved or uploaded.'
      : 'Open mic takes are kept in your ledger, unscored. Nothing was uploaded.';
  } else {
    scoreValue.textContent = Number.isFinite(take.score) ? take.score.toFixed(1) : '—';
    outof.textContent = 'out of 100';
    if (take.demo) {
      bestEl.textContent = take.partial
        ? 'Synthetic demo · ended early · not saved'
        : 'Synthetic demo · not saved to your ledger';
    } else {
      const line = bestLine(take, best);
      bestEl.textContent = line.text;
      bestEl.classList.toggle('is-best', line.isBest);
    }
    note.textContent = take.note || '';
    quick.hidden = false;
    mid.hidden = false;
    linesSection.hidden = !take.lines;
    SHORT_DT.forEach((label, i) => {
      const dt = quick.querySelectorAll('dt')[i];
      if (dt) dt.textContent = label;
    });
    $('quickPerfect').textContent = String(take.perfectNotes ?? 0);
    $('quickMissed').textContent = String(take.missedNotes ?? 0);
    $('quickStreak').textContent = `${(take.bestStreak ?? 0).toFixed(1)}s`;
    $('quickInTune').textContent = `${take.inTunePct ?? 0}%`;
    $('resultFootNote').textContent = take.demo
      ? `Synthetic demo take · ${take.totalNotes ?? 0} notes · ${song?.lineCount ?? 0} lines · nothing was saved.`
      : !take.lines
        ? 'Graded on tuning, steadiness and how much you sang. With no melody on file, the tune itself is not checked.'
        : `${take.totalNotes ?? 0} notes · ${song?.lineCount ?? 0} lines · saved to this browser only. Nothing was uploaded.`;
  }

  // --- signals
  document.querySelector('.result-signals-wrap .sub').textContent = isOpen ? 'What the room heard' : 'Weighted signals';
  const signalList = $('resultSignals');
  signalList.replaceChildren();
  if (isOpen) {
    const m = take.monitor || {};
    signalList.append(
      signalRow('Presence', 'measured', `${m.presence ?? 0}%`, m.presence ?? 0),
      signalRow('Steadiness', 'measured', `${m.stability ?? 0}%`, m.stability ?? 0),
      signalRow('Longest hold', 'measured', `${(m.hold ?? 0).toFixed(1)}s`, ((m.hold ?? 0) / 10) * 100),
      signalRow('Range', 'measured', `${(m.range ?? 0).toFixed(1)} st`, ((m.range ?? 0) / 24) * 100),
    );
  } else if (!isListen) {
    const metrics = take.metrics || {};
    const measured = SIGNALS.filter(([key]) => Number.isFinite(metrics[key]));
    const total = measured.reduce((sum, [key]) => sum + SCORE_WEIGHTS[key], 0);
    for (const [key, name] of measured) {
      const weight = `${Math.round((SCORE_WEIGHTS[key] / total) * 100)}%`;
      signalList.append(signalRow(name, weight, String(Math.round(metrics[key])), metrics[key]));
    }
  }

  // --- lane
  if (!isListen) {
    if (laneLegend) {
      if (isOpen) {
        laneLegend.replaceChildren();
        const you = el('span');
        const youDot = el('i', 'lg lg-voice');
        you.append(youDot, document.createTextNode('You'));
        laneLegend.append(you);
      } else {
        laneLegend.replaceChildren();
        const mk = (cls, label) => {
          const span = el('span');
          span.append(el('i', `lg ${cls}`), document.createTextNode(label));
          return span;
        };
        laneLegend.append(
          ...(take.lines ? [mk('lg-gel', 'Expected melody')] : []),
          mk('lg-voice', 'You, off pitch'),
          mk('lg-hit', 'You, in tune'),
        );
      }
    }
    const base = song || { notes: [], duration: take.duration || 1, gel };
    lastLane = {
      song: isOpen ? { ...base, notes: [], duration: take.duration || base.duration, gel } : base,
      transpose: take.transpose || 0,
      trace,
      full: true,
      mini: false,
    };
    drawLane($('resultLane'), lastLane);
  }

  // --- line grid
  const lineGrid = $('resultLines');
  lineGrid.replaceChildren();
  if (take.lines && song) {
    const scores = Array.isArray(take.lines) ? take.lines : [];
    song.lines.forEach((line, index) => {
      const score = scores[index];
      const mark = take.marks?.[index] || markFor(score, false);
      const row = el('li', `line-row${score == null ? ' is-unsung' : ''}`);
      row.dataset.mark = mark;
      row.append(el('span', 'line-index', pad2(index + 1)));
      row.append(el('span', 'line-text', line.text));
      const bar = el('span', 'line-bar');
      const fill = el('i');
      fill.style.width = `${Math.max(0, Math.min(100, score ?? 0))}%`;
      bar.append(fill);
      row.append(bar);
      row.append(el('span', 'line-score', score == null ? '—' : String(Math.round(score))));
      const markEl = el('span', mark === 'none' ? 'mark' : `mark mark-${mark}`);
      markEl.setAttribute('aria-label', mark === 'none' ? 'not sung' : mark);
      row.append(markEl);
      lineGrid.append(row);
    });
  }

  // --- actions
  for (const id of ['againBtn', 'againBtn2']) $(id).textContent = isListen ? 'Sing it now' : 'Sing it again';
  $('printBtn').hidden = isListen;

  const play = $('playVoiceBtn');
  const save = $('saveVoiceLink');
  if (voiceUrl && !isListen) {
    play.hidden = false;
    play.textContent = 'Play your take';
    play.setAttribute('aria-pressed', 'false');
    save.hidden = false;
    save.href = voiceUrl;
    save.download = `belter-${(take.title || 'take').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${voiceExt}`;
  } else {
    play.hidden = true;
    save.hidden = true;
    save.removeAttribute('href');
  }

  const sheet = $('resultSheet');
  sheet.focus({ preventScroll: true });
  root.scrollTop = 0;
}

const SHORT_DT = ['Clean notes', 'Missed', 'Longest run', 'In tune'];

export function hideResult() {
  const root = $('result');
  root.hidden = true;
}

let lastLane = null;

/** Re-draw the scorecard pitch lane after a viewport resize. */
export function redrawResultLane(take, trace) {
  const canvas = $('resultLane');
  if (!canvas || !lastLane || !take) return;
  const root = $('result');
  if (!root || root.hidden || canvas.clientWidth < 10) return;
  const song = findSong(take.songId);
  const gel = GEL_BY_ID[take.gelId] || GELS[0];
  const isOpen = (take.kind || 'scored') === 'open';
  const base = song || { notes: [], duration: take.duration || 1, gel };
  drawLane(canvas, {
    song: isOpen ? { ...base, notes: [], duration: take.duration || base.duration, gel } : base,
    transpose: take.transpose || 0,
    trace: trace || lastLane.trace,
    full: true,
  });
}
