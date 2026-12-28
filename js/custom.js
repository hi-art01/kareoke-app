/**
 * Open-mic imports: timed-lyric parsing, the song object the stage plays, and
 * the backing-track store. Lyrics and titles live in localStorage with the rest
 * of the record; audio files are too big for that, so they sit in IndexedDB.
 */
import { GEL_BY_ID, GELS } from './songs.js';

const DB_NAME = 'footlight-custom';
const DB_VERSION = 1;
const STORE = 'tracks';

const MAX_CUE_SECONDS = 8;
const LAST_CUE_SECONDS = 5.5;
const STAMP = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

/** True when pasted lyrics carry LRC timestamps such as [00:12.00]. */
export function isTimedLyrics(text) {
  return /^\s*\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/m.test(text);
}

export function wordsForCustomLine(text, startTime, endTime) {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  const weights = tokens.map((token) => Math.max(2, token.length));
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  const spokenEnd = endTime - Math.min(0.35, (endTime - startTime) * 0.15);
  const span = Math.max(0.15, spokenEnd - startTime);
  let cursor = startTime;
  return tokens.map((token, index) => {
    const duration = (weights[index] / total) * span;
    const word = { text: token, start: cursor, end: cursor + duration };
    cursor += duration;
    return word;
  });
}

/**
 * Parse LRC text into cues: [{ text, start, end }]. A stamp with no words ends
 * the line before it. `duration` (seconds) drops cues past the end of the track.
 */
export function parseLrc(text, duration = 0) {
  const entries = [];
  let offsetSeconds = 0;

  for (const rawRow of text.split(/\r?\n/)) {
    const row = rawRow.trim();
    const offset = row.match(/^\[offset:\s*([+-]?\d+)\s*\]$/i);
    if (offset) {
      offsetSeconds = -Number(offset[1]) / 1000;
      continue;
    }
    const stamps = [...row.matchAll(STAMP)];
    if (!stamps.length) continue;
    // drop line stamps, metadata tags and per-word <mm:ss.xx> stamps
    const lyric = row.replace(/\[[^\]]*\]/g, '').replace(/<\d+:\d+(?:[.:]\d+)?>/g, '').replace(/\s+/g, ' ').trim();
    for (const [, minutes, seconds, fraction] of stamps) {
      entries.push({ time: Number(minutes) * 60 + Number(seconds) + Number(`0.${fraction || 0}`), text: lyric });
    }
  }

  const cues = entries
    .map((entry) => ({ ...entry, time: Math.max(0, entry.time + offsetSeconds) }))
    .sort((a, b) => a.time - b.time);
  const inTrack = duration > 1 ? cues.filter((entry) => entry.time < duration - 0.25) : cues;

  const lines = [];
  inTrack.forEach((entry, index) => {
    if (!entry.text) return;
    const next = inTrack[index + 1];
    const cap = entry.time + (next ? MAX_CUE_SECONDS : LAST_CUE_SECONDS);
    let end = Math.max(entry.time + 0.6, Math.min(next ? next.time : cap, cap));
    if (duration > 1) end = Math.min(end, duration);
    lines.push({ text: entry.text, start: entry.time, end });
  });

  if (lines.length) return { lines, error: null };
  return {
    lines,
    error: cues.some((entry) => entry.text)
      ? 'Those timestamps all fall after the end of the track.'
      : 'No timed lyric lines found. Each line needs a timestamp like [00:12.00].',
  };
}

/** Spread untimed lyric lines evenly across the track. */
function evenCues(lyrics, duration) {
  const step = duration / (lyrics.length + 1);
  return lyrics.map((text, index) => {
    const start = step * (index + 0.5);
    return { text, start, end: start + step * 0.86 };
  });
}

/** Turn a saved import into the same song shape the stage uses for originals. */
export function buildCustomSong(item, audioBuffer = null) {
  const gel = GEL_BY_ID[item.gelId] || GELS[0];
  const duration = audioBuffer ? audioBuffer.duration : item.duration;
  const timed = Boolean(item.cues && item.cues.length);
  const lines = (timed ? item.cues : evenCues(item.lyrics, duration)).map((cue, index) => ({
    index,
    text: cue.text,
    section: 'open',
    sectionName: 'Open mic',
    start: cue.start,
    end: cue.end,
    notes: [],
    // even cues are a guess, so only real timestamps earn word-by-word lighting
    words: timed ? wordsForCustomLine(cue.text, cue.start, cue.end) : [],
  }));
  const beatSec = 60 / 72;
  return {
    id: item.id,
    custom: true,
    title: item.title,
    artist: item.artist || 'Open mic',
    gelId: gel.id,
    gel,
    bpm: 72,
    beatSec,
    barSec: beatSec * 4,
    duration,
    lines,
    notes: [],
    lineCount: lines.length,
    sections: [{ id: 'open', name: item.youtube ? 'YouTube' : 'Open mic', type: 'open', start: 0, end: duration, startBar: 0, bars: 0 }],
    arrangement: null,
    audioBuffer,
    youtube: item.youtube || null,
  };
}

/* -------------------------------------------------------------------------- */
/* Backing tracks (IndexedDB)                                                  */
/* -------------------------------------------------------------------------- */

function withStore(mode, run) {
  return new Promise((resolve, reject) => {
    const open = window.indexedDB.open(DB_NAME, DB_VERSION);
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains(STORE)) open.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(STORE, mode);
      const request = run(tx.objectStore(STORE));
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

export function saveTrack(id, blob) {
  return withStore('readwrite', (tracks) => tracks.put({ id, blob }));
}

export async function loadTrack(id) {
  const record = await withStore('readonly', (tracks) => tracks.get(id));
  return record ? record.blob : null;
}

export function deleteTrack(id) {
  return withStore('readwrite', (tracks) => tracks.delete(id));
}

export function clearTracks() {
  return withStore('readwrite', (tracks) => tracks.clear());
}
