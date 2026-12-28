/**
 * Belter — the desk itself.
 * Wires the songbook, stage, gel strip, live take, scorecard and record
 * together. State is local and the singer's voice never leaves the browser.
 */
import {
  SONGS,
  GELS,
  findSong,
  formatTime,
  keyLabelFor,
  getLineAtTime,
  sectionAtTime,
} from './songs.js';
import { Scorer, FreeScorer, FREE_TUNE_CENTS } from './pitch.js';
import { Rig, Mic, TakeRecorder, scheduleTake } from './audio.js';
import {
  loadStore,
  saveStore,
  emptyStore,
  addSinger,
  renameSinger,
  addTake,
  removeTake,
  creditTake,
  toggleLineup,
  singerBest,
  latestTake,
  nextTakeNumber,
  exportBackup,
  readBackup,
  mergeBackup,
} from './store.js';
import {
  isTimedLyrics,
  parseLrc,
  buildCustomSong,
  saveTrack,
  loadTrack,
  deleteTrack,
  clearTracks,
} from './custom.js';
import { youtubeId, recallSong, searchSongs, openVideo, isPlaying } from './youtube.js';
import { showResult, hideResult, redrawResultLane } from './result.js';
import { drawLane, makeDemoPlan, demoPitchAt, renderDemoTake, noteIndexAt, noteName } from './lane.js';
import {
  renderSongbook,
  syncSongbook,
  renderStage,
  buildStrip,
  syncStrip,
  renderMiniLane,
  renderScorecard,
  renderLibrary,
  renderOpenMic,
  renderProgress,
  transposeFor,
  confirmTap,
  fillSingers,
  bindSingerPicker,
  heartButton,
} from './desk.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(window.location.search);
const demoParam = params.get('demo');

const state = {
  view: 'sing',
  queueId: findSong(params.get('song') || '') ? params.get('song') : SONGS[0].id,
  filter: 'All',
  query: '',
  /** Songs the last YouTube search turned up for this query. */
  found: [],
  searching: false,
  libFilter: 'All',
  lastTake: null,
  /** The take printed on the open scorecard: { record, trace }. */
  shown: null,
  micState: 'off',
  micCheck: false,
  take: null,
  /** True while a take is still opening the mic or decoding its track. */
  starting: false,
  voiceUrl: null,
  voiceExt: 'webm',
  voiceAudio: null,
  lastFocus: null,
};

let store = loadStore();
const rig = new Rig();
const mic = new Mic(rig);
const recorder = new TakeRecorder();
mic.setGain(store.settings.gain);

const ui = { store, state, handlers: {} };

/* -------------------------------------------------------------------------- */
/* Small helpers                                                               */
/* -------------------------------------------------------------------------- */

let toastTimer = 0;

function toast(message, tone = '') {
  const node = $('toast');
  node.textContent = message;
  node.dataset.tone = tone;
  node.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { node.hidden = true; }, 4200);
}

function setRangeFill(input) {
  if (!input) return;
  const min = Number(input.min) || 0;
  const max = Number(input.max) || 100;
  const value = Number(input.value) || 0;
  const pct = ((value - min) / (max - min)) * 100;
  input.style.setProperty('--fill', `${Math.max(0, Math.min(100, pct))}%`);
}

/** While a full-screen sheet is up, the desk behind it neither scrolls nor takes focus. */
function lockRoom(locked) {
  document.body.classList.toggle('no-scroll', locked);
  $('app').inert = locked;
}

function restoreFocus() {
  if (state.lastFocus && document.contains(state.lastFocus)) state.lastFocus.focus({ preventScroll: true });
}

function ensureAudioUnlocked() {
  return rig.start().catch(() => null);
}

/** Redraw everything that reads the record: takes, records, singers, imports. */
function renderRoom() {
  renderSongbook(ui);
  renderStage(ui);
  renderMiniLane(ui);
  renderScorecard(ui);
  renderLibrary(ui);
  renderOpenMic(ui);
  renderProgress(ui);
}

function saveOrWarn() {
  const saved = saveStore(store);
  if (!saved) toast('Could not save to this browser — storage may be full.', 'warn');
  return saved;
}

let screenLock = null;

/** Keep phones and laptops awake through a song nobody is touching them for. */
async function holdScreen(hold) {
  try {
    if (!hold) await screenLock?.release();
    else if (!screenLock || screenLock.released) screenLock = await navigator.wakeLock?.request('screen');
  } catch { /* the song goes on either way */ }
}

/* -------------------------------------------------------------------------- */
/* Views                                                                       */
/* -------------------------------------------------------------------------- */

function setView(name, options = {}) {
  const valid = ['sing', 'songs', 'progress'];
  const view = valid.includes(name) ? name : 'sing';
  state.view = view;
  document.querySelectorAll('.view').forEach((node) => {
    node.hidden = node.dataset.view !== view;
  });
  document.querySelectorAll('.tab').forEach((tab) => {
    if (tab.dataset.nav === view) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
  $('app').dataset.view = view;
  if (options.hash !== false) {
    const hash = `#${view}`;
    if (window.location.hash !== hash) {
      try { window.history.replaceState(null, '', hash); } catch { /* file:// */ }
    }
  }
  if (view === 'sing') {
    renderMiniLane(ui);
    renderStage(ui);
  } else if (view === 'songs') {
    renderLibrary(ui);
  } else if (view === 'progress') {
    renderProgress(ui);
  }
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function routeFromHash() {
  const hash = window.location.hash.replace('#', '');
  setView(['songs', 'progress'].includes(hash) ? hash : 'sing', { hash: false });
}

/* -------------------------------------------------------------------------- */
/* Song selection                                                              */
/* -------------------------------------------------------------------------- */

function selectSong(id) {
  if (state.take) return;
  const song = findSong(id);
  if (!song) return;
  state.queueId = song.id;
  renderStage(ui);
  syncSongbook(ui);
  syncStrip(ui);
  renderMiniLane(ui);
}

async function searchYoutube() {
  const query = state.query.trim();
  if (!query || state.searching) return;
  state.searching = true;
  renderSongbook(ui);
  try {
    const found = await searchSongs(query);
    if (state.query.trim() === query) state.found = found;
    if (!found.length) toast('YouTube has no karaoke for that which can play here. Try other words.');
  } catch {
    toast('YouTube search did not answer. Check the connection and try again.', 'warn');
  }
  state.searching = false;
  renderSongbook(ui);
  // the found songs sit under any of our own that match
  const first = state.found.find((song) => document.querySelector(`.song-row[data-id="${song.id}"]`));
  if (first) document.querySelector(`.song-row[data-id="${first.id}"]`).scrollIntoView({ block: 'nearest' });
}

/** Rows stay where they are until the next redraw, so a slip is one tap to undo. */
function toggleHeart(song) {
  const kept = toggleLineup(store, song);
  for (const button of document.querySelectorAll('[data-heart]')) {
    if (button.dataset.heart === song.id) button.setAttribute('aria-pressed', String(kept));
  }
  if (saveOrWarn()) toast(kept ? 'Kept in your lineup.' : 'Taken out of your lineup.');
}

function startSong(id, options = {}) {
  selectSong(id);
  setView('sing');
  startTake({ listen: Boolean(options.listen) });
}

function shiftKey(delta) {
  const song = findSong(state.queueId);
  if (!song || song.custom || state.take) return;
  const current = transposeFor(store, song.id);
  const next = Math.max(-6, Math.min(6, current + delta));
  if (next === current) return;
  store.keyShift[song.id] = next;
  saveStore(store);
  renderStage(ui);
  renderMiniLane(ui);
}

/** Hand the mic to someone else; null just puts the picker back as it was. */
function pickSinger(name) {
  const singer = name ? addSinger(store, name) : '';
  if (singer) {
    store.settings.singer = singer;
    saveOrWarn();
  }
  renderRoom();
}

/* -------------------------------------------------------------------------- */
/* Microphone                                                                  */
/* -------------------------------------------------------------------------- */

function updateMicChip(next, label) {
  state.micState = next;
  const chip = $('micChip');
  chip.dataset.state = next;
  chip.setAttribute('aria-pressed', String(next === 'live'));
  const labels = {
    off: 'Mic off',
    asking: 'Asking…',
    ready: 'Mic ready',
    live: 'Mic live',
    denied: 'Mic blocked',
  };
  $('micChipLabel').textContent = label || labels[next] || 'Mic off';
}

async function ensureMic() {
  if (mic.isOpen) {
    updateMicChip(state.micCheck ? 'live' : 'ready');
    return;
  }
  updateMicChip('asking');
  await mic.open(store.settings.deviceId);
  mic.setGain(store.settings.gain);
  updateMicChip(state.micCheck ? 'live' : 'ready');
  refreshDevices();
}

function handleMicError(error) {
  const name = error && error.name ? error.name : '';
  updateMicChip('denied');
  $('micState').textContent = 'Blocked';
  $('micState').dataset.state = 'denied';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    toast('Microphone blocked. Allow mic access in the address bar, or use Listen through.', 'warn');
  } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    toast('No microphone found. Plug one in, or use Listen through.', 'warn');
  } else {
    toast('Could not open the microphone. Check your input device, or use Listen through.', 'warn');
  }
}

async function refreshDevices() {
  const devices = await Mic.devices();
  const select = $('setDevice');
  if (!select) return;
  const current = store.settings.deviceId;
  select.replaceChildren(new Option('Default microphone', ''));
  devices.forEach((device, index) => {
    select.append(new Option(device.label || `Microphone ${index + 1}`, device.deviceId));
  });
  select.value = devices.some((device) => device.deviceId === current) ? current : '';
}

let meterRaf = 0;

function startMeterLoop() {
  cancelAnimationFrame(meterRaf);
  const loop = () => {
    if (!state.micCheck) return;
    meterRaf = requestAnimationFrame(loop);
    const reading = mic.read();
    const pct = Math.round((reading.level || 0) * 100);
    $('micLevel').style.width = `${Math.max(2, Math.min(100, pct))}%`;
    if (reading.level < 0.06) {
      $('micState').textContent = 'Too quiet';
      $('micState').dataset.state = 'live';
      $('micNote').textContent = 'Too quiet. Move closer, or raise the input gain in room settings.';
    } else if (reading.level > 0.94) {
      $('micState').textContent = 'Hot';
      $('micState').dataset.state = 'live';
      $('micNote').textContent = 'Hot signal. Step back from the mic a little.';
    } else if (reading.voiced) {
      const cents = Math.round((reading.midi - Math.round(reading.midi)) * 100);
      const sign = cents > 0 ? '+' : '';
      $('micState').textContent = 'Good level';
      $('micState').dataset.state = 'live';
      $('micNote').innerHTML = `<b>${noteName(reading.midi)}</b> · ${sign}${cents} cents · ${Math.abs(cents) <= 45 ? 'in tune' : 'off pitch'}`;
    } else {
      $('micState').textContent = 'Listening';
      $('micState').dataset.state = 'live';
      $('micNote').textContent = 'Signal is good. Hold a steady “ah”.';
    }
  };
  meterRaf = requestAnimationFrame(loop);
}

async function toggleMicCheck() {
  if (state.take) return;
  if (state.micCheck) {
    stopMicCheck();
    return;
  }
  try {
    await ensureAudioUnlocked();
    await ensureMic();
  } catch (error) {
    handleMicError(error);
    return;
  }
  state.micCheck = true;
  updateMicChip('live');
  $('micBtn').textContent = 'Stop check';
  $('micBtn').setAttribute('aria-pressed', 'true');
  $('micState').textContent = 'Listening';
  $('micState').dataset.state = 'live';
  startMeterLoop();
}

function stopMicCheck(keepMic = false) {
  state.micCheck = false;
  cancelAnimationFrame(meterRaf);
  $('micBtn').textContent = 'Check mic';
  $('micBtn').setAttribute('aria-pressed', 'false');
  $('micLevel').style.width = '0%';
  $('micState').textContent = 'Off';
  $('micState').dataset.state = '';
  $('micNote').textContent = 'Press Check mic and sing “ah”.';
  if (!keepMic) {
    mic.close();
    updateMicChip('off');
  }
}

function closeMic() {
  cancelAnimationFrame(meterRaf);
  state.micCheck = false;
  mic.close();
  $('micBtn').textContent = 'Check mic';
  $('micBtn').setAttribute('aria-pressed', 'false');
  $('micLevel').style.width = '0%';
  $('micState').textContent = 'Off';
  $('micState').dataset.state = '';
  $('micNote').textContent = 'Press Check mic and sing “ah”.';
  updateMicChip('off');
}

mic.onLost = () => {
  closeMic();
  const session = state.take;
  const inTake = session && session.mode !== 'listen' && !session.useDemo;
  if (inTake && session.phase !== 'paused') togglePause();
  toast(inTake ? 'Microphone disconnected. Plug one in, then press Resume.' : 'Microphone disconnected.', 'warn');
};

/* -------------------------------------------------------------------------- */
/* Live take                                                                   */
/* -------------------------------------------------------------------------- */

function setPerformChrome(song, mode, useDemo) {
  document.documentElement.style.setProperty('--gel', song.gel.hex);
  $('perform').dataset.gel = song.gel.id;
  $('performCode').textContent = `${song.gel.code} · ${(song.title || 'Open mic').toUpperCase()}`;
  $('endBtn').textContent = 'End take';
  $('performMode').textContent = mode === 'listen'
    ? 'Listen-through · no score'
    : mode === 'open'
      ? `Graded on your voice · ${store.settings.singer}`
      : useDemo
        ? 'Scored take · synthetic demo singer'
        : `Scored take · ${store.settings.singer}`;
  $('performDur').textContent = formatTime(song.duration);
  $('performTime').textContent = '0:00';
  $('performSection').textContent = 'Intro';
  $('performMetrics').hidden = mode === 'listen';
  $('performVideo').hidden = !song.youtube;
  $('lyrics').hidden = Boolean(song.youtube);
  $('liveLabel').textContent = mode === 'listen' ? 'Listening' : 'Live score';

  const legend = $('performLegend');
  if (legend) {
    const legendItem = (cls, label) => {
      const span = document.createElement('span');
      const dot = document.createElement('i');
      dot.className = `lg ${cls}`;
      span.append(dot, document.createTextNode(label));
      return span;
    };
    const items = mode === 'sing'
      ? [['lg-gel', 'Expected note'], ['lg-voice', 'Your voice'], ['lg-window', '45 cents in tune']]
      : mode === 'open'
        ? [['lg-voice', 'Your voice'], ['lg-gel', 'In tune']]
        : [['lg-gel', 'Guide melody']];
    legend.replaceChildren(...items.map(([cls, label]) => legendItem(cls, label)));
  }
  $('stageLane').setAttribute(
    'aria-label',
    mode === 'sing'
      ? 'Live pitch lane: expected melody in gel, your voice in white'
      : mode === 'open'
        ? 'Live pitch lane of your voice, with in-tune notes in gel'
        : 'Listen-through pitch lane showing the guide melody',
  );
  $('liveScore').textContent = mode === 'listen' ? '—' : '0.0';
  $('liveSub').textContent = mode === 'sing' ? 'Start on the first line' : mode === 'open' ? 'Sing along' : 'Follow the guide';
  $('livePitch').textContent = '0';
  $('liveTiming').textContent = '0';
  $('liveControl').textContent = '0';
  $('liveStreak').textContent = '0.0s';
  showPausePanel(false);
  $('pauseBtn').disabled = false;
  $('skipIntroBtn').disabled = !song.lines.length;
  $('endBtn').disabled = false;

  const labels = $('performProgress').closest('.perform-progress').querySelector('.prog-labels');
  labels.replaceChildren();
  const marks = $('performMarks');
  marks.replaceChildren();
  const sections = song.sections || [];
  const totalDur = Math.max(1, song.duration);
  for (const section of sections) {
    const pct = Math.max(0, Math.min(100, (section.start / totalDur) * 100));
    if (pct > 0) {
      const mark = document.createElement('span');
      mark.style.left = `${pct}%`;
      marks.append(mark);
    }
    const span = document.createElement('span');
    span.textContent = section.name;
    if (section.type === 'outro') {
      span.style.left = '100%';
      span.className = 'is-end';
    } else {
      span.style.left = `${pct}%`;
    }
    labels.append(span);
  }
  $('performProgress').style.width = '0%';
}

function prepareLyrics() {
  $('lyricPrev').textContent = '';
  $('lyricNow').textContent = '';
  $('lyricNow').classList.remove('is-instrumental');
  $('lyricNext').textContent = '';
}

async function startTake(options = {}) {
  if (state.take || state.starting) return;
  state.starting = true;
  try {
    await beginTake(options);
  } finally {
    state.starting = false;
  }
}

/** A listen-through is there to teach the melody, so its guide is never faint. */
function guideLevel(mode) {
  return mode === 'listen' ? Math.max(0.45, store.settings.guide) : store.settings.guide;
}

/** Start the band at a point in the song. Null when audio is unavailable. */
function startBand({ song, mode, transpose }, from, countInBeats) {
  try {
    return scheduleTake(rig, song, {
      from,
      transpose,
      backing: store.settings.backing,
      guide: guideLevel(mode),
      guideOn: mode !== 'open',
      countInBeats,
    });
  } catch {
    return null;
  }
}

async function loadImportSong(item) {
  if (!item.audioName) return buildCustomSong(item);
  const blob = await loadTrack(item.id);
  if (!blob) throw new Error('The backing track is missing.');
  return buildCustomSong(item, await rig.ctx.decodeAudioData(await blob.arrayBuffer()));
}

/** The video stands in for the band: it takes the same music level and stop. */
async function startVideo(song) {
  const video = await openVideo($('performVideo'), song.youtube, {
    onEnd: () => {
      const session = state.take;
      // dragging the video to its end is not singing the whole song
      if (session?.video) finishTake({ natural: session.scorer.totalTime > session.song.duration * 0.8 });
    },
    onError: async () => {
      if (!state.take?.video) return;
      await finishTake();
      toast('YouTube stopped that video. Try another version of the song.', 'warn');
    },
  });
  const setBacking = (level) => video.setVolume(level * 100);
  setBacking(store.settings.backing);
  video.playVideo();
  return { video, audio: { setBacking, setGuide() {}, stop: () => video.destroy() } };
}

async function beginTake(options) {
  let song = findSong(state.queueId);
  const listen = Boolean(options.listen);
  const useDemo = options.demo ?? demoParam === '1';
  const mode = listen ? 'listen' : options.importItem || song.youtube ? 'open' : 'sing';

  // on a restart the focus is still inside the stage that is about to go again
  if (!$('perform').contains(document.activeElement)) state.lastFocus = document.activeElement;

  try {
    await rig.start();
  } catch {
    toast('This browser could not start audio. Try Chrome or Edge on localhost.', 'warn');
    return;
  }

  if (options.importItem) {
    try {
      song = await loadImportSong(options.importItem);
    } catch {
      toast('That backing track could not be opened. Remove it and import it again.', 'warn');
      return;
    }
  }

  if (mode !== 'listen' && !useDemo) {
    try {
      await ensureMic();
      mic.flush();
    } catch (error) {
      handleMicError(error);
      return;
    }
  }
  // a listen-through or demo never needs the mic, so a running check is closed
  if (state.micCheck) stopMicCheck(mode !== 'listen' && !useDemo);

  window.clearTimeout(toastTimer);
  $('toast').hidden = true;

  const transpose = song.custom ? 0 : transposeFor(store, song.id);
  setPerformChrome(song, mode, useDemo);
  prepareLyrics();
  $('perform').hidden = false;
  lockRoom(true);

  let video = null;
  let audio;
  if (song.youtube) {
    try {
      ({ video, audio } = await startVideo(song));
    } catch {
      $('performVideo').replaceChildren();
      closeMic();
      closePerform();
      restoreFocus();
      toast('That video could not be opened. YouTube songs need an internet connection.', 'warn');
      return;
    }
  } else {
    audio = startBand({ song, mode, transpose }, 0, 4);
  }
  const session = {
    options,
    song,
    mode,
    transpose,
    useDemo,
    audio,
    video,
    heard: null,
    wallStart: video ? performance.now() / 1000 : takeWallStart(audio, 0.2),
    from: 0,
    t: -1,
    phase: 'countin',
    scorer: mode === 'sing' ? new Scorer(song.notes, { transpose, lineCount: song.lineCount }) : mode === 'open' ? new FreeScorer() : null,
    trace: [],
    plan: mode === 'sing' && useDemo ? makeDemoPlan(song.notes, SONGS.indexOf(song) + 3) : null,
    lastT: 0,
    lastScoreAt: 0,
    lastFrame: 0,
    lineIndex: -2,
    wordIndex: -2,
    countShown: null,
    recorderOn: false,
  };

  if (mode !== 'listen' && !useDemo && mic.isOpen && store.settings.record) {
    session.recorderOn = recorder.start(rig.startTape((rig.ctx.outputLatency || 0) + store.settings.micDelay));
  }

  state.take = session;
  holdScreen(true);
  updateMicChip(mode === 'listen' ? 'off' : useDemo ? 'off' : 'live');
  $('countin').hidden = Boolean(video);
  $('countinText').textContent = '4';
  $('perform').focus({ preventScroll: true });
  session.raf = requestAnimationFrame(tickTake);
}

/**
 * The take clock runs on the wall clock, led by whatever head start the audio
 * scheduler asked for, and is pulled back onto the audio clock when the two
 * part ways. AudioContext time alone would stall on machines with no working
 * output device — and the singer should still get a running stage, lyrics and
 * score if that happens.
 */
function takeWallStart(audio, fallbackLead) {
  const lead = audio ? Math.max(0, audio.startAt - rig.now()) : fallbackLead;
  return performance.now() / 1000 + lead;
}

function takeTime(session) {
  return performance.now() / 1000 - session.wallStart + session.from;
}

/** Follow what the room actually hears, including speaker (Bluetooth) latency. */
function syncClock(session) {
  if (!session.audio || rig.ctx.state !== 'running') return;
  const heard = session.video
    ? session.video.getCurrentTime()
    : rig.now() - session.audio.startAt + session.audio.from - (rig.ctx.outputLatency || 0);
  if (heard === session.heard) return; // the audio clock is not moving
  session.heard = heard;
  const drift = takeTime(session) - heard;
  // jump over real gaps, ease out small ones so clock jitter never shows
  session.wallStart += Math.abs(drift) > 0.06 ? drift : drift * 0.05;
}

function inTuneFor(session, t, pitch) {
  if (!pitch || !Number.isFinite(pitch.midi)) return false;
  if (session.mode === 'open') return Math.abs(pitch.midi - Math.round(pitch.midi)) * 100 <= FREE_TUNE_CENTS;
  const index = noteIndexAt(session.song.notes, t);
  if (index < 0) return false;
  return Math.abs(pitch.midi - (session.song.notes[index].midi + session.transpose)) <= 0.45;
}

function tickTake() {
  const session = state.take;
  if (!session || session.phase === 'ending') return;
  session.raf = requestAnimationFrame(tickTake);
  if (session.phase === 'paused') return;

  if (session.video) {
    if (!isPlaying(session.video)) { // loading, an ad, or paused in the player: hold the clock
      session.wallStart = performance.now() / 1000 - (Math.max(0, session.t) - session.from);
      return;
    }
    session.song.duration = session.video.getDuration() || session.song.duration;
    $('performDur').textContent = formatTime(session.song.duration);
  }
  syncClock(session);
  const t = takeTime(session);
  session.t = t;
  $('skipIntroBtn').disabled = !canSkipIntro(session);

  if (t < 0) {
    const beat = session.song.bpm ? 60 / session.song.bpm : 0.5;
    const count = Math.max(1, Math.min(4, Math.ceil(-t / beat)));
    if (session.countShown !== count) {
      session.countShown = count;
      $('countinText').textContent = String(count);
    }
    $('countin').hidden = false;
    $('performTime').textContent = '0:00';
    drawPerformLane(session, 0);
    return;
  }

  $('countin').hidden = true;
  if (session.phase === 'countin') {
    session.phase = 'run';
    session.lastT = t;
  }
  if (!session.video && t >= session.song.duration) { // a video says itself when it is over
    finishTake({ natural: true });
    return;
  }

  let pitch = null;
  if (session.mode === 'sing') {
    pitch = session.useDemo ? demoPitchAt(session.song.notes, session.plan, t, session.transpose) : mic.read();
  } else if (session.mode === 'open') {
    pitch = mic.read();
  }

  // a reading describes the voice a moment ago; score it against that moment
  const sungAt = session.useDemo ? t : t - store.settings.micDelay;
  const dt = Math.min(0.2, Math.max(0.004, t - session.lastT));
  if (session.scorer) session.scorer.addFrame(sungAt, pitch, dt);
  session.lastT = t;

  session.lastFrame += 1;
  if (session.lastFrame % 2 === 0) {
    if (pitch && Number.isFinite(pitch.midi)) {
      let cents = pitch.cents;
      if (!Number.isFinite(cents)) {
        const index = noteIndexAt(session.song.notes, sungAt);
        cents = index >= 0 ? (pitch.midi - (session.song.notes[index].midi + session.transpose)) * 100 : 0;
      }
      session.trace.push({ t: sungAt, midi: pitch.midi, cents, inTune: inTuneFor(session, sungAt, pitch) });
    } else {
      session.trace.push({ t: sungAt, midi: null });
    }
  }

  updateLyrics(session, t);
  $('performTime').textContent = formatTime(t);
  const section = sectionAtTime(session.song, t);
  $('performSection').textContent = section ? section.name : 'Outro';
  $('performProgress').style.width = `${Math.min(100, (t / Math.max(1, session.song.duration)) * 100)}%`;
  drawPerformLane(session, t);

  if (performance.now() - session.lastScoreAt > 110) {
    session.lastScoreAt = performance.now();
    updateLiveScore(session);
  }
}

function updateLiveScore(session) {
  if (!session.scorer) return;
  const live = session.scorer.getLive();
  $('liveScore').textContent = live.score.toFixed(1);
  $('livePitch').textContent = String(Math.round(live.metrics.pitch));
  $('liveTiming').textContent = Number.isFinite(live.metrics.timing) ? String(Math.round(live.metrics.timing)) : '—';
  $('liveControl').textContent = String(Math.round(live.metrics.control));
  $('liveStreak').textContent = `${live.streak.toFixed(1)}s`;
  if (live.started) $('liveSub').textContent = `${live.perfect} notes clean`;
}

function drawPerformLane(session, t) {
  drawLane($('stageLane'), {
    song: session.song,
    transpose: session.transpose,
    trace: session.trace,
    t: Math.max(0, t),
    full: false,
  });
}

function renderLyricLine(session, index, t) {
  const song = session.song;
  const nowEl = $('lyricNow');
  const prevEl = $('lyricPrev');
  const nextEl = $('lyricNext');
  nowEl.replaceChildren();
  session.wordIndex = -2;

  if (index < 0) {
    nowEl.classList.add('is-instrumental');
    const first = song.lines[0];
    const last = song.lines[song.lines.length - 1];
    if (first && t < first.start) {
      const section = sectionAtTime(song, t);
      nowEl.textContent = section ? section.name : 'Intro';
      prevEl.textContent = '';
      nextEl.textContent = first.text;
    } else {
      nowEl.textContent = 'Outro';
      prevEl.textContent = last ? last.text : '';
      nextEl.textContent = '';
    }
    return;
  }

  nowEl.classList.remove('is-instrumental');
  const line = song.lines[index];
  prevEl.textContent = index > 0 ? song.lines[index - 1].text : '';
  nextEl.textContent = index + 1 < song.lines.length ? song.lines[index + 1].text : '';
  if (!line.words || !line.words.length) {
    nowEl.textContent = line.text;
    return;
  }
  for (const word of line.words) {
    const span = document.createElement('span');
    span.className = 'word';
    span.textContent = word.text;
    nowEl.append(span);
  }
}

function updateLyrics(session, t) {
  const index = getLineAtTime(session.song, t);
  if (index !== session.lineIndex) {
    session.lineIndex = index;
    renderLyricLine(session, index, t);
  }
  if (index < 0) return;
  const line = session.song.lines[index];
  if (!line.words || !line.words.length) return;
  let active = -1;
  for (let i = 0; i < line.words.length; i += 1) {
    if (line.words[i].start <= t) active = i;
    else break;
  }
  if (active === session.wordIndex) return;
  session.wordIndex = active;
  const spans = $('lyricNow').children;
  for (let i = 0; i < spans.length; i += 1) {
    const word = line.words[i];
    spans[i].classList.toggle('is-sung', word.end <= t);
    spans[i].classList.toggle('is-now', word.start <= t && t < word.end);
  }
}

/** The pause panel covers the stage and carries every control a pause needs. */
function showPausePanel(paused) {
  const session = state.take;
  const wasPaused = !$('pausePanel').hidden;
  $('pausePanel').hidden = !paused;
  for (const node of document.querySelectorAll('.perform-top, .perform-mid, .perform-foot')) node.inert = paused;
  if (paused) {
    // only a scored take has a guide worth turning down
    $('pauseGuideField').hidden = session?.mode !== 'sing';
    $('resumeBtn').focus({ preventScroll: true });
  } else if (wasPaused) {
    $('perform').focus({ preventScroll: true });
  }
}

async function togglePause() {
  const session = state.take;
  if (!session || session.demoStage || session.phase === 'ending') return;

  if (session.phase !== 'paused') {
    session.pauseT = takeTime(session);
    session.phase = 'paused';
    showPausePanel(true);
    recorder.pause();
    session.video?.pauseVideo();
    session.suspending = rig.suspend();
    return;
  }

  await session.suspending;
  if (session.mode !== 'listen' && !session.useDemo && !mic.isOpen) {
    try {
      await ensureMic();
      updateMicChip('live');
    } catch (error) {
      handleMicError(error);
      return;
    }
  }
  await rig.resume();
  mic.flush();
  if (state.take !== session || session.phase !== 'paused') return;
  session.wallStart = performance.now() / 1000 - (session.pauseT - session.from);
  session.phase = session.pauseT < 0 ? 'countin' : 'run';
  recorder.resume();
  session.video?.playVideo();
  showPausePanel(false);
  holdScreen(true); // the browser lets go of the screen when a tab is hidden
}

/** Throw this attempt away, unsaved, and count the same song in again. */
async function restartTake() {
  const session = state.take;
  if (!session || session.demoStage || session.phase === 'ending') return;
  session.phase = 'ending';
  cancelAnimationFrame(session.raf);
  if (session.audio) session.audio.stop();
  await session.suspending;
  if (session.recorderOn) await recorder.stop();
  rig.stopTape();
  showPausePanel(false);
  state.take = null;
  await startTake(session.options);
  if (state.take) return;
  // the mic or the track went away in between, and the toast has said so
  closePerform();
  restoreFocus();
}

function seekTake(time) {
  const session = state.take;
  if (!session) return;
  if (session.audio) session.audio.stop();
  session.audio = startBand(session, time, 0);
  session.heard = null;
  session.from = time;
  session.wallStart = takeWallStart(session.audio, 0.12);
  session.lastT = time;
  session.t = time;
  session.phase = 'run';
}

function canSkipIntro(session) {
  const first = session.song.lines[0];
  return Boolean(first) && session.t < first.start - 0.6;
}

function skipIntro() {
  const session = state.take;
  if (!session || session.phase === 'paused' || !canSkipIntro(session)) return;
  seekTake(session.song.lines[0].start - 0.4);
}

function closePerform() {
  showPausePanel(false);
  $('perform').hidden = true;
  $('countin').hidden = true;
  lockRoom(false);
  holdScreen(false);
}

async function finishTake({ natural = false } = {}) {
  const session = state.take;
  if (!session || session.phase === 'ending') return;
  session.phase = 'ending';
  cancelAnimationFrame(session.raf);
  $('countin').hidden = true;
  if (session.audio) session.audio.stop();
  const blob = session.recorderOn ? await recorder.stop() : null;
  rig.stopTape();
  const song = session.song;
  const mode = session.mode;

  let result = { listened: true };
  if (mode !== 'listen') result = session.scorer.finalize({ partial: !natural });
  if (mode !== 'listen') closeMic();

  const trace = session.trace;
  state.take = null;
  closePerform();

  // silence is not a performance: never print or save a grade for it
  if (mode !== 'listen' && result.sungSeconds < (mode === 'open' ? 1.5 : 0.1)) {
    renderStage(ui);
    restoreFocus();
    toast('Take not saved: no singing was heard.');
    return;
  }

  const record = recordTake({
    song,
    result,
    mode,
    transpose: session.transpose,
    demo: session.useDemo,
  });

  if (mode === 'listen') {
    presentResult(record);
    return;
  }

  revokeVoice();
  if (blob) {
    state.voiceUrl = URL.createObjectURL(blob);
    state.voiceExt = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
  }
  state.lastTake = { record, trace };
  if (!session.useDemo) {
    addTake(store, record);
    saveOrWarn();
  }
  renderRoom();
  presentResult(record, trace);
}

function recordTake({ song, result, mode, transpose, demo }) {
  const scored = mode !== 'listen';
  const lines = scored && Array.isArray(result.lines) ? result.lines : null;
  return {
    id: `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    number: nextTakeNumber(store),
    singer: store.settings.singer,
    songId: song.id,
    title: song.title,
    artist: song.artist,
    gelId: song.gelId || (song.gel && song.gel.id) || 'rose',
    at: Date.now(),
    transpose,
    keyLabel: song.youtube ? 'YouTube' : song.custom ? 'open mic' : keyLabelFor(song, transpose),
    kind: scored ? 'scored' : 'listen',
    demo: Boolean(demo),
    partial: Boolean(result.partial),
    duration: song.duration,
    lineCount: song.lineCount,
    score: scored ? result.score : null,
    grade: scored ? result.grade : null,
    label: scored ? result.label : null,
    note: scored ? result.note : null,
    metrics: scored ? result.metrics : null,
    lines: lines ? lines.map((line) => (line.started ? line.score : null)) : null,
    marks: lines
      ? lines.map((line) => {
        if (!line.started) return 'none';
        if (line.missed > 0 && (line.score ?? 0) < 60) return 'missed';
        if ((line.score ?? 0) >= 80) return 'perfect';
        return 'good';
      })
      : null,
    perfectNotes: scored ? result.perfectNotes : null,
    missedNotes: scored ? result.missedNotes : null,
    totalNotes: scored ? result.totalNotes : null,
    bestStreak: scored ? result.bestStreak : null,
    inTunePct: scored ? result.inTunePct : null,
    sungSeconds: scored ? result.sungSeconds : null,
  };
}

function revokeVoice() {
  if (state.voiceAudio) {
    try { state.voiceAudio.pause(); } catch { /* ignore */ }
    state.voiceAudio = null;
  }
  if (state.voiceUrl) {
    URL.revokeObjectURL(state.voiceUrl);
    state.voiceUrl = null;
  }
}

/* -------------------------------------------------------------------------- */
/* Scorecard screen                                                            */
/* -------------------------------------------------------------------------- */

function presentResult(record, trace = null) {
  state.shown = { record, trace };
  if (state.voiceAudio) state.voiceAudio.pause();
  showResult(record, {
    trace,
    best: singerBest(store, record.songId, record.singer),
    voiceUrl: record.id === state.lastTake?.record.id ? state.voiceUrl : null,
    voiceExt: state.voiceExt,
  });
  // a demo or a listen-through is on nobody's record
  const kept = store.takes.some((take) => take.id === record.id);
  $('resultSingerField').hidden = !kept;
  $('deleteTakeBtn').hidden = !kept;
  const song = recallSong(record.songId, record); // imports are kept already
  $('resultHeart').replaceChildren(...(song ? [heartButton(ui, song)] : []));
  fillSingers($('resultSinger'), store, record.singer);
  disarmDelete();
  $('deskBtn').textContent = state.view === 'progress' ? 'Back to progress' : 'Back to the desk';
  lockRoom(true);
}

/** Someone forgot to swap names before singing: move the take to who sang it. */
function creditShownTake(name) {
  const { record, trace } = state.shown;
  const singer = name ? addSinger(store, name) : '';
  if (singer) {
    creditTake(store, record, singer);
    saveOrWarn();
    renderRoom();
  }
  presentResult(record, trace);
  $('resultSinger').focus({ preventScroll: true });
}

function deleteShownTake() {
  const { record } = state.shown;
  removeTake(store, record);
  saveOrWarn();
  if (state.lastTake?.record.id === record.id) {
    state.lastTake = null;
    revokeVoice();
  }
  closeResultScreen();
  renderRoom();
  toast('Take deleted.');
}

let disarmDelete = () => {};

function openStoredTake(take) {
  const isLast = take.id === state.lastTake?.record.id;
  presentResult(take, isLast ? state.lastTake.trace : null);
}

function openLastResult() {
  const take = state.lastTake?.record || latestTake(store);
  if (take) openStoredTake(take);
}

function dismissResult() {
  hideResult();
  state.shown = null;
  if (state.voiceAudio) state.voiceAudio.pause();
  lockRoom(false);
}

/** Sing whatever a scorecard or ledger row shows again, import included. */
function repeatTake(take) {
  if (store.openMic.some((entry) => entry.id === take.songId)) {
    startImport(take.songId);
    return;
  }
  if (!recallSong(take.songId, take)) {
    setView('songs');
    toast('That song is no longer in the library.');
    return;
  }
  selectSong(take.songId);
  setView('sing');
  startTake({ demo: take.demo });
}

function repeatShownTake() {
  const take = state.shown?.record;
  dismissResult();
  if (take) repeatTake(take);
}

function closeResultScreen() {
  dismissResult();
  if (state.view === 'progress') return;
  setView('sing');
  $('startBtn').focus({ preventScroll: true });
}

function toggleVoicePlayback() {
  if (!state.voiceUrl) return;
  const button = $('playVoiceBtn');
  if (state.voiceAudio) {
    if (state.voiceAudio.paused) {
      state.voiceAudio.play().catch(() => toast('Playback was blocked by the browser.'));
      button.textContent = 'Pause your take';
      button.setAttribute('aria-pressed', 'true');
    } else {
      state.voiceAudio.pause();
      button.textContent = 'Play your take';
      button.setAttribute('aria-pressed', 'false');
    }
    return;
  }
  const audio = new Audio(state.voiceUrl);
  state.voiceAudio = audio;
  audio.addEventListener('ended', () => {
    button.textContent = 'Play your take';
    button.setAttribute('aria-pressed', 'false');
  });
  audio.play().then(() => {
    button.textContent = 'Pause your take';
    button.setAttribute('aria-pressed', 'true');
  }).catch(() => toast('Playback was blocked by the browser.'));
}

/* -------------------------------------------------------------------------- */
/* Settings                                                                    */
/* -------------------------------------------------------------------------- */

function applySettingsToUi() {
  const settings = store.settings;
  $('setSinger').value = settings.singer;
  $('setGain').value = String(Math.round(settings.gain * 100));
  $('setGainOut').textContent = `${Math.round(settings.gain * 100)}%`;
  $('setDelay').value = String(Math.round(settings.micDelay * 1000));
  $('setDelayOut').textContent = `${Math.round(settings.micDelay * 1000)} ms`;
  setRangeFill($('setGain'));
  setRangeFill($('setDelay'));
  showLevel('backing');
  showLevel('guide');
  $('setRecord').checked = Boolean(settings.record);
  $('recToggle').checked = Boolean(settings.record);
}

/** The same two levels are adjustable from the desk, the settings and the pause panel. */
const LEVEL_SLIDERS = {
  backing: [['setBacking', 'setBackingOut'], ['pauseBacking', 'pauseBackingOut']],
  guide: [['guideRange', 'guideOut'], ['setGuide', 'setGuideOut'], ['pauseGuide', 'pauseGuideOut']],
};

function showLevel(key) {
  const percent = Math.round(store.settings[key] * 100);
  for (const [slider, out] of LEVEL_SLIDERS[key]) {
    $(slider).value = String(percent);
    $(out).textContent = `${percent}%`;
    setRangeFill($(slider));
  }
}

function setLevel(key, value) {
  store.settings[key] = value;
  saveStore(store);
  showLevel(key);
  const session = state.take;
  if (!session?.audio) return;
  if (key === 'backing') session.audio.setBacking(value);
  else session.audio.setGuide(guideLevel(session.mode));
}

function openSettings() {
  state.lastFocus = document.activeElement;
  applySettingsToUi();
  refreshDevices();
  $('scrim').hidden = false;
  $('settings').hidden = false;
  lockRoom(true);
  $('setSinger').focus({ preventScroll: true });
}

function closeSettings() {
  document.activeElement?.blur(); // commits a name still being typed
  $('settings').hidden = true;
  $('scrim').hidden = true;
  lockRoom(false);
  renderStage(ui);
  renderProgress(ui);
  restoreFocus();
}

function resetEverything() {
  store = emptyStore();
  ui.store = store;
  saveStore(store);
  clearTracks().catch(() => { /* no stored audio to clear */ });
  revokeVoice();
  state.lastTake = null;
  mic.setGain(store.settings.gain);
  applySettingsToUi();
  renderRoom();
  closeSettings();
  toast('Everything erased. Fresh room.');
}

async function restoreBackup() {
  const input = $('restoreFile');
  const file = input.files[0];
  input.value = ''; // so the same file can be picked again
  if (!file) return;
  let backup;
  try {
    backup = readBackup(await file.text());
  } catch {
    toast('That file is not a Belter backup.', 'warn');
    return;
  }
  const added = mergeBackup(store, backup);
  // backups leave audio files out, so an import may come back without its track
  for (const item of store.openMic.filter((entry) => entry.audioName)) {
    if (!await loadTrack(item.id).catch(() => null)) item.audioName = null;
  }
  mic.setGain(store.settings.gain);
  applySettingsToUi();
  renderRoom();
  if (!saveOrWarn()) return;
  const parts = [
    added.takes && `${added.takes} ${added.takes === 1 ? 'take' : 'takes'}`,
    added.lineup && `${added.lineup} lineup ${added.lineup === 1 ? 'song' : 'songs'}`,
    added.imports && `${added.imports} ${added.imports === 1 ? 'import' : 'imports'}`,
  ].filter(Boolean);
  toast(parts.length ? `Restored ${parts.join(', ')}.` : 'Nothing new in that backup.');
}

function renameCurrentSinger() {
  const input = $('setSinger');
  if (input.value.trim() && !renameSinger(store, input.value)) {
    toast('That name is already on the bill. Switch singers on the desk instead.', 'warn');
  }
  input.value = store.settings.singer;
  saveOrWarn();
  renderRoom();
}

function downloadBackup() {
  try {
    const blob = exportBackup(store);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'belter-backup.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    toast('Backup downloaded.');
  } catch {
    toast('Could not build the backup.', 'warn');
  }
}

/* -------------------------------------------------------------------------- */
/* Open mic                                                                    */
/* -------------------------------------------------------------------------- */

const MAX_TRACK_SECONDS = 15 * 60;
const TRACK_HELP = 'Optional. Any audio file this browser can play, up to 15 minutes.';

/** Backing track chosen in the import dialog: { file, duration }. */
let importTrack = null;

function importError(message) {
  $('importError').textContent = message;
  $('importError').hidden = !message;
}

function setImportLength(seconds, locked) {
  $('importLen').value = String(seconds);
  $('importLen').disabled = locked;
  $('importLenOut').textContent = formatTime(seconds);
  setRangeFill($('importLen'));
}

function openImport() {
  $('importForm').reset();
  $('importLyrics').required = true;
  importTrack = null;
  importError('');
  $('importAudioNote').textContent = TRACK_HELP;
  $('saveImport').disabled = false;
  setImportLength(180, false);
  $('importDialog').showModal();
  $('importTitleInput').focus();
}

async function pickImportTrack() {
  const input = $('importAudio');
  const file = input.files[0];
  importTrack = null;
  importError('');
  setImportLength(180, false);
  $('importAudioNote').textContent = file ? 'Reading the track…' : TRACK_HELP;
  $('saveImport').disabled = Boolean(file);
  if (!file) return;

  let duration = 0;
  try {
    const decoder = new OfflineAudioContext(1, 1, 44100);
    duration = (await decoder.decodeAudioData(await file.arrayBuffer())).duration;
  } catch { /* reported below */ }
  if (input.files[0] !== file) return; // another file was picked meanwhile

  $('saveImport').disabled = false;
  if (!duration || duration > MAX_TRACK_SECONDS) {
    input.value = '';
    $('importAudioNote').textContent = TRACK_HELP;
    importError(duration ? 'That track is longer than 15 minutes.' : 'This browser cannot play that file. Try an MP3, M4A or WAV.');
    return;
  }
  importTrack = { file, duration };
  setImportLength(duration, true);
  $('importAudioNote').textContent = `Ready · ${formatTime(duration)}`;
  if (!$('importTitleInput').value.trim()) {
    $('importTitleInput').value = file.name.replace(/\.[^.]+$/, '').slice(0, 60);
  }
}

async function saveImport(event) {
  event.preventDefault();
  const title = $('importTitleInput').value.trim();
  const text = $('importLyrics').value;
  const link = $('importYoutube').value.trim();
  const youtube = youtubeId(link);
  if (link && !youtube) {
    importError('That is not a YouTube video link. Copy it from the address bar or the Share button.');
    return;
  }
  let duration = importTrack ? importTrack.duration : Number($('importLen').value) || 180;
  let cues = null;
  let lyrics = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

  if (youtube) lyrics = []; // the video shows the words
  else if (isTimedLyrics(text)) {
    const parsed = parseLrc(text, importTrack ? duration : 0);
    if (parsed.error) {
      importError(parsed.error);
      return;
    }
    cues = parsed.lines;
    lyrics = cues.map((cue) => cue.text);
    if (!importTrack) duration = cues[cues.length - 1].end + 4;
  }
  if (!title || (!youtube && lyrics.length < 2)) {
    importError('Add a title, and either a YouTube link or at least two lyric lines.');
    return;
  }

  const id = `om${Date.now().toString(36)}`;
  if (importTrack && !youtube) {
    $('saveImport').disabled = true;
    try {
      await saveTrack(id, importTrack.file);
    } catch {
      importError('This browser could not store that track. It may be out of space.');
      return;
    } finally {
      $('saveImport').disabled = false;
    }
  }
  store.openMic.push({
    id,
    title,
    artist: $('importArtistInput').value.trim(),
    lyrics,
    cues,
    youtube,
    audioName: importTrack && !youtube ? importTrack.file.name : null,
    duration,
    gelId: GELS[store.openMic.length % GELS.length].id,
    createdAt: Date.now(),
  });
  $('importDialog').close();
  renderOpenMic(ui);
  if (saveOrWarn()) toast('Saved to open mic.');
}

function startImport(id) {
  const item = store.openMic.find((entry) => entry.id === id);
  if (!item) return;
  setView('sing');
  startTake({ importItem: item });
}

function deleteImport(id) {
  const item = store.openMic.find((entry) => entry.id === id);
  if (!item) return;
  store.openMic = store.openMic.filter((entry) => entry !== item);
  saveStore(store);
  if (item.audioName) deleteTrack(id).catch(() => { /* already gone */ });
  renderOpenMic(ui);
  toast('Removed from open mic.');
}

/* -------------------------------------------------------------------------- */
/* Demo (hidden)                                                               */
/* -------------------------------------------------------------------------- */

function demoScorecard() {
  const song = findSong(state.queueId) || SONGS[0];
  const transpose = transposeFor(store, song.id);
  const { result, trace } = renderDemoTake(song, transpose, SONGS.indexOf(song) + 1);
  const record = recordTake({ song, result, mode: 'sing', transpose, demo: true });
  state.lastTake = { record, trace };
  presentResult(record, trace);
}

function demoStage(at) {
  const song = findSong(state.queueId) || SONGS[0];
  const transpose = transposeFor(store, song.id);
  setPerformChrome(song, 'sing', true);
  $('perform').hidden = false;
  lockRoom(true);
  const session = {
    song,
    mode: 'sing',
    transpose,
    useDemo: true,
    demoStage: true,
    audio: null,
    wallStart: 0,
    from: 0,
    t: at,
    phase: 'paused',
    scorer: new Scorer(song.notes, { transpose, lineCount: song.lineCount }),
    trace: [],
    plan: makeDemoPlan(song.notes, SONGS.indexOf(song) + 3),
    lastT: 0,
    lastScoreAt: 0,
    lastFrame: 0,
    lineIndex: -2,
    wordIndex: -2,
    recorderOn: false,
  };
  const dt = 1 / 60;
  for (let t = 0; t <= at; t += dt) {
    const pitch = demoPitchAt(song.notes, session.plan, t, transpose);
    session.scorer.addFrame(t, pitch, dt);
    session.lastFrame += 1;
    if (session.lastFrame % 2 === 0) {
      session.trace.push(pitch
        ? { t, midi: pitch.midi, cents: pitch.cents, inTune: pitch.inTune }
        : { t, midi: null });
    }
    session.lastT = t;
  }
  session.lastT = at;
  state.take = session;
  $('pauseBtn').disabled = true;
  $('skipIntroBtn').disabled = true;
  $('endBtn').textContent = 'Back to desk';
  $('countin').hidden = true;
  updateLyrics(session, at);
  $('performTime').textContent = formatTime(at);
  const section = sectionAtTime(song, at);
  $('performSection').textContent = section ? section.name : 'Outro';
  $('performProgress').style.width = `${Math.min(100, (at / Math.max(1, song.duration)) * 100)}%`;
  updateLiveScore(session);
  drawPerformLane(session, at);
}

/* -------------------------------------------------------------------------- */
/* Wiring                                                                      */
/* -------------------------------------------------------------------------- */

ui.handlers = {
  toggleHeart,
  selectSong,
  startSong,
  startImport,
  deleteImport,
  openTake: openStoredTake,
  repeatTake,
  setFilter(value) {
    state.filter = value;
    renderSongbook(ui);
  },
  setLibFilter(value) {
    state.libFilter = value;
    renderLibrary(ui);
  },
};

function bindEvents() {
  document.querySelectorAll('[data-nav]').forEach((node) => {
    node.addEventListener('click', (event) => {
      event.preventDefault();
      if (state.take) return;
      setView(node.dataset.nav);
    });
  });

  window.addEventListener('hashchange', () => {
    if (!state.take) routeFromHash();
  });

  $('songSearch').addEventListener('input', (event) => {
    state.query = event.target.value;
    state.found = [];
    renderSongbook(ui);
  });
  $('songSearch').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') searchYoutube();
  });
  $('ytSearch').addEventListener('click', searchYoutube);

  $('startBtn').addEventListener('click', () => startTake());
  $('listenBtn').addEventListener('click', () => startTake({ listen: true }));
  $('keyDown').addEventListener('click', () => shiftKey(-1));
  $('keyUp').addEventListener('click', () => shiftKey(1));

  for (const [key, sliders] of Object.entries(LEVEL_SLIDERS)) {
    for (const [slider] of sliders) {
      $(slider).addEventListener('input', (event) => setLevel(key, Number(event.target.value) / 100));
    }
  }

  bindSingerPicker($('singerSelect'), $('singerNew'), pickSinger);
  bindSingerPicker($('resultSinger'), $('resultSingerNew'), creditShownTake);

  $('recToggle').addEventListener('change', (event) => {
    store.settings.record = event.target.checked;
    $('setRecord').checked = event.target.checked;
    saveStore(store);
  });

  $('micBtn').addEventListener('click', toggleMicCheck);
  $('micChip').addEventListener('click', toggleMicCheck);
  $('settingsBtn').addEventListener('click', openSettings);
  $('closeSettings').addEventListener('click', closeSettings);
  $('scrim').addEventListener('click', closeSettings);
  $('openResultBtn').addEventListener('click', openLastResult);

  $('setSinger').addEventListener('change', renameCurrentSinger);

  $('setDevice').addEventListener('change', (event) => {
    store.settings.deviceId = event.target.value;
    saveStore(store);
    if (mic.isOpen) closeMic();
  });

  $('setGain').addEventListener('input', (event) => {
    const gain = Number(event.target.value) / 100;
    store.settings.gain = gain;
    $('setGainOut').textContent = `${Math.round(gain * 100)}%`;
    setRangeFill(event.target);
    mic.setGain(gain);
    saveStore(store);
  });

  $('setDelay').addEventListener('input', (event) => {
    store.settings.micDelay = Number(event.target.value) / 1000;
    $('setDelayOut').textContent = `${event.target.value} ms`;
    setRangeFill(event.target);
    saveStore(store);
  });

  $('setRecord').addEventListener('change', (event) => {
    store.settings.record = event.target.checked;
    $('recToggle').checked = event.target.checked;
    saveStore(store);
  });

  $('exportBtn').addEventListener('click', downloadBackup);
  $('exportBtn2').addEventListener('click', downloadBackup);
  $('restoreBtn').addEventListener('click', () => $('restoreFile').click());
  $('restoreFile').addEventListener('change', restoreBackup);
  confirmTap($('resetBtn'), 'Tap again to erase', resetEverything);
  disarmDelete = confirmTap($('deleteTakeBtn'), 'Tap again to delete', deleteShownTake);

  $('importBtn').addEventListener('click', openImport);
  $('closeImport').addEventListener('click', () => $('importDialog').close());
  $('cancelImport').addEventListener('click', () => $('importDialog').close());
  $('importForm').addEventListener('submit', saveImport);
  $('importAudio').addEventListener('change', pickImportTrack);
  $('importYoutube').addEventListener('input', (event) => {
    $('importLyrics').required = !event.target.value.trim();
  });
  $('importLen').addEventListener('input', (event) => {
    $('importLenOut').textContent = formatTime(Number(event.target.value));
    setRangeFill(event.target);
  });

  $('pauseBtn').addEventListener('click', togglePause);
  $('resumeBtn').addEventListener('click', togglePause);
  $('restartBtn').addEventListener('click', restartTake);
  $('pauseEndBtn').addEventListener('click', () => finishTake({ natural: false }));
  $('skipIntroBtn').addEventListener('click', skipIntro);
  $('endBtn').addEventListener('click', () => {
    const session = state.take;
    if (!session) return;
    if (session.demoStage) {
      state.take = null;
      closePerform();
      setView('sing');
      return;
    }
    finishTake({ natural: false });
  });

  $('againBtn').addEventListener('click', repeatShownTake);
  $('againBtn2').addEventListener('click', repeatShownTake);
  $('printBtn').addEventListener('click', () => window.print());

  $('deskBtn').addEventListener('click', closeResultScreen);
  $('playVoiceBtn').addEventListener('click', toggleVoicePlayback);

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!$('result').hidden) {
      closeResultScreen();
      return;
    }
    if (!$('settings').hidden) {
      closeSettings();
      return;
    }
    if (state.take?.demoStage) {
      state.take = null;
      closePerform();
      setView('sing');
      return;
    }
    togglePause();
  });

  document.addEventListener('keydown', (event) => {
    if (event.code !== 'Space') return;
    if (!state.take || state.take.demoStage) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    event.preventDefault();
    togglePause();
  });

  // a background tab stops drawing and scoring while its audio plays on
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.take && state.take.phase !== 'paused') togglePause();
  });

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (state.view === 'sing') renderMiniLane(ui);
      if (state.shown) redrawResultLane(state.shown.record, state.shown.trace);
    }, 180);
  });
}

function init() {
  applySettingsToUi();
  buildStrip(ui);
  renderRoom();
  bindEvents();
  updateMicChip('off');
  routeFromHash();
  if (demoParam === 'scorecard') demoScorecard();
  else if (demoParam === 'stage') demoStage(Number(params.get('at')) || 38);
}

init();
