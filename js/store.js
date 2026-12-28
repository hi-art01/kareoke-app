/**
 * Belter local record: settings, singers, takes, records, open-mic imports.
 * Everything lives in this browser's localStorage. There is no server.
 */

/** The app's first name. Changing it would orphan everyone's saved takes. */
export const STORE_KEY = 'footlight.v1';
export const MAX_TAKES = 200;
export const DEFAULT_SINGER = 'Singer';
const MAX_SINGER_NAME = 24;

export const DEFAULT_SETTINGS = Object.freeze({
  singer: DEFAULT_SINGER,
  deviceId: '',
  gain: 1,
  /** Seconds between singing a note and the pitch reading for it arriving. */
  micDelay: 0.08,
  backing: 0.8,
  guide: 0.3,
  record: false,
});

export function emptyStore() {
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    singers: [],
    keyShift: {},
    takes: [],
    /** The house record for each song, whoever holds it. */
    bests: {},
    /** Achievement ids, kept so trimming old takes never takes one away. */
    earned: [],
    openMic: [],
    /** Hearted songs, with enough about each to bring a searched one back. */
    lineup: [],
    createdAt: Date.now(),
  };
}

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

const objectOr = (value, fallback) => (isObject(value) ? value : fallback);
const listOr = (value) => (Array.isArray(value) ? value : []);

function isLineupSong(song) {
  return isObject(song) && isText(song.id) && isText(song.title) && Number.isFinite(song.duration);
}

/** Fill in whatever a saved record is missing, including older saves. */
function normalise(parsed) {
  const base = emptyStore();
  const store = {
    ...base,
    ...parsed,
    settings: { ...base.settings, ...objectOr(parsed.settings, {}) },
    singers: listOr(parsed.singers).filter((name) => typeof name === 'string'),
    keyShift: objectOr(parsed.keyShift, {}),
    takes: listOr(parsed.takes).filter(isObject),
    bests: objectOr(parsed.bests, {}),
    earned: listOr(parsed.earned),
    openMic: listOr(parsed.openMic).filter(isObject),
    lineup: listOr(parsed.lineup).filter(isLineupSong),
  };
  // takes saved before singers were tracked all belong to the one singer
  for (const entry of [...store.takes, ...Object.values(store.bests).filter(isObject)]) {
    if (!entry.singer) entry.singer = store.settings.singer;
  }
  return store;
}

export function loadStore() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORE_KEY));
    return isObject(parsed) ? normalise(parsed) : emptyStore();
  } catch {
    return emptyStore();
  }
}

export function saveStore(store) {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/* Singers                                                                     */
/* -------------------------------------------------------------------------- */

/** Everyone on the bill, in name order. */
export function singersOf(store) {
  const { singer } = store.settings;
  const names = new Set([...store.singers, ...store.takes.map((take) => take.singer), singer]);
  // the placeholder drops off once a real name has replaced it
  if (singer !== DEFAULT_SINGER && !store.takes.some((take) => take.singer === DEFAULT_SINGER)) names.delete(DEFAULT_SINGER);
  return [...names].filter(Boolean).sort((a, b) => a.localeCompare(b));
}

function cleanName(name) {
  return String(name).replace(/\s+/g, ' ').trim().slice(0, MAX_SINGER_NAME).trim();
}

function sameName(store, name) {
  return singersOf(store).find((entry) => entry.toLowerCase() === name.toLowerCase());
}

/** Put a name on the bill. Returns the name to use, or '' when it is blank. */
export function addSinger(store, name) {
  const clean = cleanName(name);
  if (!clean) return '';
  const known = sameName(store, clean);
  if (known) return known;
  store.singers.push(clean);
  return clean;
}

/** Rename the current singer everywhere. False when the name is blank or taken. */
export function renameSinger(store, name) {
  const from = store.settings.singer;
  const to = cleanName(name);
  const taken = sameName(store, to);
  if (!to || (taken && taken !== from)) return false;
  for (const entry of [...store.takes, ...Object.values(store.bests)]) {
    if (entry.singer === from) entry.singer = to;
    if (entry.beat?.singer === from) entry.beat.singer = to;
  }
  store.singers = store.singers.map((entry) => (entry === from ? to : entry));
  store.settings.singer = to;
  return true;
}

/* -------------------------------------------------------------------------- */
/* Lineup                                                                      */
/* -------------------------------------------------------------------------- */

export function inLineup(store, songId) {
  return store.lineup.some((song) => song.id === songId);
}

/** Heart a song, or take the heart back. Returns whether it is now in the lineup. */
export function toggleLineup(store, { id, title, artist, genre, gelId, duration }) {
  if (inLineup(store, id)) {
    store.lineup = store.lineup.filter((song) => song.id !== id);
    return false;
  }
  store.lineup.push({ id, title, artist, genre, gelId, duration });
  return true;
}

/* -------------------------------------------------------------------------- */
/* Takes and records                                                           */
/* -------------------------------------------------------------------------- */

export function latestTake(store) {
  return store.takes.length ? store.takes[store.takes.length - 1] : null;
}

/** Take numbers keep counting after old takes are trimmed from the ledger. */
export function nextTakeNumber(store) {
  return store.takes.reduce((highest, take) => Math.max(highest, take.number || 0), 0) + 1;
}

/** Scored takes sung to the end: the only ones that set records or stats. */
function fullTakes(store) {
  return store.takes.filter((take) => take.kind === 'scored' && !take.partial && Number.isFinite(take.score));
}

const topOf = (takes) => takes.reduce((top, take) => (!top || take.score > top.score ? take : top), null);

/** The house record for a song. */
export function bestFor(store, songId) {
  return store.bests[songId] || null;
}

/** One singer's best on a song. */
export function singerBest(store, songId, singer) {
  const record = bestFor(store, songId);
  if (record && record.singer === singer) return record;
  return topOf(fullTakes(store).filter((take) => take.songId === songId && take.singer === singer));
}

function toRecord(take) {
  const { score, grade, label, id, at, keyLabel, singer } = take;
  return { score, grade, label, takeId: id, at, keyLabel, singer };
}

/** Drop the oldest takes past the limit, but never a singer's best on a song. */
function trimTakes(store) {
  const bests = new Map();
  for (const take of fullTakes(store)) {
    const key = `${take.singer}\n${take.songId}`;
    bests.set(key, topOf([bests.get(key), take].filter(Boolean)));
  }
  const keep = new Set(bests.values());
  while (store.takes.length > MAX_TAKES) {
    store.takes.splice(Math.max(0, store.takes.findIndex((take) => !keep.has(take))), 1);
  }
}

/**
 * Save a take and mark what it achieved: `isBest` (this singer's best on the
 * song), `beat` (the record it took from someone else) and `unlocked`.
 */
export function addTake(store, take) {
  const before = achievements(store);
  const [full] = fullTakes({ takes: [take] });
  if (full) {
    const own = singerBest(store, take.songId, take.singer);
    const record = bestFor(store, take.songId);
    if (!own || take.score > own.score) take.isBest = true;
    if (!record || take.score > record.score) {
      if (record && record.singer !== take.singer) take.beat = { singer: record.singer, score: record.score };
      store.bests[take.songId] = toRecord(take);
    }
  }
  store.takes.push(take);
  store.takes.sort((a, b) => a.at - b.at);
  const after = achievements(store);
  store.earned = after.filter((item) => item.earned).map((item) => item.id);
  take.unlocked = after.filter((item, index) => item.earned && !before[index].earned).map((item) => item.name);
  trimTakes(store);
  return take;
}

export function removeTake(store, take) {
  store.takes = store.takes.filter((entry) => entry.id !== take.id);
  if (bestFor(store, take.songId)?.takeId !== take.id) return;
  const next = topOf(fullTakes(store).filter((entry) => entry.songId === take.songId));
  if (next) store.bests[take.songId] = toRecord(next);
  else delete store.bests[take.songId];
}

/** Credit a take to someone else, as if they had been picked before it started. */
export function creditTake(store, take, singer) {
  if (take.singer === singer) return;
  const { unlocked } = take;
  removeTake(store, take);
  delete take.isBest;
  delete take.beat;
  take.singer = singer;
  addTake(store, take);
  take.unlocked = unlocked;
}

/** How a take did, in one line, given its singer's best on that song. */
export function bestLine(take, best) {
  if (take.partial) return { text: 'Ended early · not counted as a best', isBest: false };
  if (take.beat) return { text: `New house record · beat ${take.beat.singer}’s ${take.beat.score.toFixed(1)}`, isBest: true };
  if (take.isBest) return { text: 'New personal best', isBest: true };
  if (best) return { text: `Personal best ${best.score.toFixed(1)} · ${best.grade}`, isBest: false };
  return { text: 'Saved to your ledger', isBest: false };
}

/* -------------------------------------------------------------------------- */
/* Stats                                                                       */
/* -------------------------------------------------------------------------- */

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const round1 = (value) => Math.round(value * 10) / 10;

export function storeStats(store) {
  const full = fullTakes(store);
  return {
    count: store.takes.length,
    scored: full.length,
    average: full.length ? round1(mean(full.map((take) => take.score))) : null,
    best: full.length ? topOf(full).score : null,
    inTune: full.length ? Math.round(mean(full.map((take) => take.inTunePct || 0))) : null,
    songs: new Set(full.map((take) => take.songId)).size,
  };
}

/** Singers ranked by house records held, then by their best take. */
export function standings(store) {
  const bySinger = new Map();
  for (const take of fullTakes(store)) bySinger.set(take.singer, [...(bySinger.get(take.singer) || []), take]);
  const holders = Object.values(store.bests).map((record) => record.singer);
  return [...bySinger].map(([singer, takes]) => ({
    singer,
    takes: takes.length,
    average: round1(mean(takes.map((take) => take.score))),
    best: topOf(takes).score,
    records: holders.filter((holder) => holder === singer).length,
  })).sort((a, b) => b.records - a.records || b.best - a.best);
}

const ACHIEVEMENT_DEFS = [
  { id: 'first', name: 'First take', note: 'Sing one song all the way through.' },
  { id: 'five', name: 'Room warmed up', note: 'Finish five takes.' },
  { id: 'a', name: 'Headliner', note: 'Earn an A on any song.' },
  { id: 's', name: 'Showstopper', note: 'Earn an S on any song.' },
  { id: 'full', name: 'Full set', note: 'Sing all six built-in songs.' },
  { id: 'hard', name: 'Leave it on the stage', note: 'Score 80 or more on Static Hearts.' },
  { id: 'tune', name: 'Ear of the room', note: 'Finish a take 90% in tune.' },
  { id: 'encore', name: 'Encore', note: 'Sing the same song three times.' },
];

export function achievements(store) {
  const takes = fullTakes(store);
  const songCounts = new Map();
  for (const take of takes) songCounts.set(take.songId, (songCounts.get(take.songId) || 0) + 1);
  const earned = {
    first: takes.length >= 1,
    five: takes.length >= 5,
    a: takes.some((take) => take.grade === 'A' || take.grade === 'S'),
    s: takes.some((take) => take.grade === 'S'),
    full: [...songCounts.keys()].filter((id) => !/^(yt-|om)/.test(id)).length >= 6,
    hard: takes.some((take) => take.songId === 'static-hearts' && take.score >= 80),
    tune: takes.some((take) => (take.inTunePct || 0) >= 90),
    encore: [...songCounts.values()].some((count) => count >= 3),
  };
  return ACHIEVEMENT_DEFS.map((def) => ({ ...def, earned: Boolean(earned[def.id]) || store.earned.includes(def.id) }));
}

export function formatDate(timestamp) {
  if (!Number.isFinite(timestamp)) return '—';
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/* -------------------------------------------------------------------------- */
/* Backup                                                                      */
/* -------------------------------------------------------------------------- */

export function exportBackup(store) {
  const payload = {
    app: 'Belter',
    exportedAt: new Date().toISOString(),
    store,
  };
  return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
}

const isText = (value) => typeof value === 'string' && value.length > 0;
const areNumbers = (...values) => values.every(Number.isFinite);

function isTake(take) {
  if (!isText(take.id) || !isText(take.title) || !isText(take.songId) || !areNumbers(take.number, take.at)) return false;
  if (take.kind === 'open') return isObject(take.monitor) && areNumbers(take.monitor.hold, take.monitor.range);
  if (take.beat && !areNumbers(take.beat.score)) return false;
  return take.kind === 'scored' && isText(take.grade) && isObject(take.metrics) && areNumbers(take.score, take.bestStreak);
}

function isImport(item) {
  return isText(item.id) && isText(item.title) && Number.isFinite(item.duration)
    && Array.isArray(item.lyrics) && item.lyrics.every(isText)
    && (!item.youtube || /^[\w-]{11}$/.test(item.youtube))
    && (!item.cues || (Array.isArray(item.cues) && item.cues.every((cue) => isText(cue?.text) && areNumbers(cue.start, cue.end))));
}

/** Read an exported backup, keeping only entries the app can show. Throws if it is not one. */
export function readBackup(text) {
  const parsed = JSON.parse(text);
  if (!isObject(parsed) || !isObject(parsed.store) || !Array.isArray(parsed.store.takes)) throw new Error('Not a backup.');
  const store = normalise(parsed.store);
  store.takes = store.takes.filter(isTake);
  store.openMic = store.openMic.filter(isImport);
  store.bests = Object.fromEntries(Object.entries(store.bests)
    .filter(([, record]) => isObject(record) && Number.isFinite(record.score) && isText(record.grade)));
  return store;
}

/** Add a backup to the current record. Nothing already here is lost. */
export function mergeBackup(store, backup) {
  // "Sam" there and "sam" here are the same singer
  for (const entry of [...backup.takes, ...Object.values(backup.bests)]) {
    entry.singer = sameName(store, entry.singer) || entry.singer;
  }
  const missing = (ours, theirs) => theirs.filter((entry) => !ours.some((own) => own.id === entry.id));
  const takes = missing(store.takes, backup.takes);
  const imports = missing(store.openMic, backup.openMic);
  const lineup = missing(store.lineup, backup.lineup);

  if (!store.takes.length && !store.openMic.length) { // a fresh room takes the old settings too
    for (const [key, fallback] of Object.entries(DEFAULT_SETTINGS)) {
      if (key !== 'deviceId' && typeof backup.settings[key] === typeof fallback) store.settings[key] = backup.settings[key];
    }
  }
  store.takes = [...store.takes, ...takes].sort((a, b) => a.at - b.at);
  store.openMic = [...store.openMic, ...imports];
  store.lineup = [...store.lineup, ...lineup];
  for (const [songId, record] of Object.entries(backup.bests)) {
    if (!store.bests[songId] || record.score > store.bests[songId].score) store.bests[songId] = record;
  }
  store.keyShift = { ...backup.keyShift, ...store.keyShift };
  for (const name of backup.singers) addSinger(store, name);
  store.earned = [...new Set([...store.earned, ...backup.earned])];
  trimTakes(store);
  return { takes: takes.length, imports: imports.length, lineup: lineup.length };
}
