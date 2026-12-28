import test from 'node:test';
import assert from 'node:assert/strict';

import {
  Scorer,
  FreeScorer,
  gradeFor,
  midiToFreq,
  freqToMidi,
  centsBetween,
  detectPitch,
  SCORE_WEIGHTS,
} from '../js/pitch.js';
import { SONGS, findSong, getLineAtTime, sectionAtTime, keyLabelFor, transposeRange } from '../js/songs.js';
import { renderDemoTake, makeDemoPlan, demoPitchAt } from '../js/lane.js';
import {
  emptyStore, addTake, removeTake, creditTake, bestFor, singerBest, bestLine, storeStats, standings, achievements,
  latestTake, nextTakeNumber, addSinger, renameSinger, singersOf, exportBackup, readBackup, mergeBackup, MAX_TAKES,
  toggleLineup, inLineup,
} from '../js/store.js';
import { Mic, scheduleTake } from '../js/audio.js';
import { isTimedLyrics, parseLrc, buildCustomSong } from '../js/custom.js';
import { YOUTUBE_SONGS, youtubeId, tidyTitle, recallSong } from '../js/youtube.js';
import { readResults } from '../youtube-search.mjs';

const song = findSong('midnight-radio');

/* -------------------------------------------------------------------------- */
/* Pitch math                                                                  */
/* -------------------------------------------------------------------------- */

test('midi and frequency round-trip', () => {
  assert.equal(midiToFreq(69), 440);
  assert.ok(Math.abs(freqToMidi(440) - 69) < 1e-9);
  assert.ok(Math.abs(centsBetween(440, 69)) < 1e-9);
  assert.ok(centsBetween(midiToFreq(69.5), 69) > 49);
});

test('pitch detector hears a clean sung tone and rejects silence', () => {
  const sr = 44100;
  const n = 2048;
  const tone = new Float32Array(n);
  const silence = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const p = (2 * Math.PI * 220 * i) / sr;
    tone[i] = 0.5 * Math.sin(p) + 0.22 * Math.sin(2 * p + 0.3) + 0.1 * Math.sin(3 * p + 0.7);
  }
  const heard = detectPitch(tone, sr);
  assert.ok(heard, 'a clean tone is detected');
  assert.ok(Math.abs(heard.freq - 220) / 220 < 0.02, `expected ~220 Hz, got ${heard.freq}`);
  assert.ok(heard.clarity > 0.9);
  assert.equal(detectPitch(silence, sr), null);
});

test('microphone keeps open() callable and isOpen separate', () => {
  const mic = new Mic({});
  assert.equal(typeof mic.open, 'function');
  assert.equal(mic.isOpen, false);
  assert.equal(mic.open, Mic.prototype.open);
  const quiet = mic.read();
  assert.equal(quiet.rms, 0);
  assert.equal(quiet.voiced, false);
});

test('score weights sum to 1', () => {
  const total = Object.values(SCORE_WEIGHTS).reduce((sum, value) => sum + value, 0);
  assert.ok(Math.abs(total - 1) < 1e-9);
});

test('grade boundaries', () => {
  assert.equal(gradeFor(100).grade, 'S');
  assert.equal(gradeFor(92).grade, 'S');
  assert.equal(gradeFor(91.9).grade, 'A');
  assert.equal(gradeFor(84).grade, 'A');
  assert.equal(gradeFor(74).grade, 'B');
  assert.equal(gradeFor(60).grade, 'C');
  assert.equal(gradeFor(59.9).grade, 'D');
  assert.equal(gradeFor(0).grade, 'D');
});

/* -------------------------------------------------------------------------- */
/* Scorer                                                                      */
/* -------------------------------------------------------------------------- */

function perfectTake(song, transpose = 0) {
  const scorer = new Scorer(song.notes, { transpose, lineCount: song.lineCount });
  const dt = 1 / 60;
  for (let t = 0; t <= song.duration; t += dt) {
    let pitch = null;
    for (const note of song.notes) {
      if (t >= note.start && t < note.end) {
        const freq = midiToFreq(note.midi + transpose);
        pitch = { freq, midi: note.midi + transpose, clarity: 0.95, rms: 0.08 };
        break;
      }
    }
    scorer.addFrame(t, pitch, dt);
  }
  return scorer.finalize();
}

test('a perfect take earns an S', () => {
  const result = perfectTake(song);
  assert.ok(result.score >= 97, `expected elite score, got ${result.score}`);
  assert.equal(result.grade, 'S');
  assert.equal(result.inTunePct, 100);
  assert.equal(result.missedNotes, 0);
  assert.ok(result.metrics.pitch > 99);
  assert.ok(result.metrics.timing > 95);
  assert.ok(result.metrics.control > 95);
  assert.ok(result.metrics.presence > 95);
  assert.ok(result.bestStreak > 20);
});

test('silence scores near zero and misses notes', () => {
  const scorer = new Scorer(song.notes, { lineCount: song.lineCount });
  const dt = 1 / 60;
  for (let t = 0; t <= song.duration; t += dt) scorer.addFrame(t, null, dt);
  const result = scorer.finalize();
  assert.ok(result.score < 1, `expected near-zero score, got ${result.score}`);
  assert.equal(result.grade, 'D');
  assert.equal(result.metrics.pitch, 0);
  assert.equal(result.metrics.presence, 0);
  assert.ok(result.missedNotes > song.notes.length * 0.8);
});

test('transposition shifts the target pitch', () => {
  const shifted = perfectTake(song, 3);
  assert.ok(shifted.score >= 97);
  const wrongKey = new Scorer(song.notes, { transpose: 2, lineCount: song.lineCount });
  const dt = 1 / 60;
  for (let t = 0; t <= song.duration; t += dt) {
    let pitch = null;
    for (const note of song.notes) {
      if (t >= note.start && t < note.end) {
        const freq = midiToFreq(note.midi); // untransposed: two semitones flat
        pitch = { freq, midi: note.midi, clarity: 0.95, rms: 0.08 };
        break;
      }
    }
    wrongKey.addFrame(t, pitch, dt);
  }
  const result = wrongKey.finalize();
  assert.ok(result.metrics.pitch < 5, `expected poor pitch, got ${result.metrics.pitch}`);
  assert.ok(result.score < 60);
});

test('partial takes stop early and flag themselves', () => {
  const scorer = new Scorer(song.notes, { lineCount: song.lineCount });
  const plan = makeDemoPlan(song.notes, 4);
  const dt = 1 / 60;
  const stopAt = 26;
  for (let t = 0; t <= stopAt; t += dt) {
    scorer.addFrame(t, demoPitchAt(song.notes, plan, t, 0), dt);
  }
  const result = scorer.finalize({ partial: true });
  assert.equal(result.partial, true);
  const unsung = result.lines.filter((line) => !line.started);
  assert.ok(unsung.length > 15, `expected unsung lines, got ${unsung.length}`);
  assert.ok(result.score > 0);
});

test('live score is available mid-take', () => {
  const scorer = new Scorer(song.notes, { lineCount: song.lineCount });
  const dt = 1 / 60;
  const plan = makeDemoPlan(song.notes, 2);
  for (let t = 0; t <= 20; t += dt) scorer.addFrame(t, demoPitchAt(song.notes, plan, t, 0), dt);
  const live = scorer.getLive();
  assert.ok(live.score > 0 && live.score <= 100);
  assert.ok(live.started > 0);
  for (const key of ['pitch', 'timing', 'control', 'presence']) {
    assert.ok(live.metrics[key] >= 0 && live.metrics[key] <= 100);
  }
});

/* -------------------------------------------------------------------------- */
/* Demo singer (hidden ?demo=scorecard)                                        */
/* -------------------------------------------------------------------------- */

test('every built-in song yields a valid synthetic scorecard', () => {
  assert.equal(SONGS.length, 6);
  for (const entry of SONGS) {
    const { result, trace } = renderDemoTake(entry, 0, 2);
    assert.ok(result.score >= 60 && result.score <= 100, `${entry.id} score ${result.score}`);
    assert.equal(result.grade, gradeFor(result.score).grade);
    assert.match(result.label, /Showstopper|Headliner|Warm-Up Act|Open Mic|Brave Encore/);
    assert.equal(result.lines.length, entry.lineCount);
    assert.equal(result.totalNotes, entry.notes.length);
    assert.ok(result.lines.some((line) => line.started));
    assert.ok(trace.length > 1000);
    assert.ok(trace.some((point) => point.midi != null));
    assert.ok(trace.some((point) => point.midi == null), 'demo singer should breathe between phrases');
    assert.ok(result.inTunePct > 50 && result.inTunePct <= 100);
    assert.ok(result.bestStreak > 0);
  }
});

/* -------------------------------------------------------------------------- */
/* Song data                                                                   */
/* -------------------------------------------------------------------------- */

test('song structures are internally consistent', () => {
  for (const entry of SONGS) {
    assert.ok(entry.lines.length >= 24, `${entry.id} lines`);
    assert.ok(entry.notes.length >= 100, `${entry.id} notes`);
    assert.ok(entry.duration > 60);
    assert.equal(entry.lineCount, entry.lines.length);
    assert.ok(entry.gel && /^#[0-9A-F]{6}$/i.test(entry.gel.hex));
    assert.ok(entry.arrangement && entry.arrangement.style);
    let lastEnd = 0;
    for (const line of entry.lines) {
      assert.ok(line.end > line.start, `${entry.id} line timing`);
      assert.ok(line.words.length > 0, `${entry.id} words`);
      let wordStart = -1;
      for (const word of line.words) {
        assert.ok(word.start >= wordStart, `${entry.id} word order`);
        wordStart = word.start;
        assert.ok(word.end >= word.start);
      }
    }
    for (const note of entry.notes) {
      assert.ok(note.start >= 0 && note.end <= entry.duration + 0.001, `${entry.id} note in range`);
      assert.ok(note.end > note.start, `${entry.id} note duration`);
      assert.ok(note.start >= lastEnd - 1e-6, `${entry.id} notes sorted and non-overlapping`);
      assert.ok(Number.isInteger(note.lineIndex));
      lastEnd = note.end;
    }
    assert.ok(entry.sections.length >= 4);
    assert.ok(entry.sections[entry.sections.length - 1].end <= entry.duration + 0.01);
  }
});

test('line lookup and section lookup follow song time', () => {
  const first = song.lines[0];
  assert.equal(getLineAtTime(song, 0), -1);
  assert.equal(getLineAtTime(song, first.start + 0.01), 0);
  const mid = song.lines[10];
  assert.equal(getLineAtTime(song, mid.start + 0.01), 10);
  assert.equal(getLineAtTime(song, song.duration + 1), -1);
  assert.ok(sectionAtTime(song, 1));
  assert.ok(sectionAtTime(song, song.duration - 1));
});

test('key labels and transpose ranges', () => {
  assert.equal(keyLabelFor(song, 0), 'A minor');
  assert.equal(keyLabelFor(song, 2), 'B minor');
  assert.equal(keyLabelFor(song, -2), 'G minor');
  const major = findSong('peach-soda-sunset');
  assert.equal(keyLabelFor(major, 0), 'G major');
  assert.match(transposeRange(song, 0), /^[A-G]\d–[A-G]\d$/);
  assert.match(transposeRange(song, 3), /^[A-G]\d–[A-G]\d$/);
});

/* -------------------------------------------------------------------------- */
/* Vocal monitor                                                               */
/* -------------------------------------------------------------------------- */

/** Sing notes with no melody behind them, each `off` cents from true. */
function singFree(offs, { rest = 0.6, wobble = 0 } = {}) {
  const scorer = new FreeScorer();
  const dt = 1 / 60;
  offs.forEach((off, index) => {
    for (let i = 0; i < 30; i += 1) {
      const midi = 57 + (index % 5) * 2 + off / 100 + (i % 2 ? wobble : -wobble) / 100;
      scorer.addFrame(0, { freq: midiToFreq(midi), midi, clarity: 0.95, rms: 0.08 }, dt);
    }
    for (let t = 0; t < rest; t += dt) scorer.addFrame(0, null, dt);
  });
  return scorer.finalize();
}

test('a voice with no melody behind it still earns a fair grade', () => {
  const spread = (size) => Array.from({ length: 200 }, (_, i) => size * Math.sin(i * 2.4));
  const trained = singFree(spread(10));
  const decent = singFree(spread(30));
  const random = singFree(Array.from({ length: 200 }, (_, i) => (i * 37) % 100 - 50));
  assert.equal(trained.grade, 'S');
  assert.ok(decent.score < trained.score && decent.score > random.score, `${trained.score} > ${decent.score} > ${random.score}`);
  assert.equal(random.grade, 'D');
  assert.equal(trained.totalNotes, 200);
  assert.ok(singFree(spread(10), { wobble: 50 }).metrics.control < 40, 'a wobbly voice loses control');
  assert.ok(singFree(spread(10), { rest: 5 }).metrics.presence < 30, 'singing little loses presence');
  assert.equal(new FreeScorer().finalize().score, 0);
});

test('YouTube results and titles are read into songs', () => {
  const video = (videoId, length, title = 'T') => ({ videoRenderer: { videoId, title: { runs: [{ text: title }] }, ownerText: { runs: [{ text: 'Ch' }] }, lengthText: length && { simpleText: length } } });
  const page = (items) => `<script>var ytInitialData = ${JSON.stringify({ a: [{ b: items }] })};</script>`;
  assert.deepEqual(readResults(page([video('aaaaaaaaaaa', '5:36', 'Piano Man'), video('bbbbbbbbbbb', null), video('ccccccccccc', '1:02:00'), video('bad', '1:00')])),
    [{ id: 'aaaaaaaaaaa', title: 'Piano Man', channel: 'Ch', seconds: 336 }]);
  assert.deepEqual(readResults(page([])), []);
  assert.throws(() => readResults('<html>something else</html>'));

  assert.equal(tidyTitle('Queen - Bohemian Rhapsody (Karaoke Version)'), 'Queen - Bohemian Rhapsody');
  assert.equal(tidyTitle('Love Story - Taylor Swift Karaoke【With Guide Melody】'), 'Love Story - Taylor Swift');
  assert.equal(tidyTitle('Hello (Radio Edit) 🎤 KARAOKE'), 'Hello (Radio Edit)');
  assert.equal(tidyTitle('Karaoke'), 'Karaoke');
});

/* -------------------------------------------------------------------------- */
/* Backing scheduler                                                           */
/* -------------------------------------------------------------------------- */

/** Just enough of an AudioContext to count what the band asks for. */
function fakeRig() {
  const counts = { sources: 0, buffers: [] };
  const param = () => new Proxy({ value: 0 }, { get: (target, key) => (key === 'value' ? target.value : () => {}) });
  const node = () => ({
    gain: param(), frequency: param(), detune: param(), Q: param(), connect() {}, disconnect() {}, stop() {},
    start(...args) { counts.sources += 1; if (this.buffer) counts.buffers.push(args); },
  });
  const ctx = { currentTime: 0 };
  for (const kind of ['Gain', 'Oscillator', 'BiquadFilter', 'BufferSource', 'WaveShaper']) ctx[`create${kind}`] = node;
  return { rig: { ctx, master: {}, noise: null }, ctx, counts };
}

test('the band is queued just ahead of the playhead, and all of it plays', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  for (const entry of SONGS) {
    const { rig, ctx, counts } = fakeRig();
    const take = scheduleTake(rig, entry, { countInBeats: 4 });
    const opening = counts.sources;
    let busiest = 0;
    for (; ctx.currentTime < entry.duration + 5; ctx.currentTime += 0.12) {
      const before = counts.sources;
      t.mock.timers.tick(120);
      busiest = Math.max(busiest, counts.sources - before);
    }
    const total = counts.sources;
    assert.ok(total > 1500, `${entry.id} schedules a full band (${total})`);
    assert.ok(opening < total * 0.05, `${entry.id} starts with ${opening} of ${total}`);
    assert.ok(busiest < total * 0.06, `${entry.id} tops up at most ${busiest} at once`);
    t.mock.timers.tick(5000);
    assert.equal(counts.sources, total, 'nothing repeats once the song is queued');
    take.stop();
  }
});

test('a guide that starts silent can still be turned up mid-song', () => {
  const [silent, audible] = [0, 0.5].map((guide) => {
    const { rig, counts } = fakeRig();
    scheduleTake(rig, song, { from: song.lines[0].start, guide }).stop();
    return counts.sources;
  });
  assert.equal(silent, audible);
});

test('stopping a take stops the band', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { rig, ctx, counts } = fakeRig();
  const take = scheduleTake(rig, song);
  take.stop();
  const before = counts.sources;
  ctx.currentTime = 40;
  t.mock.timers.tick(5000);
  assert.equal(counts.sources, before);
});

/* -------------------------------------------------------------------------- */
/* Open-mic imports                                                            */
/* -------------------------------------------------------------------------- */

test('timed lyrics parse stamps, repeats, offsets and gaps', () => {
  const lrc = [
    '[ti:Test Song]',
    '[offset:500]',
    '[00:10.50]First <00:11.00>line',
    '[00:14.5][00:40.50]Repeated line',
    '[00:17.50]',
    '[01:00:50]Last line',
  ].join('\r\n');
  assert.equal(isTimedLyrics(lrc), true);
  assert.equal(isTimedLyrics('Plain words\n[Chorus]\nMore words'), false);

  const { lines, error } = parseLrc(lrc);
  assert.equal(error, null);
  assert.deepEqual(lines.map((line) => [line.text, line.start]), [
    ['First line', 10], ['Repeated line', 14], ['Repeated line', 40], ['Last line', 60],
  ]);
  assert.equal(lines[1].end, 17, 'an empty stamp clears the line');
  assert.equal(lines[2].end, 48, 'a long gap does not stretch the words');

  assert.equal(parseLrc(lrc, 30).lines.length, 2, 'cues past the end of the track are dropped');
  assert.match(parseLrc(lrc, 5).error, /after the end/);
  assert.match(parseLrc('no stamps here').error, /No timed lyric/);
});

test('imports become playable songs, with or without a backing track', () => {
  const plain = buildCustomSong({ id: 'om1', title: 'Mine', lyrics: ['One', 'Two', 'Three'], duration: 60, gelId: 'teal' });
  assert.equal(plain.lines.length, 3);
  assert.equal(plain.duration, 60);
  assert.equal(plain.lines[0].words.length, 0);
  assert.equal(getLineAtTime(plain, plain.lines[1].start + 0.1), 1);

  const audioBuffer = { duration: 90 };
  const cues = [{ text: 'Hello there', start: 5, end: 8 }, { text: 'Goodbye', start: 9, end: 12 }];
  const timed = buildCustomSong({ id: 'om2', title: 'Timed', lyrics: [], cues, duration: 10, gelId: 'nope' }, audioBuffer);
  assert.equal(timed.duration, 90, 'the track sets the length');
  assert.deepEqual(timed.lines[0].words.map((word) => word.text), ['Hello', 'there']);
  assert.ok(timed.gel.hex);

  const { rig, counts } = fakeRig();
  scheduleTake(rig, timed, { from: 4 });
  assert.equal(counts.buffers.length, 1);
  assert.equal(counts.buffers[0][1], 4, 'seeking starts the track part-way in');

  const silent = fakeRig();
  scheduleTake(silent.rig, plain, { countInBeats: 4 });
  assert.equal(silent.counts.sources, 4, 'only the count-in clicks');
});

/* -------------------------------------------------------------------------- */
/* Local record                                                                */
/* -------------------------------------------------------------------------- */

test('YouTube links give up their video id, and nothing else does', () => {
  const id = 'rW2541x8VzY';
  for (const link of [`https://www.youtube.com/watch?v=${id}`, `youtube.com/watch?list=PL1&v=${id}&t=9s`,
    `https://youtu.be/${id}?si=x`, `https://m.youtube.com/shorts/${id}`, ` https://music.youtube.com/watch?v=${id} `]) {
    assert.equal(youtubeId(link), id, link);
  }
  for (const link of ['', id, 'https://www.youtube.com/@SingKing', `https://evil.example/watch?v=${id}`, `https://youtu.be/${id}extra`]) {
    assert.equal(youtubeId(link), null, link);
  }
  assert.equal(new Set(YOUTUBE_SONGS.map((song) => song.id)).size, 12);
  for (const song of YOUTUBE_SONGS) {
    assert.equal(findSong(song.id), song);
    assert.match(song.youtube, /^[\w-]{11}$/);
  }
});

test('a hearted song stays in the lineup, survives a backup and can be sung again', async () => {
  const store = emptyStore();
  const found = { id: 'yt-zzzzzzzzzzz', title: 'Found', artist: 'Ch', genre: 'YouTube', gelId: 'sky', duration: 200, lines: [] };
  assert.equal(toggleLineup(store, found), true);
  assert.equal(inLineup(store, found.id), true);

  const text = await exportBackup(store).text();
  const other = emptyStore();
  assert.equal(mergeBackup(other, readBackup(text)).lineup, 1);
  assert.equal(mergeBackup(other, readBackup(text)).lineup, 0);

  assert.equal(findSong(found.id), null, 'a new visit has not searched for it');
  const song = recallSong(found.id, other.lineup[0]);
  assert.deepEqual([song.id, song.youtube, song.title, song.duration], [found.id, 'zzzzzzzzzzz', 'Found', 200]);
  assert.equal(recallSong('omgone', {}), null);

  assert.equal(toggleLineup(store, found), false);
  assert.deepEqual(store.lineup, []);
  assert.deepEqual(readBackup('{"store":{"takes":[],"lineup":[{"id":"x"},null]}}').lineup, []);
});

test('take numbers keep counting after the ledger is trimmed', () => {
  const store = emptyStore();
  for (let i = 0; i < MAX_TAKES + 5; i += 1) addTake(store, fakeTake({ number: nextTakeNumber(store) }));
  assert.equal(store.takes.length, MAX_TAKES);
  assert.equal(nextTakeNumber(store), MAX_TAKES + 6);
});

function fakeTake(overrides = {}) {
  return {
    id: `t${Math.random().toString(36).slice(2)}`,
    number: 1,
    songId: 'midnight-radio',
    title: 'Midnight Radio',
    at: Date.now(),
    kind: 'scored',
    partial: false,
    score: 80,
    grade: 'B',
    label: 'Warm-Up Act',
    inTunePct: 70,
    ...overrides,
  };
}

test('best score only moves up and partial takes never count', () => {
  const store = emptyStore();
  const a = addTake(store, fakeTake({ score: 80, grade: 'B' }));
  assert.equal(a.isBest, true);
  assert.equal(bestFor(store, 'midnight-radio').score, 80);

  const b = addTake(store, fakeTake({ score: 72, grade: 'C' }));
  assert.equal(b.isBest, undefined);
  assert.equal(bestFor(store, 'midnight-radio').score, 80);

  const partial = addTake(store, fakeTake({ score: 99, grade: 'S', partial: true }));
  assert.equal(partial.isBest, undefined);
  assert.equal(bestFor(store, 'midnight-radio').score, 80);

  const c = addTake(store, fakeTake({ score: 93, grade: 'S' }));
  assert.equal(c.isBest, true);
  assert.equal(bestFor(store, 'midnight-radio').score, 93);
  assert.equal(latestTake(store).id, c.id);
});

test('stats and achievements follow the ledger', () => {
  const store = emptyStore();
  let result = achievements(store);
  assert.ok(result.every((item) => !item.earned));

  addTake(store, fakeTake({ score: 76, grade: 'B', inTunePct: 82 }));
  result = achievements(store);
  assert.equal(result.find((item) => item.id === 'first').earned, true);
  assert.equal(result.find((item) => item.id === 'five').earned, false);

  addTake(store, fakeTake({ songId: 'static-hearts', score: 86, grade: 'A', inTunePct: 91 }));
  addTake(store, fakeTake({ songId: 'tidal', score: 93, grade: 'S', inTunePct: 95 }));
  addTake(store, fakeTake({ songId: 'tidal', score: 80, grade: 'B', inTunePct: 70 }));
  addTake(store, fakeTake({ songId: 'tidal', score: 81, grade: 'B', inTunePct: 70 }));
  addTake(store, fakeTake({ songId: 'paper-moons', kind: 'open', score: null, grade: null }));

  result = achievements(store);
  const earned = Object.fromEntries(result.map((item) => [item.id, item.earned]));
  assert.equal(earned.first, true);
  assert.equal(earned.five, true);
  assert.equal(earned.a, true);
  assert.equal(earned.s, true);
  assert.equal(earned.hard, true);
  assert.equal(earned.tune, true);
  assert.equal(earned.encore, true);
  assert.equal(earned.full, false, 'three of six songs is not a full set');

  const stats = storeStats(store);
  assert.equal(stats.count, 6);
  assert.equal(stats.scored, 5);
  assert.equal(stats.best, 93);
  assert.equal(stats.songs, 3);
  assert.equal(stats.average, Math.round(((76 + 86 + 93 + 80 + 81) / 5) * 10) / 10);
});

test('each singer keeps their own best, and records change hands', () => {
  const store = emptyStore();
  const id = 'midnight-radio';
  addTake(store, fakeTake({ singer: 'Ana', score: 80 }));
  const bo = addTake(store, fakeTake({ singer: 'Bo', score: 70 }));
  assert.equal(bo.isBest, true, 'a first take is a personal best');
  assert.equal(bo.beat, undefined);
  assert.equal(bestFor(store, id).singer, 'Ana');
  assert.equal(singerBest(store, id, 'Bo').score, 70);
  assert.equal(singerBest(store, id, 'Cy'), null);

  const win = addTake(store, fakeTake({ singer: 'Bo', score: 90 }));
  assert.deepEqual(win.beat, { singer: 'Ana', score: 80 });
  assert.match(bestLine(win, null).text, /beat Ana/);
  assert.deepEqual(standings(store).map((row) => [row.singer, row.records, row.takes]), [['Bo', 1, 2], ['Ana', 0, 1]]);

  // Bo's winning take was really sung by Cy
  creditTake(store, win, 'Cy');
  assert.equal(bestFor(store, id).singer, 'Cy');
  assert.equal(singerBest(store, id, 'Bo').score, 70);
  assert.equal(store.takes.length, 3);

  removeTake(store, win);
  assert.equal(bestFor(store, id).singer, 'Ana', 'the record falls back to the next best take');
  assert.equal(store.takes.length, 2);
});

test('a take that ends early earns nothing', () => {
  const store = emptyStore();
  const take = addTake(store, fakeTake({ score: 99, grade: 'S', inTunePct: 99, partial: true }));
  assert.deepEqual(take.unlocked, []);
  assert.ok(achievements(store).every((item) => !item.earned));
  assert.equal(storeStats(store).best, null);
  assert.equal(storeStats(store).count, 1);
});

test('trimming the ledger keeps every best and every achievement', () => {
  const store = emptyStore();
  const first = addTake(store, fakeTake({ singer: 'Ana', score: 95, grade: 'S', at: 1 }));
  assert.deepEqual(first.unlocked, ['First take', 'Headliner', 'Showstopper']);
  addTake(store, fakeTake({ singer: 'Ana', songId: 'static-hearts', score: 81, at: 2 }));
  addTake(store, fakeTake({ singer: 'Ana', songId: 'static-hearts', score: 82, at: 3 }));
  for (let i = 0; i < MAX_TAKES + 20; i += 1) addTake(store, fakeTake({ singer: 'Bo', score: 60, at: 10 + i }));
  assert.equal(store.takes.length, MAX_TAKES);
  assert.equal(singerBest(store, 'midnight-radio', 'Ana').score, 95);
  assert.equal(singerBest(store, 'static-hearts', 'Ana').score, 82);
  assert.ok(!store.takes.some((take) => take.score === 81), 'a beaten take can go');
  assert.equal(achievements(store).find((item) => item.id === 's').earned, true);
});

test('singers can be added and renamed without splitting or merging records', () => {
  const store = emptyStore();
  assert.deepEqual(singersOf(store), ['Singer']);
  addTake(store, fakeTake({ singer: 'Singer' }));
  assert.equal(renameSinger(store, ' Ana  Lee '), true);
  assert.deepEqual(singersOf(store), ['Ana Lee']);
  assert.equal(store.takes[0].singer, 'Ana Lee');
  assert.equal(bestFor(store, 'midnight-radio').singer, 'Ana Lee');

  assert.equal(addSinger(store, 'bo'), 'bo');
  assert.equal(addSinger(store, 'ANA LEE'), 'Ana Lee', 'case does not make a new singer');
  assert.equal(addSinger(store, '   '), '');
  assert.equal(renameSinger(store, 'BO'), false, 'taken');
  assert.equal(renameSinger(store, 'ana lee'), true, 'fixing your own capitals is fine');
  assert.deepEqual(singersOf(store), ['ana lee', 'bo']);
});

test('a backup restores into an empty room and merges into a busy one', async () => {
  const full = (overrides) => fakeTake({ metrics: {}, bestStreak: 1, ...overrides });
  const old = emptyStore();
  old.settings.singer = 'Ana';
  old.settings.guide = 0.1;
  addTake(old, full({ singer: 'Ana', score: 88, at: 5 }));
  old.openMic.push({ id: 'om1', title: 'Mine', lyrics: ['a', 'b'], cues: null, duration: 60 });
  const text = await exportBackup(old).text();

  const empty = emptyStore();
  assert.deepEqual(mergeBackup(empty, readBackup(text)), { takes: 1, imports: 1, lineup: 0 });
  assert.equal(empty.settings.singer, 'Ana');
  assert.equal(empty.settings.guide, 0.1);
  assert.equal(bestFor(empty, 'midnight-radio').score, 88);
  assert.deepEqual(mergeBackup(empty, readBackup(text)), { takes: 0, imports: 0, lineup: 0 }, 'restoring twice adds nothing');

  const busy = emptyStore();
  busy.settings.singer = 'ana';
  addTake(busy, full({ singer: 'ana', score: 91, at: 9 }));
  mergeBackup(busy, readBackup(text));
  assert.deepEqual(busy.takes.map((take) => take.score), [88, 91]);
  assert.equal(bestFor(busy, 'midnight-radio').score, 91, 'the better record stays');
  assert.deepEqual(singersOf(busy), ['ana']);
  assert.equal(busy.settings.guide, 0.3, 'your own settings stay');

  assert.throws(() => readBackup('{"a":1}'));
  assert.throws(() => readBackup('not json'));
  assert.deepEqual(readBackup('{"store":{"takes":[{"id":"x"},null,7]}}').takes, [], 'damaged takes are skipped');
});
