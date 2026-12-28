# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

delegated: static HTML/CSS/JS ES modules with a zero-dependency Node static server, self-hosted fonts (Anybody, Hanken Grotesk, Fragment Mono), no build step. The originals run offline on localhost; YouTube songs load YouTube's embedded player and need a connection. Every voice frame is processed on-device.

## Users

Friends, couples, roommates and solo singers at home, at night, on a laptop, TV browser or phone with a built-in or USB microphone. They want to pick a song fast, sing it with cueing they can trust, and get a score they can argue about.

## Product Purpose

BELTER is karaoke that scores the singer. Six original songs with synthesized backing, note-timed guide melodies and synced lyrics play through one desk; the singer's live pitch, timing, control and presence are measured with YIN pitch detection and folded into a 0–100 score and a letter grade. The take ends in a printed scorecard with line-by-line evidence. Everyone in the room can sing under their own name, chase their own best and try to take the house record.

## Positioning

Most karaoke apps stream licensed music videos and judge with a vague pitch bar. BELTER's own tracks work offline and are purpose-written. It shows the expected melody against the singer's actual voice in a live pitch lane, and explains every point: pitch 45%, timing 20%, control 20%, presence 15%.

## Operating Context

- Runs in a desktop or mobile browser at `http://127.0.0.1:5174`; microphone permission unlocks scoring.
- Without a microphone a singer can still run any track in Listen-through mode, but nothing is graded.
- Singers, takes, records and settings live in `localStorage`; imported backing tracks live in IndexedDB; recordings stay in page memory until the singer saves them, and are never uploaded.
- The storage keys still carry the app's first name (`footlight.v1`, `footlight-custom`) so takes saved before the rename are kept. Do not rename them without a migration.
- The screen is kept awake during a song where the browser allows it.

## Capabilities and Constraints

- Six built-in songs: Midnight Radio, Peach Soda Sunset, Paper Moons, Static Hearts, Golden Hour Groove, Tidal. Each has 36 lyric lines, 148–282 scored notes, 84–129 seconds, its own gel color, key, BPM, chord progression and arrangement.
- Scoring: YIN pitch estimator (75–1000 Hz, clarity ≥ 0.62, RMS ≥ 0.009); per-note cents error mapped through a Gaussian; weighted composite of pitch, timing, control and presence; grades S (≥ 92, Showstopper), A (≥ 84, Headliner), B (≥ 74, Warm-Up Act), C (≥ 60, Open Mic), D (Brave Encore).
- Several singers share one room. The Singing menu on the desk picks or adds one; every take is credited to them, and a take sung under the wrong name can be moved from its scorecard. Bests are kept per singer; the best of all is the house record.
- Key transpose −6 to +6 semitones per song; guide melody level; music level; input gain. Music and guide levels can also be changed from the pause panel, mid-song.
- Optional recording of each take: voice and music mixed together, lined up with the mic delay, to replay or save as a file from the scorecard.
- YouTube karaoke songs: twelve built in (`js/youtube.js`), any other by searching in the Songbook or pasting a link under Add a song. The local server reads YouTube's public results page (`youtube-search.mjs`) and keeps only videos that allow embedding; it sends the search words and nothing else. That page can change without notice. The video plays in YouTube's own player, tinted to the song's gel, and the take clock follows it. Recordings hold only the voice.
- Lineup: a heart on every song (songbook, stage, Songs page, scorecard) keeps it at the top of the songbook and under the Lineup filter. It is how a searched YouTube song is saved. The lineup is shared by the room, not per singer, and is part of the backup.
- Songs with no melody on file (YouTube and imports) are graded by `FreeScorer`: each held note against the nearest true semitone (pitch 56%), wobble within notes (control 25%) and how much was sung (presence 19%). Timing needs a melody, so it is left out. It cannot tell a right tune from a wrong one, and the scorecard says so. These scores count toward bests, house records and standings like any other.
- Open-mic imports: lyrics plus an optional backing-track file (up to 15 minutes). Timed lyrics (LRC) land on their timestamps; plain lines are spread evenly.
- Mic delay (default 80 ms, 0–400 ms) lines the voice up with the note it was sung on; speaker latency is followed automatically.
- Takes pause from the button, Escape, when the tab goes to the background or when the microphone disconnects. The pause panel offers Resume, Start over and End take. A take with no singing in it is not saved.
- The browser queues microphone audio while playback is paused. `Mic.flush()` drops that queue on every start and resume; without it the voice is scored late and a pause costs points.
- Local history: a ledger of takes, house records per song, a ranking of singers ("The bill"), achievements, printable scorecard, delete a take, export, restore and reset. Takes ended early stay in the ledger but never count toward records, averages or achievements.
- Restoring a backup adds what is missing and never overwrites what is already there. Backing-track audio is not in the backup file.

## Brand Commitments

- Original name and identity: **BELTER — KARAOKE THAT SCORES THE SINGER**, built in the GEL BOOK world: a stage-lighting gel swatch book opened into a working karaoke desk.
- Tone: warm, theatrical, a little cheeky; the joke is the contest, never the singer. Copy speaks like a stage manager, not a gadget.
- Local-first privacy is part of the promise: "On device" badge, no accounts, no backend, no uploads.

## Evidence on Hand

- `js/songs.js` holds the six original songs and their synthesized arrangements; `js/pitch.js` holds the pitch estimator, both scorers and the grader; `js/store.js` holds singers, takes, records and backups.
- `node --test tests/score.test.mjs` covers scoring, saved data, backups and imports.
- Fonts are self-hosted open-source faces already vendored in `assets/fonts`.

## Product Principles

1. One decision per state: the desk queues a song, the stage asks for one thing, the scorecard explains the result.
2. Show the evidence, never just the verdict: expected notes and actual voice share the same lane.
3. Honest scoring: a missed note is missed, a listened track is not scored, and a grade given without a melody says what it could not check.
4. Working first: every control changes something real and survives a reload.
5. The room matters: readable at low light and from a sofa, keyboard-operable, reduced-motion aware, usable at phone width.

## Accessibility & Inclusion

- Semantic buttons, labels and live regions for status, score changes and results.
- Visible focus rings; the whole flow is keyboard-operable; Escape closes sheets, and pauses or resumes a take.
- `prefers-reduced-motion` replaces the gel-drop and line reveals with crossfades.
- Text contrast meets WCAG AA on matte black, warm paper and all six gel fields (ink on gel is ≥ 7:1).
- No text is smaller than 11px, and the performance view scales up on TV-sized screens.
- Audio is gesture-started; nothing plays on load.
