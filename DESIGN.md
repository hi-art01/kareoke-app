---
name: BELTER — Karaoke that scores the singer
description: A stage-lighting gel swatch book opened into a working karaoke desk, graded on a printed scorecard.
colors:
  gel-rose: "#ff5f7e"
  gel-tangerine: "#ff8a3a"
  gel-sky: "#7fa9ff"
  gel-lime: "#c8f24e"
  gel-amber: "#ffc53d"
  gel-teal: "#2ed9c3"
  ink: "#0b0b0c"
  shell: "#0b0b0c"
  shell-raised: "#101013"
  shell-high: "#17171a"
  shell-control: "#1e1e22"
  shell-line: "#26262b"
  shell-line-strong: "#35353c"
  chalk: "#f3eee2"
  shell-muted: "#9c978c"
  shell-muted-deep: "#8f8a7f"
  paper: "#f3eee2"
  paper-deep: "#e9e2d0"
  paper-line: "#d3c9b2"
  paper-ink: "#17140f"
  paper-muted: "#6b6250"
  ok-green: "#2a6b2f"
  error-red: "#9c2f2f"
typography:
  stage-title:
    fontFamily: "Anybody, Arial Narrow, Helvetica Neue, sans-serif"
    fontSize: "clamp(2.35rem, 3.7vw, 4.15rem)"
    fontWeight: 900
    lineHeight: 0.86
    letterSpacing: "-0.035em"
  view-title:
    fontFamily: "Anybody, Arial Narrow, Helvetica Neue, sans-serif"
    fontSize: "clamp(2.4rem, 4.4vw, 4rem)"
    fontWeight: 900
    lineHeight: 0.9
    letterSpacing: "-0.035em"
  result-title:
    fontFamily: "Anybody, Arial Narrow, Helvetica Neue, sans-serif"
    fontSize: "clamp(2rem, 3.4vw, 3.3rem)"
    fontWeight: 900
    lineHeight: 0.9
    letterSpacing: "-0.035em"
  result-score:
    fontFamily: "Anybody, Arial Narrow, Helvetica Neue, sans-serif"
    fontSize: "clamp(3.4rem, 6rem, 6rem)"
    fontWeight: 900
    lineHeight: 0.78
    letterSpacing: "-0.05em"
    fontFeature: "tnum"
  live-score:
    fontFamily: "Anybody, Arial Narrow, Helvetica Neue, sans-serif"
    fontSize: "clamp(2.2rem, 3vw, 3rem)"
    fontWeight: 900
    lineHeight: 0.85
    letterSpacing: "-0.04em"
    fontFeature: "tnum"
  lyric-now:
    fontFamily: "Anybody, Arial Narrow, Helvetica Neue, sans-serif"
    fontSize: "clamp(2.1rem, min(5.6vw, 11vh), 7.5rem)"
    fontWeight: 800
    lineHeight: 0.98
    letterSpacing: "-0.035em"
  sheet-title:
    fontFamily: "Anybody, Arial Narrow, Helvetica Neue, sans-serif"
    fontSize: "19px"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Hanken Grotesk, Segoe UI, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.45
    letterSpacing: "0em"
  control-display:
    fontFamily: "Anybody, Arial Narrow, Helvetica Neue, sans-serif"
    fontSize: "15px"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "0.005em"
  control-mono:
    fontFamily: "Fragment Mono, Consolas, ui-monospace, monospace"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "0.06em"
  label-mono:
    fontFamily: "Fragment Mono, Consolas, ui-monospace, monospace"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.25
    letterSpacing: "0.06em"
  code-mono:
    fontFamily: "Fragment Mono, Consolas, ui-monospace, monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "0.06em"
rounded:
  tile: "2px"
  sheet: "3px"
  stage-frame: "4px"
  tab-cut: "8px"
  gel-tab-cut: "9px"
  card-cut: "18px"
  sheet-cut: "19px"
  chip-cut: "5px"
  chip-cut-lg: "6px"
  toggle: "11px"
spacing:
  xxs: "5px"
  xs: "8px"
  sm: "12px"
  md: "18px"
  lg: "22px"
  xl: "26px"
  xxl: "32px"
components:
  button-start:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.gel-rose}"
    typography: "{typography.control-display}"
    rounded: "{rounded.tile}"
    padding: "13px 22px 12px"
  button-line:
    backgroundColor: "transparent"
    textColor: "{colors.paper-ink}"
    typography: "{typography.control-mono}"
    rounded: "{rounded.tile}"
    padding: "9px 13px 8px"
  button-line-hover:
    backgroundColor: "{colors.paper-ink}"
    textColor: "{colors.paper}"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.control-mono}"
    rounded: "{rounded.tile}"
    padding: "11px 14px 10px"
  button-paper:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.control-mono}"
    rounded: "{rounded.tile}"
    padding: "10px 15px 9px"
  sheet-paper:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.paper-ink}"
    rounded: "{rounded.sheet}"
    padding: "18px 18px 14px"
  gel-tab:
    backgroundColor: "{colors.gel-rose}"
    textColor: "{colors.ink}"
    rounded: "2px 2px 0 0"
    padding: "9px 8px 8px"
    height: "66px"
  result-sheet:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.paper-ink}"
    rounded: "{rounded.sheet}"
    padding: "32px 36px 28px"
  grade-stamp:
    backgroundColor: "{colors.gel-rose}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sheet}"
    padding: "12px 18px 12px 14px"
  stage-field:
    backgroundColor: "{colors.gel-rose}"
    textColor: "{colors.ink}"
    padding: "18px 22px 22px"
---

# Design System: BELTER — Karaoke that scores the singer

## Overview

**Creative North Star: "The Gel Book Opened Into a Working Desk"**

BELTER is a stage-lighting gel swatch book that has been opened flat and put to work. The room is matte theatre black. The tools you handle — the Songbook, the Scorecard, the Progress sheet, the import dialog — are warm, grainy paper stock with ruled ink lines and a ticket corner cut. And the stage is a single saturated lighting gel, drenched across the whole centre column, wearing ink-black type like a swatch held up to the light.

Six gels are the six songs: R38 Rose Gold, L735 Tangerine, L201 Blue Hour, R388 Acid Lime, R15 Amber, L164 Sea Glass. The gel is never mood decoration; it is the song's identity, and it follows the song everywhere — Gel Strip tab, stage, library card, live take, scorecard stamp, ledger chip. The one vivid signature object is the six-tab Gel Strip, which lifts the selected tab out of the row like a physical swatch pulled forward.

In performance the shell drops away and the gel fills the viewport: giant ink lyric cues, a black pitch lane plotting the expected melody against the singer's actual voice, and a running score. The take ends on a printed Scorecard in warm paper, with a rubber-stamped grade, four weighted signal bars and a line-by-line grid. Type is theatrical and editorial: Anybody at 800–900 for titles, scores, lyrics and primary actions; Hanken Grotesk for prose and controls; Fragment Mono only for gel codes, measurements, counts and state. It refuses the purple-neon nightclub cliché and the gray streaming-audio dashboard in equal measure.

**Key Characteristics:**
- Matte theatre-black room (`#0b0b0c`) with warm paper sheets (`#f3eee2`) as the only two materials.
- Six named lighting gels, each with a real gel code and hex, painting entire fields in ink-black type.
- Anybody 800–900 for display, scores, lyrics and solid actions; Hanken Grotesk for prose; Fragment Mono for codes and measurements.
- One cut corner on every ticket-like artefact (8–19px 45° snips); otherwise near-square 2–4px geometry.
- Paper grain, gel soft-light bloom, ruled 1.5px ink lines and hard ink rules organizing content like printed forms — no nested cards.
- One authored motion moment per state: the grade stamp coming down, the Scorecard sliding up, the selected gel tab lifting.

## Colors

Two materials and six lights: matte black for the room, warm chalk paper for everything you keep, and six equal lighting gels that carry song identity.

### Primary — the six gels
Each gel is exposed as `--gel` on the active context (root, stage, perform view, tab) so every accent in view follows the queued song. All six take ink-black (`#0b0b0c`) type and ink rules at 0.5–0.9 alpha.
- **Rose Gold** (`gel-rose`, R38, `#ff5f7e`): Midnight Radio — the default gel on first load.
- **Tangerine** (`gel-tangerine`, L735, `#ff8a3a`): Peach Soda Sunset.
- **Blue Hour** (`gel-sky`, L201, `#7fa9ff`): Paper Moons.
- **Acid Lime** (`gel-lime`, R388, `#c8f24e`): Static Hearts.
- **Amber** (`gel-amber`, R15, `#ffc53d`): Golden Hour Groove; also the hover fill of paper buttons (`btn-paper`) and the in-tune window mark in the pitch lane.
- **Sea Glass** (`gel-teal`, L164, `#2ed9c3`): Tidal.

### Neutral — the room (matte theatre black)
- **Shell** (`shell`, `#0b0b0c`): page ground, top bar, gel strip ground, pitch-lane plates, and all ink on gel and paper (`ink`).
- **Shell Raised** (`shell-raised`, `#101013`): control band under the stage, settings drawer, open-mic panel.
- **Shell High** (`shell-high`, `#17171a`): hover fill on tabs and quiet icon buttons.
- **Shell Control** (`shell-control`, `#1e1e22`): toggle tracks, stepper hover, knob wells.
- **Hairlines** (`shell-line`, `#26262b`; `shell-line-strong`, `#35353c`): 1px dividers and the default border of dark controls, chips and outline pills.
- **On-dark text** (`chalk`, `#f3eee2`; `shell-muted`, `#9c978c`; `shell-muted-deep`, `#8f8a7f`): primary, secondary and faint text on black.

### Neutral — the paper
- **Paper** (`paper`, `#f3eee2`): Songbook, Scorecard column, Progress sheet, result sheet and import dialog — the same warm off-white as the on-dark chalk text so the two materials share one highlight tone.
- **Paper Deep** (`paper-deep`, `#e9e2d0`): signal-bar and mic-meter tracks, unchecked inset fields.
- **Paper Line** (`paper-line`, `#d3c9b2`): 1px row rules, chip borders, input borders, scrollbar thumb.
- **Paper Ink** (`paper-ink`, `#17140f`): all text and rules on paper; 1.5px for section heads, 2px for the result top rule.
- **Paper Muted** (`paper-muted`, `#6b6250`): secondary text on paper, mono micro-labels, placeholders, line scores.

### State and focus
- **Ok Green** (`ok-green`, `#2a6b2f`) and **Error Red** (`error-red`, `#9c2f2f`): mic-check state text on paper (`live` / `denied`).
- **Mic chip on black** uses Lime (`#c8f24e`) for live and Rose (`#ff5f7e`) for denied; idle is Chalk on Shell Control.
- **Focus ring**: 2px `#f3eee2` outline at 2px offset with a 4px `rgba(11,11,12,0.9)` halo so it survives both black and gel fields; switches and the search field swap to a border change.
- **Translucent white**: search and import fields fill with `rgba(255, 255, 255, 0.22–0.4)` on paper; performance action buttons sit on `rgba(255, 255, 255, 0.12)` over gel; gel, stage and library-card blooms use white at 0.38–0.42 through `soft-light`. Print falls back to `#fff`.
- **Danger**: `btn-danger` takes Rose text and border on black and inverts to a Rose fill on hover; toasts with `data-tone="warn"` turn Rose.

### Named Rules
**The One Gel Rule.** A surface shows exactly one gel — the queued song's — and every accent in that view (focus dot, signal bar, lane, stamp, chip, meter fill) reads it from `--gel` rather than naming a gel color directly.

**The Ink On Gel Rule.** Type and rules on a gel field are always ink-black at 0.55–0.9 alpha, never white and never paper; gel takes no gradients beyond the soft-light bloom and grain.

## Typography

**Display / Body / Label-Mono Fonts:** Anybody (variable 100–900, self-hosted woff2, latin + latin-ext) for titles, lyrics, scores, numerals and solid buttons; Hanken Grotesk (variable 100–900) for body prose, form controls and small headings; Fragment Mono 400 for gel codes, measurements, status chips, mono buttons, line scores and footnotes. Anybody's wide, slightly theatrical grotesque gives the stage its playbill voice; Fragment Mono is the swatch-book index voice and never carries prose.

### Hierarchy
- **Stage title** (`stage-title`: Anybody 900, `clamp(2.35rem, 3.7vw, 4.15rem)`, line-height 0.86, tracking -0.035em, uppercase, balanced, max 12ch): song title drenched on the gel stage; steps to `clamp(2.4rem, 9vw, 3.6rem)` at ≤900px and 4.6rem at ≥1600px.
- **View title** (`view-title`: Anybody 900, `clamp(2.4rem, 4.4vw, 4rem)`, line-height 0.9, tracking -0.035em, uppercase): library heading `Six gels. Six originals.` and the page-level display step.
- **Result title** (`result-title`: Anybody 900, `clamp(2rem, 3.4vw, 3.3rem)`, line-height 0.9, tracking -0.035em, uppercase): song title topping the scorecard; Progress and drawer titles run 2–2.9rem / 26px in the same voice.
- **Score numerals** (`result-score`: Anybody 900, `clamp(3.4rem, 6rem, 6rem)` (3.6rem at ≤560px), line-height 0.78, tracking -0.05em, tabular): the verdict score. Live score runs `clamp(2.2rem, 3vw, 3rem)`, stamp grade 74px (58px on phones), last-take score 38px, stat numerals 34px (28px), signal values 20px.
- **Live lyric** (`lyric-now`: Anybody 800, `clamp(2.1rem, min(5.6vw, 11vh), 7.5rem)`, line-height 0.98, tracking -0.035em, uppercase): the current line in the perform view, spoken word by word (opacity 0.42 → 0.92 → 1 with an inset ink underline on the active word); previous and next lines run `clamp(1.1rem, min(2.5vw, 5vh), 3rem)` at 45% and 74% ink, so the line coming up reads more strongly than the one just sung. All three share one left edge.
- **Sheet title** (`sheet-title`: Anybody 800, 19px, line-height 1, tracking -0.015em, uppercase): Songbook and Scorecard sheet heads.
- **Body** (`body`: Hanken Grotesk 500, 15px, line-height 1.45): base copy; ledes and notes run 12–14px, field help 11.5px/1.5, and prose measures cap around 40–62ch.
- **Controls** (`control-display`: Anybody 800, 15px uppercase on `btn-start`, 12.5px on library `lib-sing`; `control-mono`: Fragment Mono 400, 11px or larger, tracking 0.06em, uppercase on outline, quiet and paper buttons).
- **Mono code and label** (`code-mono`: Fragment Mono 400, 12px, tracking 0.06em, uppercase; `label-mono`: 11px, tracking 0.06em): gel codes (`R38 · MIDNIGHT RADIO`), stage facts, lyric metadata, signal weights, ledger headers, drawer field labels, footnotes. Tabular numerals everywhere a count appears.

### Named Rules
**The Eleven Pixel Rule.** No text is set below 11px, on the page or on the canvas. If a label does not fit at 11px, cut the label or drop a column.

**The Score Is Display Rule.** Every score, grade, clock, stat and numeral is set in Anybody 800–900 with tabular figures; no score is ever set in body or mono type, and no label is ever set in Anybody.

**The Mono Is Index Rule.** Fragment Mono appears only on gel codes, measurements, counts, state chips, outline button labels and footnotes; sentences are always Hanken Grotesk.

## Layout

- **Top bar.** Sticky 66px bar (`--topbar-h`) in three columns — brand fan + wordmark, SING / SONGS / PROGRESS tabs, local badge + mic chip + settings — with 0 22px padding and a 1px `shell-line` rule. At ≤900px it compresses to 60px; at ≤720px it reflows into two rows (brand/tools, then a full-width tab row) at 96px and the local badge hides.
- **Desk (Sing view).** Three columns `344px minmax(0, 1fr) 376px` with 18px gap and 18px 22px 20px padding, locked to `calc(100dvh - var(--topbar-h))` so the Songbook, Stage and Scorecard share one screen; only the Songbook list and Scorecard column scroll internally. At ≤1360px the columns step to 312 / 1fr / 350 with 14px gap; at ≤1180px the desk becomes a two-column grid (`300px 1fr`) with a sticky Songbook and the Scorecard beneath the Stage; at ≤900px it stacks Stage → Songbook → Scorecard in one column.
- **Stage column.** A black-framed `.stage-wrap` (1px `shell-line`, 4px radius) holding the gel stage, the control band (singer, key, guide, record: `minmax(104px, 150px) auto minmax(120px, 1fr) auto` on `shell-raised`, folding to two columns by container query when the stage is under 620px) and the Gel Strip on `shell` ground. The stage body pins genre, title, tagline and facts to the foot so the gel field reads as open swatch space above.
- **Peek layouts.** Library pads 30px 32px 60px at max 1440px wide, with a 3-column card grid (18px gap, cards ≥318px; 2 columns ≤1180px, 1 column ≤900px). Progress centres a 1180px paper sheet at 26px 22px 60px; a 4-column stat row sits over a `1.45fr 1fr` two-column body. The result overlay is fixed and scrolls, centring a 1180px sheet with 32px 36px 28px padding inside 26px 22px 60px.
- **Performance view.** A fixed full-viewport gel sheet: 3-column top bar (id, clock, actions), black lane plate (`#stageLane` at `clamp(150px, 21vh, 300px)` tall), left-aligned lyric stack, and a 3-column foot (`290px 1fr 380px`) holding the live score plate, section-marked progress track and four live metrics. At ≤900px the metrics hide and the foot stacks.
- **Overlays.** The settings drawer is fixed right at `min(410px, 100vw)` on `shell-raised`; the import dialog is a paper `<dialog>` at `min(560px, 100vw - 28px)`; the toast sits bottom-centre at `min(460px, 100vw - 32px)`.
- **Spacing rhythm.** 3px tab gaps, 5–10px control gaps, 12–14px sheet padding, 18px column gaps, 22–32px view padding, 30–60px page feet.
- **Breakpoints.** 1600px widens the desk and stage title and zooms the performance top bar, foot and lane legend to 1.4 for TV viewing; a height under 800px hides the book note and the stage ghost; 1360px tightens desk columns; 1180px folds to two columns and one-column result mid; 900px stacks the desk, hides the stage ghost and local badge, makes the Gel Strip scroll horizontally; 720px reflows the top bar and makes stage actions full-width; 560px drops to 2×2 stage facts and hides the ledger's Key column.

## Elevation & Depth

The room is flat; paper and gel sit on it as physical sheets. Shadows are soft, black, and always offset downward with a negative spread so paper looks lifted rather than haloed. Depth inside a sheet comes from ruled 1px/1.5px ink lines, tonal paper-deep tracks and the black pitch-lane plates inset into paper — never from nested cards.

### Shadow Vocabulary
- **Paper resting** (`0 1px 0 rgba(255, 255, 255, 0.32) inset, 0 22px 44px -26px rgba(0, 0, 0, 0.9)`): `.sheet` Songbook, Scorecard and Progress sheets.
- **Stage frame** (`0 30px 60px -40px rgba(0, 0, 0, 1)`): `.stage-wrap` on the desk.
- **Result sheet** (`0 30px 60px -20px rgba(0, 0, 0, 0.85)`): the printed Scorecard over the `rgba(5, 5, 6, 0.92)` backdrop.
- **Lane plate** (`0 20px 44px -30px rgba(0, 0, 0, 0.95)` live; `0 10px 22px -16px rgba(0, 0, 0, 0.9)` mini): black pitch-lane plates on gel and paper.
- **Drawer** (`-30px 0 60px -30px #000`): settings drawer over the blurred scrim (`rgba(5, 5, 6, 0.6)`, 2px backdrop blur).
- **Start button** (`0 8px 18px -10px rgba(11, 11, 12, 0.8)`, hover `0 12px 24px -12px rgba(11, 11, 12, 0.9)`): black `Start singing` on gel, 1px lift on hover.
- **Selected gel tab** (`0 -8px 16px -10px rgba(0, 0, 0, 0.8)`): the un-dimmed tab lifted 7px out of the strip.
- **Toast** (`0 18px 34px -16px rgba(0, 0, 0, 0.8)`): floating chalk pill on black.
- **Stamp** (`0 2px 0 rgba(23, 20, 15, 0.25)`): the 2.5px-inked gel stamp, rotated -2.4deg.

**The Paper On Black Rule.** Only paper sheets, lane plates, the drawer, the toast and the stamp cast shadows; controls inside a sheet stay flat and separate with borders and hairlines.

## Shapes

- **Corners.** Paper sheets and result sheet 3px; stage frame 4px; every button, input, chip, tab, tile and lane plate 2px; the mic chip and icon buttons 2px; the toggle track 11px and its knob a 50% circle. Nothing else is rounded.
- **Cut corners.** One top corner is snipped at 45° as the swatch-book/ticket cut: paper sheets and the result sheet cut 19px (drawn as a 19px black triangle over the top-right corner); library cards cut 18px; Gel Strip tabs cut 9px; active nav tabs cut 8px (9px at ≤720px); small open-mic and best chips cut 5–6px. The stage carries an 18px black notch in its top-right via a 225° gradient.
- **Paper material.** Sheet ground is `#f3eee2` with a 4px repeating vertical ink stripe at 1.6% opacity plus a 3px-grid dot grain (0.5px dots, multiply, 35–40% layer opacity). The result sheet repeats it at 35% grain and a 2px ink top rule.
- **Gel material.** Flat gel fill plus a soft-light bloom layer (white 40% radial from top-right, ink 16–20% radial from bottom-left) and a 3px-grid ink dot grain at 16–22%. The stage holds a giant 9% ink gel-code ghost (`clamp(5.4rem, 9.6vw, 9.4rem)`, Anybody 900) behind the title, hidden ≤900px.
- **Ruled forms.** 1.5px `paper-ink` rules close sheet heads, stage heads/facts, result hero/mid/foot and progress sections; 2px closes the result top and footer. Rows inside forms use 1px `paper-line` or `rgba(11, 11, 12, 0.28)` dividers, never boxes.
- **Pitch lane.** Black `#0b0b0c` plate: gel bars/dots for expected notes, chalk for actual voice, amber for the ±45-cent window, chalk/ink grid and note labels in Fragment Mono.

## Components

**Top bar and tabs.** 66px black bar with the swatch-fan SVG mark (42×40, rotates -7° and scales 1.04 on hover), `BELTER` in Anybody 800 21px, and a mono sub-line `Karaoke that scores the singer`. Tabs are mono uppercase chips, 11px or larger, with 9px 20px 8px padding; hover fills `shell-high`; the active tab becomes a paper ticket with a cut top-right corner and a 4px gel focus dot. The right cluster holds the `On device` badge (1px `shell-line-strong`, lime lock glyph), the mic chip (`data-state` off/ready/live/denied → chalk / chalk / lime / rose border and text) and a 36px settings icon button.

**Paper sheet (signature).** `.sheet` is the shared substrate for Songbook, Scorecard, Progress and the result: paper fill, grain, cut corner, 3px radius, `--shadow-sheet`, 18px 18px 14px padding. Its head pairs an Anybody 800 uppercase title with mono meta over a 1.5px ink rule.

**Songbook.** Search field (1px `paper-line`, 2px radius, 13px Hanken Grotesk, darkens border and brightens fill on focus-within), filter chips (`All / Pop / Slow / Rock / Dance`, 11px mono, pressed chip inverts to ink fill), then six rows of 46px gel swatch + title + `artist · duration` meta in 12.5px Hanken Grotesk + mono best score, each row ruled 1px; the current row is tinted by its gel at 0.16 alpha with a 2px gel bar. The column scrolls internally on the desk and closes with a mono book note.

**Stage (signature).** The whole centre column is one gel field — `--gel` painted on the root from the queued song — with an ink top line (`Gel 01 · R38 Rose Gold` / best score), a mono genre-and-tempo line, the monumental Anybody 900 title, artist, tagline, a 4-cell facts ledger (`Duration / Tempo / Key / Range`, tabular Anybody 800 values over mono labels) and two actions: a black `Start singing` button with a gel dot and a mono-outline `Listen through` button. The selected gel tab lifts 7px and drops its dim filter; all six tabs share one row under the stage on black.

**Control band.** `shell-raised` strip under the stage: the Singing picker (28px select on black; `+ New singer…` swaps it for a name field), key transpose stepper (`−` / `A minor` / `+`, 28px square buttons around an 82px readout) with a mono range hint, guide range slider (3px track filled in gel with a 13px paper thumb), and a record toggle (36×20px pill, gel when on, 16px knob travel).

**Gel Strip (signature).** Six equal gel tabs in a 6-column grid (5px gap, min-height 66px, cut top-right corner) showing the gel code (`R38`) and one-word name (`Rose Gold`) in ink. Unselected tabs are dimmed (`saturate(0.9) brightness(0.86)`) and sit flush; the selected tab clears the filter, lifts 7px and casts an upward shadow. It is the app's primary song switch — arrow keys move selection, and it scrolls horizontally at ≤900px.

**Scorecard column.** A paper sheet stacking: a black mini pitch-lane plate (`drawLane` preview, 104px tall, mono captions); four weighted signal rows (Pitch 45%, Timing 20%, Control 20%, Presence 15%) with a 7px `paper-deep` track, an ink fill (pitch in `--gel`) and an Anybody 800 value, closing on an explanatory note; the mic check block (1.5px top rule, 14px meter with 55% target tick filled in `--gel`, mono state and a one-line pitch readout); and the last-take summary (38px score, gel grade chip, 12px grade label, best line and `Open scorecard` action).

**Library cards.** Full-gel cards in a 3-column grid (min-height 318px, cut corner, soft-light bloom) with mono gel code and best top line, bottom-anchored Anybody 900 title, artist, 40ch tagline, a ruled mono facts row and two actions: a black `Sing this` button with gel text and an outlined `Listen` button. Open-mic imports live below in a `shell-raised` panel with paper `Bring your own lyrics` button and per-import rows (30px cut gel chip, title, mono meta, Sing / Remove mono buttons).

**Performance view (signature).** Fixed full-viewport gel sheet. Top bar: mono `R38 · MIDNIGHT RADIO` + mode line, centre clock (`Section · 0:42 / 1:34`), right actions (`Skip intro`, `Pause` with `aria-pressed`, black `End take`), mono pills. Middle: the black live pitch-lane plate with inline mono legend, then the lyric stack — previous line, giant current line with word-by-word lighting, next line. Foot: live score plate (`Live score` label over a tabular Anybody 900 score and sub-note), progress track with section ticks and 11px section labels, and four live metrics (`Pitch`, `Timing`, `Control`, `Presence`). A giant pulsing count-in numeral overlays the first seconds.

**Pause panel.** A `shell-raised` card (`min(480px, 100%)`, 26px padding) centred over the dimmed gel, with Music and Guide sliders, a full-width gel `Resume` button holding focus, and paper-outline `Start over` and `End take`. The stage behind it is inert.

**The record.** A black vinyl disk with a gel label (`.disk`) turns once every 9s behind the room, at the top right of the stage, and behind the live take. It is solid only where no ink text crosses it; under lyrics, on phones and on short screens it drops to a 12% watermark. YouTube videos sit on it in grayscale, multiplied onto the gel so they print in ink and one light.

**Result sheet (signature).** Paper sheet that slides up over a near-black backdrop. Top: mono kicker (`Scorecard · Take 01`), Anybody 900 song title, sub line, a `Sung by` picker, and actions (`Sing it again`, `Back to the desk`). Hero: a rotated -2.4° grade stamp — gel fill, 2.5px ink border, mono `Belter grade` (or `No grade` / `Not a take`), 74px grade letter and grade name — beside the huge tabular score /100 with best-or-partial note and coach note, and a 2×2 quick-stat grid (`Clean notes`, `Missed`, `Longest run`, `In tune`) divided by a 1px left rule. Mid: full result pitch lane (176px, legend `Expected melody / You, off pitch / You, in tune`) beside four weighted signal bars. Lines: two-column 36-row grid, each row `index · lyric · 5px score bar · score · mark` where marks are a gel square (perfect), half-filled square (good) or hatched square (missed). A line under the coach note names any achievement the take unlocked. Foot: mono footnote and `Play your take` / `Save recording` / `Print` / `Delete take` actions (delete arms on first tap). Pickers and actions never crowd the print: the whole sheet fits one page. Unscored open-mic results swap the line grid for four monitor readouts (`Presence`, `Steadiness`, `Longest hold`, `Range`).

**Progress sheet.** Paper sheet headed `Stage record / Every take counts` with an inline lede, a 4-cell stat ledger (takes, scored, best, in tune), a two-column body: House records rows (26px cut gel chip, title, who holds it, Anybody 900 score, bordered grade tile, dashed when empty), The bill (singers ranked by records held, with full takes and average) and achievement tags (ink border and gel tint when earned, 12px SVG check mark), then a scrollable ledger table of every take (singer, date and `ended early` under the song title) with mono headers, tabular cells, score and grade, `Open` and `Again` mono buttons.

**Drawer, dialog and toast.** The settings drawer (`410px`) is a full-height raised-black sheet with mono kicker, Anybody 800 title, 11px mono field labels, 13.5px inputs on black, range rows with outputs, toggles, plain-language help lines, `Export backup` / `Restore backup`, and a destructive `Reset everything` that arms on first tap (`Tap again to erase`). The import `<dialog>` is a paper sheet with the same ruled head, underline-free inputs on `rgba(255,255,255,0.4)`, mono help and a `Save to open mic` ink button. The toast is a 13px chalk pill pinned bottom-centre; `data-tone="warn"` turns it rose.

## Do's and Don'ts

### Do:
- Do paint the queued song's gel onto `--gel` at the root and read every accent from it; keep exactly one gel per surface.
- Do keep ink-black type and ink rules on gel fields, and warm paper for every keepable artefact (Songbook, Scorecard, Progress, import).
- Do cut one top corner on ticket-like artefacts (19px sheets, 18px library cards, 9px gel tabs, 8px active tabs) and keep everything else at 2–4px radius.
- Do set scores, grades, clocks and stats in Anybody 800–900 with `font-variant-numeric: tabular-nums`, and labels in Fragment Mono 400 uppercase.
- Do organize paper with 1.5px ink rules, 1px `paper-line` rows and tonal `paper-deep` tracks rather than nested cards.
- Do show the singer's evidence: expected gel melody and chalk voice share the black pitch lane, and the Scorecard prints line-by-line scores.
- Do obey the scoring truth on the sheet: open-mic and listen-through takes show `No grade` / `Not a take`, never an invented score.
- Do honour `prefers-reduced-motion` by dropping the gel-tab lift, stamp rotation and count-in pulse, and keep focus rings chalk-on-ink with a 4px dark halo.

### Don't:
- Don't introduce a third material, a dark-mode paper swap, or a purple/magenta nightclub palette.
- Don't put the performance view on a black nightclub field; it stays a bright gel sheet with ink lyrics and a black lane plate.
- Don't set white text on gels, gradient-fill text, or glass/neon effects beyond the 2px scrim blur.
- Don't stack boxed cards inside the paper sheets; use ledger columns, ruled rows and tonal tracks.
- Don't use Fragment Mono for prose or Anybody for micro-labels; don't set numerals without tabular figures.
- Don't add hard offset shadows, bevels or embossed metal to dark controls; shadows belong to paper, lane plates, the drawer, the toast and the stamp.
- Don't let synthetic demo takes, listen-through sessions, partial takes or open-mic imports write personal bests or claim a grade they did not earn.
