/**
 * Desk rendering: songbook, stage, gel strip, scorecard column, library,
 * open-mic list and the progress sheet. Pure DOM work — app.js owns state.
 */
import { SONGS, findSong, formatTime, keyLabelFor, transposeRange } from './songs.js';
import { GEL_BY_ID } from './songs.js';
import {
  bestFor, singerBest, bestLine, latestTake, singersOf, standings, storeStats, achievements, formatDate, inLineup,
} from './store.js';
import { drawLane } from './lane.js';
import { YOUTUBE_SONGS, recallSong } from './youtube.js';

const SONGBOOK = [...SONGS, ...YOUTUBE_SONGS];
const LINEUP = 'Lineup';

/** Hearted songs first, then the rest of the book. */
function songbook(store) {
  const hearted = store.lineup.map((song) => recallSong(song.id, song)).filter(Boolean);
  return [...new Set([...hearted, ...SONGBOOK])];
}

function inCategory(store, song, category) {
  return category === 'All' || (category === LINEUP ? inLineup(store, song.id) : song.category === category);
}

const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

/** Two-tap confirm: the first tap arms the button, the second one acts. */
export function confirmTap(button, armedLabel, action) {
  const label = button.textContent;
  let timer = 0;
  const disarm = () => {
    window.clearTimeout(timer);
    timer = 0;
    button.textContent = label;
  };
  button.addEventListener('click', () => {
    if (timer) {
      disarm();
      action();
      return;
    }
    button.textContent = armedLabel;
    timer = window.setTimeout(disarm, 4200);
  });
  return disarm;
}

/* -------------------------------------------------------------------------- */
/* Singer picker                                                               */
/* -------------------------------------------------------------------------- */

/** Real names are trimmed, so none starts with a space. */
const NEW_SINGER = ' new';

export function fillSingers(select, store, current) {
  select.replaceChildren(
    ...singersOf(store).map((name) => new Option(name, name)),
    new Option('+ New singer…', NEW_SINGER),
  );
  select.value = current;
}

/**
 * A select of everyone on the bill whose last option swaps in a name field.
 * Calls onPick with the chosen or typed name, or null when the field is abandoned.
 */
export function bindSingerPicker(select, input, onPick) {
  const close = (name) => {
    if (input.hidden) return;
    const hadFocus = document.activeElement === input;
    input.hidden = true;
    input.value = '';
    select.hidden = false;
    if (hadFocus) select.focus({ preventScroll: true });
    onPick(name);
  };
  select.addEventListener('change', () => {
    if (select.value !== NEW_SINGER) {
      onPick(select.value);
      return;
    }
    select.hidden = true;
    input.hidden = false;
    input.focus();
  });
  input.addEventListener('blur', () => close(input.value.trim() || null));
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close(event.key === 'Enter' ? input.value.trim() || null : null);
  });
}

function gelOf(take) {
  return GEL_BY_ID[take?.gelId] || SONGS[0].gel;
}

export function categories() {
  return ['All', LINEUP, ...new Set(SONGBOOK.map((song) => song.category))];
}

export function transposeFor(store, songId) {
  const value = Number(store.keyShift[songId]);
  if (!Number.isFinite(value)) return 0;
  return Math.max(-6, Math.min(6, Math.round(value)));
}

/* -------------------------------------------------------------------------- */
/* Songbook                                                                    */
/* -------------------------------------------------------------------------- */

/** The heart that keeps a song in the lineup. */
export function heartButton(ui, song) {
  const button = el('button', 'heart');
  button.type = 'button';
  button.dataset.heart = song.id;
  button.setAttribute('aria-label', `Keep ${song.title} in your lineup`);
  button.setAttribute('aria-pressed', String(inLineup(ui.store, song.id)));
  button.innerHTML = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M10 17S2.5 12.6 2.5 7.4A3.9 3.9 0 0 1 10 5.9a3.9 3.9 0 0 1 7.5 1.5C17.5 12.6 10 17 10 17Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg><span aria-hidden="true">Lineup</span>';
  button.addEventListener('click', () => ui.handlers.toggleHeart(song));
  return button;
}

function songRow(ui, song) {
  const best = singerBest(ui.store, song.id, ui.store.settings.singer);
  const li = el('li');
  const btn = el('button', 'song-row');
  btn.type = 'button';
  btn.dataset.id = song.id;
  btn.style.setProperty('--row-gel', song.gel.hex);
  const selected = song.id === ui.state.queueId;
  btn.setAttribute('aria-current', String(selected));
  btn.setAttribute(
    'aria-label',
    `${song.title} by ${song.artist}. ${song.genre}, ${formatTime(song.duration)}, ${song.difficulty}.${best ? ` Personal best ${best.score.toFixed(1)}, grade ${best.grade}.` : ' Not sung yet.'}`,
  );
  btn.addEventListener('click', () => ui.handlers.selectSong(song.id));

  const swatch = el('span', 'swatch');
  swatch.style.setProperty('--swatch', song.gel.hex);
  swatch.append(el('span', 'swatch-code', song.gel.code));

  const main = el('span', 'song-main');
  main.append(el('span', 'song-title', song.title));
  main.append(el('span', 'song-meta', `${song.artist} · ${formatTime(song.duration)}`));

  const bestBox = el('span', 'song-best');
  if (best) {
    bestBox.append(el('span', 'best-num', best.score.toFixed(1)), el('span', 'best-label', 'best'));
  } else {
    bestBox.append(el('span', 'best-empty', '—'));
  }

  const flag = el('span', 'queued-flag');
  flag.hidden = !selected;

  btn.append(swatch, main, bestBox, flag);
  li.append(btn, heartButton(ui, song));
  return li;
}

export function renderSongbook(ui) {
  const chips = $('songChips');
  chips.replaceChildren();
  for (const category of categories()) {
    const chip = el('button', 'chip', category);
    chip.type = 'button';
    chip.setAttribute('aria-pressed', String(ui.state.filter === category));
    chip.addEventListener('click', () => ui.handlers.setFilter(category));
    chips.append(chip);
  }

  const query = ui.state.query.trim().toLowerCase();
  const book = songbook(ui.store);
  const songs = book.filter((song) => {
    if (!inCategory(ui.store, song, ui.state.filter)) return false;
    if (!query) return true;
    return `${song.title} ${song.artist} ${song.genre} ${song.category} ${song.tagline} ${song.difficulty}`
      .toLowerCase()
      .includes(query);
  });

  const list = $('songList');
  list.replaceChildren();
  const found = ui.state.found.filter((song) => !songs.includes(song));
  for (const song of [...songs, ...found]) list.append(songRow(ui, song));

  $('ytSearch').hidden = !query;
  $('ytSearch').disabled = ui.state.searching;
  $('ytSearch').textContent = ui.state.searching ? 'Searching YouTube…' : `Search YouTube for “${ui.state.query.trim()}”`;
  $('songEmpty').hidden = songs.length + found.length > 0;
  $('songEmpty').textContent = ui.state.filter === LINEUP && !query
    ? 'Your lineup is empty. Tap the heart on any song to keep it here.'
    : 'Nothing in the songbook matches. Search YouTube for it, or pick another filter.';
  $('songCount').textContent = found.length ? `${songs.length + found.length} found` : songs.length === book.length ? `${book.length} tracks` : `${songs.length} of ${book.length}`;
  syncSongbook(ui);
}

export function syncSongbook(ui) {
  const rows = $('songList').querySelectorAll('.song-row');
  rows.forEach((row) => {
    const selected = row.dataset.id === ui.state.queueId;
    row.setAttribute('aria-current', String(selected));
    const flag = row.querySelector('.queued-flag');
    if (flag) flag.hidden = !selected;
  });
}

/* -------------------------------------------------------------------------- */
/* Stage                                                                       */
/* -------------------------------------------------------------------------- */

/** What the current singer has on a song, and whose record there is to beat. */
function bestSummary(store, song) {
  const { singer } = store.settings;
  const own = singerBest(store, song.id, singer);
  const record = bestFor(store, song.id);
  const mine = own ? `Best ${own.score.toFixed(1)} · ${own.grade}` : 'Not sung yet';
  if (!record || record.singer === singer) return mine;
  return `To beat: ${record.singer} ${record.score.toFixed(1)}${own ? ` · ${mine}` : ''}`;
}

export function renderStage(ui) {
  const song = findSong(ui.state.queueId) || SONGS[0];
  const store = ui.store;
  const transpose = song.custom ? 0 : transposeFor(store, song.id);

  document.documentElement.style.setProperty('--gel', song.gel.hex);

  $('stageCode').textContent = song.custom
    ? `YouTube · ${song.gel.code} ${song.gel.name}`
    : `Gel ${pad2(SONGS.indexOf(song) + 1)} · ${song.gel.code} ${song.gel.name}`;
  $('stageBest').textContent = bestSummary(store, song);
  $('stageGenre').textContent = song.custom
    ? `${song.genre} · karaoke video`
    : `${song.genre} · ${song.bpm} bpm · ${keyLabelFor(song, transpose)}`;
  $('stageTitle').textContent = song.title;
  $('stageTitle').classList.toggle('is-long', song.title.length > 24);
  $('stageGhost').textContent = song.custom ? 'YT' : song.gel.code;
  $('stageArtist').textContent = song.artist || 'Open mic';
  $('stageTagline').textContent = song.tagline;
  $('factLength').textContent = formatTime(song.duration);
  $('factLevel').textContent = song.difficulty;
  $('factKey').textContent = song.custom ? '—' : keyLabelFor(song, transpose);
  $('factNotes').textContent = song.custom ? '—' : String(song.notes.length);

  $('keyRead').textContent = song.custom ? '—' : keyLabelFor(song, transpose);
  $('keyRange').textContent = song.custom ? 'Set by the video' : transposeRange(song, transpose);
  $('keyDown').disabled = song.custom || transpose <= -6;
  $('keyUp').disabled = song.custom || transpose >= 6;

  const guide = Math.round(store.settings.guide * 100);
  const guideRange = $('guideRange');
  guideRange.value = String(guide);
  guideRange.style.setProperty('--fill', `${guide}%`);
  $('guideOut').textContent = `${guide}%`;
  $('recToggle').checked = Boolean(store.settings.record);

  fillSingers($('singerSelect'), store, store.settings.singer);

  $('stageHeart').replaceChildren(heartButton(ui, song));
  $('startBtn').disabled = false;
  $('listenBtn').disabled = Boolean(song.custom) ? true : false;
  $('listenBtn').title = song.custom
    ? 'YouTube songs have no guide melody to listen through'
    : 'Play the track with guide vocals and lyrics, without scoring';
}

/* -------------------------------------------------------------------------- */
/* Gel strip                                                                   */
/* -------------------------------------------------------------------------- */

export function buildStrip(ui) {
  const strip = $('gelStrip');
  strip.replaceChildren();
  SONGS.forEach((song) => {
    const tab = el('button', 'gel-tab');
    tab.type = 'button';
    tab.id = `gelTab-${song.id}`;
    tab.dataset.song = song.id;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', 'stage');
    tab.setAttribute('aria-selected', String(song.id === ui.state.queueId));
    tab.tabIndex = song.id === ui.state.queueId ? 0 : -1;
    tab.style.setProperty('--tab-gel', song.gel.hex);
    tab.setAttribute('aria-label', `${song.gel.code} ${song.gel.name}: ${song.title} by ${song.artist}`);
    tab.append(el('span', 'gel-tab-code', song.gel.code), el('span', 'gel-tab-name', song.gel.name));
    tab.addEventListener('click', () => ui.handlers.selectSong(song.id));
    tab.addEventListener('keydown', (event) => {
      const current = SONGS.findIndex((entry) => entry.id === ui.state.queueId);
      let next = current;
      if (event.key === 'ArrowRight') next = (current + 1) % SONGS.length;
      else if (event.key === 'ArrowLeft') next = (current - 1 + SONGS.length) % SONGS.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = SONGS.length - 1;
      else return;
      event.preventDefault();
      const song = SONGS[next];
      ui.handlers.selectSong(song.id);
      const target = document.getElementById(`gelTab-${song.id}`);
      if (target) target.focus();
    });
    strip.append(tab);
  });
  syncStrip(ui);
}

export function syncStrip(ui) {
  const tabs = $('gelStrip').querySelectorAll('.gel-tab');
  let selectedSong = null;
  tabs.forEach((tab) => {
    const selected = tab.dataset.song === ui.state.queueId;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    if (selected) selectedSong = findSong(tab.dataset.song);
  });
  const song = findSong(ui.state.queueId);
  if (selectedSong) {
    $('stripCaption').textContent = `${pad2(SONGS.indexOf(selectedSong) + 1)} / ${pad2(SONGS.length)} · ${selectedSong.gel.code} ${selectedSong.gel.name} · ${selectedSong.title}`;
  } else if (song) {
    $('stripCaption').textContent = `YouTube · ${song.title}`;
  }
}

/* -------------------------------------------------------------------------- */
/* Scorecard column                                                            */
/* -------------------------------------------------------------------------- */

export function renderMiniLane(ui) {
  const song = findSong(ui.state.queueId) || SONGS[0];
  const last = ui.state.lastTake && ui.state.lastTake.record.songId === song.id ? ui.state.lastTake : null;
  drawLane($('miniLane'), {
    song,
    transpose: song.custom ? 0 : transposeFor(ui.store, song.id),
    trace: last ? last.trace : null,
    full: true,
    mini: true,
  });
  if (song.custom) {
    $('miniLaneCap').textContent = 'Your voice lands here';
  } else if (last && Number.isFinite(last.record.score)) {
    $('miniLaneCap').textContent = `Last take · ${last.record.score.toFixed(1)} · ${last.record.grade}`;
  } else {
    $('miniLaneCap').textContent = `Queued melody · ${song.lineCount} lines`;
  }
}

function setSignal(key, value) {
  const bar = $(`sig${key}Bar`);
  const val = $(`sig${key}Val`);
  if (!bar || !val) return;
  if (Number.isFinite(value)) {
    bar.style.width = `${Math.max(0, Math.min(100, value))}%`;
    val.textContent = String(Math.round(value));
  } else {
    bar.style.width = '0%';
    val.textContent = '—';
  }
}

export function resetSignals() {
  setSignal('Pitch', null);
  setSignal('Timing', null);
  setSignal('Control', null);
  setSignal('Presence', null);
}

export function renderScorecard(ui) {
  const take = ui.state.lastTake?.record || latestTake(ui.store);
  const empty = $('lastEmpty');
  const body = $('lastBody');

  if (!take) {
    $('cardState').textContent = 'No take yet';
    empty.hidden = false;
    body.hidden = true;
    resetSignals();
    return;
  }

  empty.hidden = true;
  body.hidden = false;
  const gel = gelOf(take);
  const scored = take.kind === 'scored';
  $('cardState').textContent = scored ? `Take ${pad2(take.number)} · ${take.grade}` : take.kind === 'open' ? 'Open mic · unscored' : 'Listen-through';
  $('lastScore').textContent = scored && Number.isFinite(take.score) ? take.score.toFixed(1) : '—';
  $('lastGrade').textContent = scored ? take.grade : '—';
  $('lastGrade').style.background = gel.hex;
  $('lastLabel').textContent = scored ? take.label : take.kind === 'open' ? 'Open mic' : 'No score';
  $('lastSinger').textContent = take.singer;
  $('lastSong').textContent = `${take.title} · ${take.keyLabel || 'open mic'}`;

  $('lastBest').textContent = scored
    ? bestLine(take, singerBest(ui.store, take.songId, take.singer)).text
    : 'Unscored · kept in your ledger';

  const metrics = take.metrics || {};
  setSignal('Pitch', metrics.pitch);
  setSignal('Timing', metrics.timing);
  setSignal('Control', metrics.control);
  setSignal('Presence', metrics.presence);
}

/* -------------------------------------------------------------------------- */
/* Library                                                                     */
/* -------------------------------------------------------------------------- */

export function renderLibrary(ui) {
  const chips = $('libChips');
  chips.replaceChildren();
  for (const category of categories()) {
    const chip = el('button', 'chip', category);
    chip.type = 'button';
    chip.setAttribute('aria-pressed', String(ui.state.libFilter === category));
    chip.addEventListener('click', () => ui.handlers.setLibFilter(category));
    chips.append(chip);
  }

  const grid = $('libGrid');
  grid.replaceChildren();
  const songs = songbook(ui.store).filter((song) => inCategory(ui.store, song, ui.state.libFilter));
  for (const song of songs) {
    const card = el('article', 'lib-card');
    card.style.setProperty('--card-gel', song.gel.hex);

    const top = el('div', 'lib-card-top');
    top.append(el('span', 'lib-code', `${song.custom ? 'YouTube' : `Gel ${pad2(SONGS.indexOf(song) + 1)}`} · ${song.gel.code} ${song.gel.name}`));
    top.append(el('span', 'lib-best', bestSummary(ui.store, song)));

    card.append(top);
    card.append(el('h2', 'lib-title', song.title));
    card.append(el('p', 'lib-artist', song.artist));
    card.append(el('p', 'lib-tag', song.tagline));

    const facts = el('div', 'lib-facts');
    facts.append(el('span', null, formatTime(song.duration)));
    facts.append(el('span', null, song.custom ? song.genre : `${song.bpm} bpm`));
    facts.append(el('span', null, song.difficulty));
    if (!song.custom) facts.append(el('span', null, `${song.lineCount} lines`));
    card.append(facts);

    const actions = el('div', 'lib-actions');
    const sing = el('button', 'lib-sing', 'Sing this');
    sing.type = 'button';
    sing.addEventListener('click', () => ui.handlers.startSong(song.id, { listen: false }));
    actions.append(sing);
    if (!song.custom) {
      const listen = el('button', 'lib-listen', 'Listen through');
      listen.type = 'button';
      listen.addEventListener('click', () => ui.handlers.startSong(song.id, { listen: true }));
      actions.append(listen);
    }
    actions.append(heartButton(ui, song));
    card.append(actions);
    grid.append(card);
  }
}

/* -------------------------------------------------------------------------- */
/* Open mic                                                                    */
/* -------------------------------------------------------------------------- */

export function renderOpenMic(ui) {
  const list = $('openMicList');
  list.replaceChildren();
  if (!ui.store.openMic.length) {
    const empty = el('li', 'openmic-empty', 'Nothing imported yet. Your own lyrics can still be cued on the stage.');
    list.append(empty);
    return;
  }
  ui.store.openMic.forEach((item) => {
    const li = el('li', 'om-item');
    const gel = GEL_BY_ID[item.gelId] || SONGS[0].gel;
    const chip = el('span', 'om-chip');
    chip.style.setProperty('--om-gel', gel.hex);
    const text = el('div', 'om-text');
    text.append(el('div', 'om-title', item.title));
    text.append(el('div', 'om-meta', item.youtube
      ? `${item.artist || 'Open mic'} · YouTube video`
      : `${item.artist || 'Open mic'} · ${item.lyrics.length} ${item.cues ? 'timed cues' : 'cues'} · ${formatTime(item.duration)} · ${item.audioName ? 'backing track' : 'no backing'}`));
    const actions = el('div', 'om-actions');
    const sing = el('button', 'om-btn', 'Sing');
    sing.type = 'button';
    sing.addEventListener('click', () => ui.handlers.startImport(item.id));
    const remove = el('button', 'om-btn', 'Remove');
    remove.type = 'button';
    confirmTap(remove, 'Tap to confirm', () => ui.handlers.deleteImport(item.id));
    actions.append(sing, remove);
    li.append(chip, text, actions);
    list.append(li);
  });
}

/* -------------------------------------------------------------------------- */
/* Progress                                                                    */
/* -------------------------------------------------------------------------- */

function checkIcon(earned) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.7');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  if (earned) {
    path.setAttribute('d', 'M2.2 6.4 4.7 8.9 9.8 3.3');
  } else {
    path.setAttribute('d', 'M3 3h6v6H3z');
    path.setAttribute('stroke-dasharray', '1.4 1.4');
  }
  svg.append(path);
  return svg;
}

export function renderProgress(ui) {
  const store = ui.store;
  const stats = storeStats(store);
  const takes = store.takes;
  const bill = standings(store);
  const singing = new Set(takes.map((take) => take.singer));

  $('statTakes').textContent = String(stats.count);
  $('statAverage').textContent = stats.average == null ? '—' : stats.average.toFixed(1);
  $('statBest').textContent = stats.best == null ? '—' : stats.best.toFixed(1);
  $('statInTune').textContent = stats.inTune == null ? '—' : `${stats.inTune}%`;
  $('progressLede').textContent = takes.length
    ? `${singing.size > 1 ? `${singing.size} singers have` : `${[...singing][0]} has`} ${takes.length} ${takes.length === 1 ? 'take' : 'takes'} on the books${stats.average == null ? '' : `, averaging ${stats.average.toFixed(1)}`}.`
    : 'No takes yet. The first one is the hardest — pick a gel and sing.';

  const bestList = $('bestList');
  bestList.replaceChildren();
  // then any other song someone has a record on; its take remembers what it was
  const others = Object.keys(store.bests)
    .filter((id) => !SONGS.some((song) => song.id === id))
    .map((id) => takes.find((take) => take.songId === id))
    .filter(Boolean)
    .map((take) => ({ id: take.songId, title: take.title, artist: take.artist, gel: gelOf(take) }));
  for (const song of [...SONGS, ...others]) {
    const best = bestFor(store, song.id);
    const row = el('li', 'best-row');
    const chip = el('span', 'best-chip');
    chip.style.setProperty('--best-gel', song.gel.hex);
    const text = el('div');
    text.append(el('div', 'best-title', song.title));
    text.append(el('div', 'best-sub', best && singing.size > 1 ? `Held by ${best.singer}` : song.genre ? `${song.genre} · ${song.lineCount} lines` : song.artist));
    const score = el('span', best ? 'best-score' : 'best-score is-empty', best ? best.score.toFixed(1) : 'not sung');
    const grade = el('span', best ? 'best-grade' : 'best-grade is-empty', best ? best.grade : '—');
    row.append(chip, text, score, grade);
    bestList.append(row);
  }

  // one singer has nobody to be ranked against
  $('billWrap').hidden = bill.length < 2;
  $('billList').replaceChildren(...bill.map((entry, index) => {
    const row = el('li', 'best-row');
    const text = el('div');
    text.append(el('div', 'best-title', entry.singer));
    text.append(el('div', 'best-sub', `${entry.records} ${entry.records === 1 ? 'record' : 'records'} · ${entry.takes} full ${entry.takes === 1 ? 'take' : 'takes'} · avg ${entry.average.toFixed(1)}`));
    row.append(el('span', 'bill-rank', String(index + 1)), text, el('span', 'best-score', entry.best.toFixed(1)));
    return row;
  }));

  const achList = $('achList');
  achList.replaceChildren();
  for (const ach of achievements(store)) {
    const item = el('li', 'ach');
    item.dataset.earned = String(ach.earned);
    item.title = ach.note;
    const mark = el('span', 'ach-mark');
    mark.append(checkIcon(ach.earned));
    item.append(mark, document.createTextNode(ach.name));
    achList.append(item);
  }

  const body = $('ledgerBody');
  body.replaceChildren();
  const rows = [...takes].reverse();
  $('ledgerEmpty').hidden = rows.length > 0;
  for (const take of rows.slice(0, 60)) {
    const tr = el('tr');
    tr.append(el('td', 'mono', `#${pad2(take.number)}`));
    const song = el('td');
    song.append(el('div', 'ledger-song', take.title));
    song.append(el('div', 'ledger-sub', `${take.singer} · ${formatDate(take.at)}${take.partial ? ' · ended early' : ''}`));
    tr.append(song);
    tr.append(el('td', null, take.keyLabel || '—'));
    tr.append(el('td', 'ledger-score', take.kind === 'scored' && Number.isFinite(take.score) ? take.score.toFixed(1) : '—'));
    tr.append(el('td', 'ledger-grade', take.kind === 'open' ? 'MIC' : take.grade || '—'));
    tr.append(el('td', null, Number.isFinite(take.inTunePct) ? `${take.inTunePct}%` : take.monitor ? `${take.monitor.presence}% pres.` : '—'));
    const actionCell = el('td');
    const open = el('button', 'btn-line btn-line-dark btn-small', 'Open');
    open.type = 'button';
    open.addEventListener('click', () => ui.handlers.openTake(take));
    const again = el('button', 'btn-line btn-line-dark btn-small', 'Again');
    again.type = 'button';
    again.setAttribute('aria-label', `Sing ${take.title} again`);
    again.addEventListener('click', () => ui.handlers.repeatTake(take));
    const actions = el('div', 'ledger-actions');
    actions.append(open, again);
    actionCell.append(actions);
    tr.append(actionCell);
    body.append(tr);
  }
}
