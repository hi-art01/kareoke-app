export const GELS = [
  { id: 'rose', code: 'R38', name: 'Rose Gold', hex: '#FF5F7E' },
  { id: 'tangerine', code: 'L735', name: 'Tangerine', hex: '#FF8A3A' },
  { id: 'sky', code: 'L201', name: 'Blue Hour', hex: '#7FA9FF' },
  { id: 'lime', code: 'R388', name: 'Acid Lime', hex: '#C8F24E' },
  { id: 'amber', code: 'R15', name: 'Amber', hex: '#FFC53D' },
  { id: 'teal', code: 'L164', name: 'Sea Glass', hex: '#2ED9C3' },
];

export const GEL_BY_ID = Object.fromEntries(GELS.map((gel) => [gel.id, gel]));

export const KEY_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
};

export function scaleSemitone(degree, mode) {
  const scale = SCALES[mode] || SCALES.major;
  const octave = Math.floor(degree / 7);
  const step = ((degree % 7) + 7) % 7;
  return octave * 12 + scale[step];
}

export function keyLabelFor(song, transpose = 0) {
  const pc = ((song.keyPc + transpose) % 12 + 12) % 12;
  return `${KEY_NAMES[pc]} ${song.keyMode}`;
}

export function transposeRange(song, transpose) {
  if (!song.notes.length) return '';
  let low = Infinity;
  let high = -Infinity;
  for (const note of song.notes) {
    low = Math.min(low, note.midi + transpose);
    high = Math.max(high, note.midi + transpose);
  }
  const lo = Math.round(low);
  const hi = Math.round(high);
  return `${KEY_NAMES[((lo % 12) + 12) % 12]}${Math.floor(lo / 12) - 1}–${KEY_NAMES[((hi % 12) + 12) % 12]}${Math.floor(hi / 12) - 1}`;
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function wordsForLine(text, startTime, endTime) {
  const tokens = text.trim().split(/\s+/);
  const weights = tokens.map((token) => Math.max(2, token.replace(/[^A-Za-z0-9’']/g, '').length));
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  const span = Math.max(0.1, endTime - startTime);
  let cursor = startTime;
  return tokens.map((token, index) => {
    const duration = (weights[index] / total) * span;
    const word = { text: token, start: cursor, end: cursor + duration };
    cursor += duration;
    return word;
  });
}

function buildSong(def) {
  const beatSec = 60 / def.bpm;
  const barSec = beatSec * 4;
  const lines = [];
  const notes = [];
  const sections = [];
  let barCursor = def.introBars ?? 4;
  let lineIndex = 0;

  const intro = { id: 'intro', name: 'Intro', type: 'intro', startBar: 0, bars: def.introBars ?? 4, start: 0, end: barCursor * barSec };
  sections.push(intro);

  for (const section of def.sections) {
    const sectionStartBar = barCursor;
    const phraseSet = def.phrases[section.phrases];
    const order = section.phraseOrder || (section.lines.length === 8 ? [0, 1, 0, 2, 0, 1, 3, 2] : section.lines.map((_, index) => index % phraseSet.length));
    const builtLineIndices = [];
    section.lines.forEach((text, i) => {
      const bar = barCursor + i;
      const lineStart = bar * 4 * beatSec;
      const lineEnd = lineStart + barSec;
      const phrase = phraseSet[order[i % order.length] % phraseSet.length];
      const firstNoteStart = lineStart + phrase[0][0] * beatSec;
      const last = phrase[phrase.length - 1];
      const lastNoteEnd = lineStart + (last[0] + last[1]) * beatSec;
      const line = {
        index: lineIndex,
        text,
        section: section.type,
        sectionName: section.name,
        bar,
        start: lineStart,
        end: lineEnd,
        notes: [],
        words: wordsForLine(text, firstNoteStart, lastNoteEnd),
      };
      phrase.forEach(([beat, length, degree], noteNumber) => {
        const note = {
          start: lineStart + beat * beatSec,
          end: lineStart + (beat + length) * beatSec,
          midi: def.melodyBase + scaleSemitone(degree, def.keyMode),
          degree,
          lineIndex,
          lineBar: bar,
          noteInLine: noteNumber,
        };
        line.notes.push(note);
        notes.push(note);
      });
      lines.push(line);
      builtLineIndices.push(lineIndex);
      lineIndex += 1;
    });
    sections.push({
      id: section.id,
      name: section.name,
      type: section.type,
      startBar: sectionStartBar,
      bars: section.lines.length,
      start: sectionStartBar * barSec,
      end: (sectionStartBar + section.lines.length) * barSec,
      lineIndices: builtLineIndices,
    });
    barCursor += section.lines.length;
  }

  const outroBars = def.outroBars ?? 4;
  sections.push({
    id: 'outro',
    name: 'Outro',
    type: 'outro',
    startBar: barCursor,
    bars: outroBars,
    start: barCursor * barSec,
    end: (barCursor + outroBars) * barSec,
  });
  barCursor += outroBars;

  const totalBars = barCursor;
  const duration = totalBars * barSec;
  const song = {
    ...def,
    custom: false,
    lines,
    notes,
    sections,
    totalBars,
    duration,
    beatSec,
    barSec,
    lineCount: lines.length,
  };
  song.gel = GEL_BY_ID[def.gelId];
  return song;
}

const SONG_DEFS = [
  {
    id: 'midnight-radio',
    title: 'Midnight Radio',
    artist: 'Nova Vale',
    genre: 'Synth Pop',
    category: 'Pop',
    gelId: 'rose',
    bpm: 112,
    keyPc: 9,
    keyMode: 'minor',
    melodyBase: 57,
    difficulty: 'Easy',
    difficultyLevel: 1,
    tagline: 'Windows down, city lights, chorus up.',
    description: 'A bright synth-pop drive through empty streets. Steady eighth-note pulse and a chorus that sits comfortably in the middle of your range.',
    introBars: 4,
    outroBars: 4,
    chords: [[0, 'm'], [8, 'M'], [3, 'M'], [10, 'M']],
    phrases: {
      verse: [
        [[0, 0.5, 0], [0.5, 0.5, 0], [1, 0.5, 2], [1.5, 0.5, 2], [2, 0.75, 4], [2.75, 0.25, 4], [3, 0.5, 2], [3.5, 0.5, 1]],
        [[0, 0.5, 2], [0.5, 0.5, 2], [1, 0.5, 1], [1.5, 0.5, 0], [2, 0.5, 1], [2.5, 0.5, 2], [3, 0.5, 4], [3.5, 0.5, 4]],
        [[0, 0.75, 4], [0.75, 0.25, 4], [1, 0.5, 3], [1.5, 0.5, 2], [2, 0.5, 2], [2.5, 0.5, 1], [3, 1, 0]],
        [[0, 0.5, 2], [0.5, 0.5, 4], [1, 0.5, 4], [1.5, 0.5, 3], [2, 0.5, 2], [2.5, 0.5, 1], [3, 0.5, 2], [3.5, 0.5, 0]],
      ],
      chorus: [
        [[0, 0.5, 4], [0.5, 0.5, 4], [1, 0.75, 5], [1.75, 0.25, 5], [2, 0.5, 7], [2.5, 0.5, 5], [3, 0.5, 4], [3.5, 0.5, 4]],
        [[0, 0.5, 4], [0.5, 0.5, 3], [1, 0.5, 2], [1.5, 0.5, 3], [2, 0.75, 4], [2.75, 0.25, 4], [3, 0.5, 2], [3.5, 0.5, 1]],
        [[0, 0.5, 5], [0.5, 0.5, 5], [1, 0.5, 7], [1.5, 0.5, 7], [2, 0.75, 8], [2.75, 0.25, 7], [3, 0.5, 5], [3.5, 0.5, 4]],
        [[0, 0.5, 4], [0.5, 0.5, 5], [1, 0.5, 4], [1.5, 0.5, 2], [2, 0.75, 1], [2.75, 0.25, 2], [3, 1, 0]],
      ],
      bridge: [
        [[0, 1, 2], [1, 1, 4], [2, 1.5, 5], [3.5, 0.5, 4]],
        [[0, 1, 3], [1, 1, 2], [2, 1.5, 4], [3.5, 0.5, 2]],
        [[0, 1, 4], [1, 1, 5], [2, 1.5, 7], [3.5, 0.5, 5]],
        [[0, 1, 4], [1, 1, 2], [2, 1.5, 1], [3.5, 0.5, 0]],
      ],
    },
    sections: [
      {
        id: 'verse1',
        name: 'Verse 1',
        type: 'verse',
        phrases: 'verse',
        phraseOrder: [0, 1, 0, 2, 0, 1, 3, 2],
        lines: [
          'Streetlights blur in a dash of gold',
          'Your hand on the dial, letting go',
          'Every station fades to dust',
          'Till the speakers catch the two of us',
          'City humming in a minor key',
          'Windows down, we’re finally free',
          'Turn it up and drown the noise',
          'Two lost kids with a favorite voice',
        ],
      },
      {
        id: 'chorus1',
        name: 'Chorus',
        type: 'chorus',
        phrases: 'chorus',
        phraseOrder: [0, 1, 0, 2, 0, 1, 2, 3],
        lines: [
          'Midnight radio, play it loud',
          'We’re the signal through the crowd',
          'Static dancing in the air',
          'Turn the dial, I’ll meet you there',
          'Midnight radio, don’t let go',
          'Every word is all we know',
          'Light the sky in neon gold',
          'Sing it back until we’re old',
        ],
      },
      {
        id: 'verse2',
        name: 'Verse 2',
        type: 'verse',
        phrases: 'verse',
        phraseOrder: [0, 1, 0, 2, 0, 1, 3, 2],
        lines: [
          'Dashboard glowing, quarter past two',
          'The whole town’s asleep, it’s only you',
          'Cracked old speakers, sweet and low',
          'Singing louder than the radio',
          'Take the long way, miss the turn',
          'There’s a lesson that we’ll never learn',
          'Hold that chorus in the dark',
          'Every beat a little spark',
        ],
      },
      {
        id: 'bridge',
        name: 'Bridge',
        type: 'bridge',
        phrases: 'bridge',
        lines: [
          'If the morning comes too soon',
          'We’ll keep dancing with the moon',
          'One more chorus, one more mile',
          'Stay right here a little while',
        ],
      },
      {
        id: 'chorus2',
        name: 'Final Chorus',
        type: 'chorus',
        phrases: 'chorus',
        phraseOrder: [0, 1, 0, 2, 0, 1, 2, 3],
        lines: [
          'Midnight radio, play it loud',
          'We’re the signal through the crowd',
          'Static dancing in the air',
          'Turn the dial, I’ll meet you there',
          'Midnight radio, don’t let go',
          'Every word is all we know',
          'Light the sky in neon gold',
          'Sing it back until we’re old',
        ],
      },
    ],
    arrangement: {
      style: 'synthpop',
      chordStyle: 'stab',
      chordHits: [[0, 0.42, 0.72], [1.5, 0.35, 0.64], [2.5, 0.42, 0.72], [3.5, 0.3, 0.6]],
      pad: true,
      padLevel: 0.22,
      bassPattern: 'R-R-R-R-R-R-R-RO',
      arp: { type: 'pluck', pattern: '0.2.1.3.2.4.3.2.' },
      arpLevel: 0.26,
      chordLevel: 0.42,
      groove: 0,
    },
  },
  {
    id: 'peach-soda-sunset',
    title: 'Peach Soda Sunset',
    artist: 'The Lemon Twins',
    genre: 'Indie Pop',
    category: 'Pop',
    gelId: 'tangerine',
    bpm: 104,
    keyPc: 7,
    keyMode: 'major',
    melodyBase: 55,
    difficulty: 'Easy',
    difficultyLevel: 1,
    tagline: 'Salt air, bike bells and a chorus that fizzes.',
    description: 'A hand-clapped indie-pop postcard from the boardwalk. Bouncy plucks, an easy-going beat and plenty of room to smile through the high notes.',
    introBars: 4,
    outroBars: 4,
    chords: [[0, 'M'], [7, 'M'], [9, 'm'], [5, 'M']],
    phrases: {
      verse: [
        [[0, 0.5, 0], [0.5, 0.5, 2], [1, 0.5, 4], [1.5, 0.5, 4], [2, 0.5, 5], [2.5, 0.5, 4], [3, 0.75, 2], [3.75, 0.25, 2]],
        [[0, 0.5, 4], [0.5, 0.5, 4], [1, 0.5, 2], [1.5, 0.5, 4], [2, 0.5, 5], [2.5, 0.5, 7], [3, 0.75, 5], [3.75, 0.25, 4]],
        [[0, 0.5, 7], [0.5, 0.5, 7], [1, 0.5, 5], [1.5, 0.5, 4], [2, 0.5, 2], [2.5, 0.5, 4], [3, 1, 0]],
        [[0, 0.5, 4], [0.5, 0.5, 5], [1, 0.5, 4], [1.5, 0.5, 2], [2, 0.5, 4], [2.5, 0.5, 5], [3, 0.5, 7], [3.5, 0.5, 4]],
      ],
      chorus: [
        [[0, 0.5, 7], [0.5, 0.5, 7], [1, 0.5, 9], [1.5, 0.5, 7], [2, 0.75, 7], [2.75, 0.25, 9], [3, 0.5, 11], [3.5, 0.5, 9]],
        [[0, 0.5, 9], [0.5, 0.5, 9], [1, 0.5, 7], [1.5, 0.5, 5], [2, 0.75, 7], [2.75, 0.25, 7], [3, 0.5, 4], [3.5, 0.5, 5]],
        [[0, 0.5, 7], [0.5, 0.5, 9], [1, 0.5, 11], [1.5, 0.5, 11], [2, 0.75, 12], [2.75, 0.25, 11], [3, 0.5, 9], [3.5, 0.5, 7]],
        [[0, 0.5, 9], [0.5, 0.5, 7], [1, 0.5, 5], [1.5, 0.5, 4], [2, 0.75, 5], [2.75, 0.25, 4], [3, 1, 0]],
      ],
      bridge: [
        [[0, 0.75, 4], [0.75, 0.25, 4], [1, 0.5, 5], [1.5, 0.5, 7], [2, 1, 9], [3, 0.5, 7], [3.5, 0.5, 5]],
        [[0, 0.75, 4], [0.75, 0.25, 4], [1, 0.5, 5], [1.5, 0.5, 7], [2, 1, 5], [3, 0.5, 4], [3.5, 0.5, 2]],
        [[0, 0.75, 7], [0.75, 0.25, 7], [1, 0.5, 9], [1.5, 0.5, 11], [2, 1, 12], [3, 0.5, 11], [3.5, 0.5, 9]],
        [[0, 0.75, 9], [0.75, 0.25, 9], [1, 0.5, 7], [1.5, 0.5, 5], [2, 1, 4], [3, 0.5, 5], [3.5, 0.5, 7]],
      ],
    },
    sections: [
      {
        id: 'verse1',
        name: 'Verse 1',
        type: 'verse',
        phrases: 'verse',
        phraseOrder: [0, 1, 0, 2, 0, 1, 3, 2],
        lines: [
          'Bike bells ringing down the boardwalk',
          'Salt air sticking to our skin',
          'Paper cups and cherry lip gloss',
          'Summer’s telling us to begin',
          'Ferris wheel is spinning slower',
          'You just laugh and grab my hand',
          'Polaroid against the golden hour',
          'Nothing here we have to plan',
        ],
      },
      {
        id: 'chorus1',
        name: 'Chorus',
        type: 'chorus',
        phrases: 'chorus',
        phraseOrder: [0, 1, 0, 2, 0, 1, 2, 3],
        lines: [
          'Peach soda sunset, fizzing in the light',
          'Stay with me till the stars come out tonight',
          'Every little worry melts away like ice',
          'Peach soda sunset, paradise',
          'La-la-la, sing it to the sky',
          'La-la-la, you and I',
          'Peach soda sunset, hold on tight',
          'Everything is golden tonight',
        ],
      },
      {
        id: 'verse2',
        name: 'Verse 2',
        type: 'verse',
        phrases: 'verse',
        phraseOrder: [0, 1, 0, 2, 0, 1, 3, 2],
        lines: [
          'Flip-flops tapping on the pavement',
          'Neon signs are coming on',
          'You draw hearts in condensation',
          'On a cup that’s almost gone',
          'Seagulls stealing all our french fries',
          'Laughing till we can’t breathe',
          'Borrowed sweaters when the wind sighs',
          'This is where I want to be',
        ],
      },
      {
        id: 'bridge',
        name: 'Bridge',
        type: 'bridge',
        phrases: 'bridge',
        lines: [
          'Let the daylight linger longer',
          'Let the tide forget to leave',
          'Every second tastes like summer',
          'Every summer’s make-believe',
        ],
      },
      {
        id: 'chorus2',
        name: 'Final Chorus',
        type: 'chorus',
        phrases: 'chorus',
        phraseOrder: [0, 1, 0, 2, 0, 1, 2, 3],
        lines: [
          'Peach soda sunset, fizzing in the light',
          'Stay with me till the stars come out tonight',
          'Every little worry melts away like ice',
          'Peach soda sunset, paradise',
          'La-la-la, sing it to the sky',
          'La-la-la, you and I',
          'Peach soda sunset, hold on tight',
          'Everything is golden tonight',
        ],
      },
    ],
    arrangement: {
      style: 'indie',
      chordStyle: 'pluck',
      chordHits: [[0, 0.8, 0.78], [1.5, 0.55, 0.62], [2.5, 0.75, 0.72]],
      bassPattern: 'R---R---R-R-R-O-',
      arp: { type: 'pluck', pattern: '0.2.3.2.1.2.3.2.' },
      arpLevel: 0.2,
      chordLevel: 0.62,
      groove: 0.06,
    },
  },
  {
    id: 'paper-moons',
    title: 'Paper Moons',
    artist: 'Ivy & Orbit',
    genre: 'Dream Pop',
    category: 'Slow',
    gelId: 'sky',
    bpm: 82,
    keyPc: 2,
    keyMode: 'major',
    melodyBase: 50,
    difficulty: 'Medium',
    difficultyLevel: 2,
    tagline: 'A slow dance with the lights turned low.',
    description: 'A floating dream-pop ballad built for long, steady notes. The phrases sit low and warm, so use the key stepper if you want the melody higher.',
    introBars: 4,
    outroBars: 4,
    chords: [[0, 'M'], [9, 'm'], [5, 'M'], [7, 'M']],
    phrases: {
      verse: [
        [[0, 1, 0], [1, 1, 2], [2, 1.5, 4], [3.5, 0.5, 4]],
        [[0, 1, 4], [1, 1, 2], [2, 1.5, 1], [3.5, 0.5, 2]],
        [[0, 1, 2], [1, 1, 4], [2, 1.5, 5], [3.5, 0.5, 4]],
        [[0, 1, 4], [1, 0.5, 5], [1.5, 0.5, 4], [2, 1.5, 2], [3.5, 0.5, 0]],
      ],
      chorus: [
        [[0, 1.5, 7], [1.5, 0.5, 9], [2, 1, 7], [3, 1, 4]],
        [[0, 1.5, 9], [1.5, 0.5, 7], [2, 1, 5], [3, 1, 4]],
        [[0, 1, 7], [1, 1, 9], [2, 1.5, 11], [3.5, 0.5, 9]],
        [[0, 1.5, 7], [1.5, 0.5, 5], [2, 1, 4], [3, 0.5, 2], [3.5, 0.5, 4]],
      ],
      bridge: [
        [[0, 1, 2], [1, 1, 2], [2, 1.5, 4], [3.5, 0.5, 2]],
        [[0, 1, 1], [1, 1, 2], [2, 1.5, 4], [3.5, 0.5, 4]],
        [[0, 1, 5], [1, 1, 4], [2, 1.5, 7], [3.5, 0.5, 5]],
        [[0, 1, 4], [1, 1, 2], [2, 1.5, 2], [3.5, 0.5, 0]],
      ],
    },
    sections: [
      {
        id: 'verse1',
        name: 'Verse 1',
        type: 'verse',
        phrases: 'verse',
        phraseOrder: [0, 1, 0, 2, 0, 1, 3, 2],
        lines: [
          'Paper moons above your bed',
          'Spinning slow on borrowed thread',
          'Every shadow learns your name',
          'Soft as candlelight and rain',
          'Tell me where the evening goes',
          'When the city’s sleeping close',
          'I could stay inside this room',
          'Folding stars out of the blue',
        ],
      },
      {
        id: 'chorus1',
        name: 'Chorus',
        type: 'chorus',
        phrases: 'chorus',
        phraseOrder: [0, 1, 0, 2, 0, 1, 2, 3],
        lines: [
          'Hang a paper moon for me',
          'Put it somewhere I can see',
          'When the morning steals the sky',
          'Leave a little light on high',
          'Hang a paper moon for two',
          'Let the quiet pull us through',
          'If the daylight gets too loud',
          'Keep our paper moon around',
        ],
      },
      {
        id: 'verse2',
        name: 'Verse 2',
        type: 'verse',
        phrases: 'verse',
        phraseOrder: [0, 1, 0, 2, 0, 1, 3, 2],
        lines: [
          'Window fogging at the edge',
          'Tiny planets on the ledge',
          'You cut constellations out',
          'Hanging silver all about',
          'Every promise soft and small',
          'Like a shadow on the wall',
          'We don’t need the world to know',
          'Let the little lanterns glow',
        ],
      },
      {
        id: 'bridge',
        name: 'Bridge',
        type: 'bridge',
        phrases: 'bridge',
        lines: [
          'Slow down, let it spin',
          'Let the quiet settle in',
          'Paper moons are all we need',
          'Just your breath and mine to keep',
        ],
      },
      {
        id: 'chorus2',
        name: 'Final Chorus',
        type: 'chorus',
        phrases: 'chorus',
        phraseOrder: [0, 1, 0, 2, 0, 1, 2, 3],
        lines: [
          'Hang a paper moon for me',
          'Put it somewhere I can see',
          'When the morning steals the sky',
          'Leave a little light on high',
          'Hang a paper moon for two',
          'Let the quiet pull us through',
          'If the daylight gets too loud',
          'Keep our paper moon around',
        ],
      },
    ],
    arrangement: {
      style: 'dreampop',
      chordStyle: 'keys',
      chordHits: [[0, 1.3, 0.72], [1.5, 1.0, 0.58], [2.5, 1.2, 0.64]],
      pad: true,
      padLevel: 0.3,
      bassPattern: 'R-------R---O---',
      arp: { type: 'bell', pattern: '3...2...1...2...' },
      arpLevel: 0.3,
      chordLevel: 0.5,
      groove: 0.1,
    },
  },
  {
    id: 'static-hearts',
    title: 'Static Hearts',
    artist: 'Civic Echo',
    genre: 'Alt Rock',
    category: 'Rock',
    gelId: 'lime',
    bpm: 126,
    keyPc: 4,
    keyMode: 'minor',
    melodyBase: 52,
    difficulty: 'Hard',
    difficultyLevel: 3,
    tagline: 'Fast, loud and a little reckless. Leave it all on the stage.',
    description: 'A driving alt-rock sprint with chugging guitars, crash cymbals and a chorus that climbs to the top of the range. Pick a lower key until it feels fearless.',
    introBars: 4,
    outroBars: 4,
    chords: [[0, 'm'], [8, 'M'], [3, 'M'], [10, 'M']],
    phrases: {
      verse: [
        [[0, 0.5, 0], [0.5, 0.5, 0], [1, 0.5, 2], [1.5, 0.5, 2], [2, 0.5, 3], [2.5, 0.5, 2], [3, 0.5, 0], [3.5, 0.5, 2]],
        [[0, 0.5, 3], [0.5, 0.5, 3], [1, 0.5, 2], [1.5, 0.5, 0], [2, 0.5, 2], [2.5, 0.5, 3], [3, 0.5, 5], [3.5, 0.5, 3]],
        [[0, 0.5, 5], [0.5, 0.5, 5], [1, 0.5, 3], [1.5, 0.5, 2], [2, 0.5, 2], [2.5, 0.5, 3], [3, 0.5, 2], [3.5, 0.5, 0]],
        [[0, 0.5, 2], [0.5, 0.5, 3], [1, 0.5, 5], [1.5, 0.5, 5], [2, 0.5, 3], [2.5, 0.5, 2], [3, 1, 0]],
      ],
      chorus: [
        [[0, 0.5, 5], [0.5, 0.5, 5], [1, 0.5, 7], [1.5, 0.5, 7], [2, 0.75, 8], [2.75, 0.25, 7], [3, 0.5, 5], [3.5, 0.5, 5]],
        [[0, 0.5, 7], [0.5, 0.5, 7], [1, 0.5, 5], [1.5, 0.5, 3], [2, 0.75, 5], [2.75, 0.25, 3], [3, 0.5, 2], [3.5, 0.5, 3]],
        [[0, 0.5, 7], [0.5, 0.5, 8], [1, 0.5, 10], [1.5, 0.5, 10], [2, 0.75, 10], [2.75, 0.25, 8], [3, 0.5, 7], [3.5, 0.5, 7]],
        [[0, 0.5, 7], [0.5, 0.5, 8], [1, 0.5, 7], [1.5, 0.5, 5], [2, 2, 0]],
      ],
      bridge: [
        [[0, 1, 5], [1, 1, 5], [2, 1.5, 7], [3.5, 0.5, 5]],
        [[0, 1, 3], [1, 1, 5], [2, 1.5, 7], [3.5, 0.5, 8]],
        [[0, 1, 5], [1, 1, 5], [2, 1.5, 7], [3.5, 0.5, 5]],
        [[0, 1, 8], [1, 1, 7], [2, 1.5, 5], [3.5, 0.5, 7]],
      ],
    },
    sections: [
      {
        id: 'verse1',
        name: 'Verse 1',
        type: 'verse',
        phrases: 'verse',
        phraseOrder: [0, 1, 0, 2, 0, 1, 3, 2],
        lines: [
          'Wires crossing in the rain',
          'Every signal calls your name',
          'Cut the power, feel the spark',
          'Running blind through the dark',
          'You’re the frequency I chase',
          'Breaking through the empty space',
          'Turn the volume to the red',
          'Can’t hear a single word we said',
        ],
      },
      {
        id: 'chorus1',
        name: 'Chorus',
        type: 'chorus',
        phrases: 'chorus',
        phraseOrder: [0, 1, 0, 2, 0, 1, 2, 3],
        lines: [
          'Static hearts, we’re burning bright',
          'Crashing through the neon night',
          'Louder now, let’s lose control',
          'Every spark can make us whole',
          'Static hearts, don’t fade away',
          'Scream it till we feel okay',
          'If the whole world falls apart',
          'We’ll be static hearts',
        ],
      },
      {
        id: 'verse2',
        name: 'Verse 2',
        type: 'verse',
        phrases: 'verse',
        phraseOrder: [0, 1, 0, 2, 0, 1, 3, 2],
        lines: [
          'Torn-up posters on the wall',
          'Midnight voices down the hall',
          'You wrote your name in thunderclouds',
          'Now it’s ringing way too loud',
          'Take my hand, we’ll miss the train',
          'Laughing through the hurricane',
          'Every scar a lightning line',
          'Every beat a lifeline',
        ],
      },
      {
        id: 'bridge',
        name: 'Bridge',
        type: 'bridge',
        phrases: 'bridge',
        lines: [
          'Hold on, hold on',
          'Feel the current come along',
          'Hold on, hold on',
          'Turn the silence into song',
        ],
      },
      {
        id: 'chorus2',
        name: 'Final Chorus',
        type: 'chorus',
        phrases: 'chorus',
        phraseOrder: [0, 1, 0, 2, 0, 1, 2, 3],
        lines: [
          'Static hearts, we’re burning bright',
          'Crashing through the neon night',
          'Louder now, let’s lose control',
          'Every spark can make us whole',
          'Static hearts, don’t fade away',
          'Scream it till we feel okay',
          'If the whole world falls apart',
          'We’ll be static hearts',
        ],
      },
    ],
    arrangement: {
      style: 'rock',
      chordStyle: 'distort',
      chordHits: [[0, 0.9, 0.86], [1.5, 0.45, 0.7], [2, 0.9, 0.82], [3.25, 0.55, 0.72]],
      bassPattern: 'R-R-R-R-R-R-R-R-',
      arp: { type: 'saw', pattern: '0.0.0.0.3.0.0.0.' },
      arpLevel: 0.18,
      chordLevel: 0.5,
      groove: 0,
    },
  },
  {
    id: 'golden-hour-groove',
    title: 'Golden Hour Groove',
    artist: 'Marlowe & The Mood',
    genre: 'Disco Funk',
    category: 'Dance',
    gelId: 'amber',
    bpm: 116,
    keyPc: 5,
    keyMode: 'major',
    melodyBase: 53,
    difficulty: 'Medium',
    difficultyLevel: 2,
    tagline: 'Hands up. Hips loose. Nobody sits this one out.',
    description: 'A four-on-the-floor disco strut with octave bass, string pads and syncopated hooks. The phrases bounce around the beat, so lock in with the kick drum.',
    introBars: 4,
    outroBars: 4,
    chords: [[0, 'M'], [9, 'm'], [5, 'M'], [7, 'M']],
    phrases: {
      verse: [
        [[0, 0.5, 0], [0.5, 0.5, 2], [1, 0.5, 4], [1.5, 0.5, 4], [2, 0.5, 5], [2.5, 0.5, 4], [3, 0.5, 2], [3.5, 0.5, 2]],
        [[0, 0.5, 4], [0.5, 0.5, 4], [1, 0.5, 5], [1.5, 0.5, 4], [2, 0.5, 2], [2.5, 0.5, 2], [3, 0.5, 4], [3.5, 0.5, 4]],
        [[0, 0.5, 5], [0.5, 0.5, 5], [1, 0.5, 7], [1.5, 0.5, 7], [2, 0.5, 5], [2.5, 0.5, 4], [3, 0.5, 2], [3.5, 0.5, 4]],
        [[0, 0.5, 4], [0.5, 0.5, 5], [1, 0.5, 4], [1.5, 0.5, 2], [2, 0.5, 4], [2.5, 0.5, 5], [3, 0.75, 4], [3.75, 0.25, 2]],
      ],
      chorus: [
        [[0, 0.5, 7], [0.5, 0.5, 7], [1, 0.5, 9], [1.5, 0.5, 7], [2, 0.5, 7], [2.5, 0.5, 9], [3, 0.5, 11], [3.5, 0.5, 9]],
        [[0, 0.5, 9], [0.5, 0.5, 9], [1, 0.5, 7], [1.5, 0.5, 5], [2, 0.75, 7], [2.75, 0.25, 7], [3, 0.5, 4], [3.5, 0.5, 5]],
        [[0, 0.5, 9], [0.5, 0.5, 9], [1, 0.5, 11], [1.5, 0.5, 11], [2, 0.5, 12], [2.5, 0.5, 11], [3, 0.5, 9], [3.5, 0.5, 11]],
        [[0, 0.5, 9], [0.5, 0.5, 7], [1, 0.5, 7], [1.5, 0.5, 5], [2, 0.75, 7], [2.75, 0.25, 5], [3, 1, 4]],
      ],
      bridge: [
        [[0, 0.5, 4], [0.5, 0.5, 4], [1, 0.5, 5], [1.5, 0.5, 4], [2, 1, 5], [3, 0.5, 4], [3.5, 0.5, 2]],
        [[0, 0.5, 2], [0.5, 0.5, 2], [1, 0.5, 4], [1.5, 0.5, 2], [2, 1, 4], [3, 0.5, 5], [3.5, 0.5, 4]],
        [[0, 0.5, 4], [0.5, 0.5, 4], [1, 0.5, 5], [1.5, 0.5, 4], [2, 1, 5], [3, 0.5, 7], [3.5, 0.5, 5]],
        [[0, 0.5, 5], [0.5, 0.5, 5], [1, 0.5, 4], [1.5, 0.5, 5], [2, 1, 7], [3, 0.5, 5], [3.5, 0.5, 4]],
      ],
    },
    sections: [
      {
        id: 'verse1',
        name: 'Verse 1',
        type: 'verse',
        phrases: 'verse',
        phraseOrder: [0, 1, 0, 2, 0, 1, 3, 2],
        lines: [
          'Mirrorball is spinning slow',
          'Golden light on the studio',
          'Take my hand, we’re on the floor',
          'Tell the DJ bring us more',
          'Shoes are tapping, hearts are high',
          'Something electric in the night',
          'Don’t you dare turn down the sound',
          'We’re not ready to come down',
        ],
      },
      {
        id: 'chorus1',
        name: 'Chorus',
        type: 'chorus',
        phrases: 'chorus',
        phraseOrder: [0, 1, 0, 2, 0, 1, 2, 3],
        lines: [
          'Golden hour groove, come on and move',
          'Let the rhythm pull you through',
          'Everybody’s got a light to show',
          'Golden hour groove, here we go',
          'Hands up high, don’t let it stop',
          'Dance until the ceiling drops',
          'One more song, one more round',
          'Golden hour groove, don’t shut it down',
        ],
      },
      {
        id: 'verse2',
        name: 'Verse 2',
        type: 'verse',
        phrases: 'verse',
        phraseOrder: [0, 1, 0, 2, 0, 1, 3, 2],
        lines: [
          'Velvet bassline in my chest',
          'Saxophone won’t let me rest',
          'Spin me round and round again',
          'Every stranger feels like a friend',
          'Moonlight waiting in the wings',
          'But the melody still sings',
          'Save the last dance, save the shine',
          'Pour another glass of time',
        ],
      },
      {
        id: 'bridge',
        name: 'Bridge',
        type: 'bridge',
        phrases: 'bridge',
        lines: [
          'Clap your hands now, feel the beat',
          'Shuffle left and shuffle right',
          'Let the rhythm move your feet',
          'Keep on dancing through the night',
        ],
      },
      {
        id: 'chorus2',
        name: 'Final Chorus',
        type: 'chorus',
        phrases: 'chorus',
        phraseOrder: [0, 1, 0, 2, 0, 1, 2, 3],
        lines: [
          'Golden hour groove, come on and move',
          'Let the rhythm pull you through',
          'Everybody’s got a light to show',
          'Golden hour groove, here we go',
          'Hands up high, don’t let it stop',
          'Dance until the ceiling drops',
          'One more song, one more round',
          'Golden hour groove, don’t shut it down',
        ],
      },
    ],
    arrangement: {
      style: 'disco',
      chordStyle: 'funk',
      chordHits: [[0.5, 0.28, 0.68], [1.0, 0.3, 0.78], [1.75, 0.25, 0.62], [2.5, 0.3, 0.74], [3.0, 0.28, 0.68], [3.5, 0.32, 0.78]],
      pad: true,
      padLevel: 0.24,
      bassPattern: 'RORORORORORORORO',
      arp: { type: 'saw', pattern: '0.1.2.3.4.3.2.1.' },
      arpLevel: 0.2,
      chordLevel: 0.43,
      groove: 0.04,
    },
  },
  {
    id: 'tidal',
    title: 'Tidal',
    artist: 'Sora Blue',
    genre: 'City Pop',
    category: 'Slow',
    gelId: 'teal',
    bpm: 94,
    keyPc: 5,
    keyMode: 'major',
    melodyBase: 53,
    difficulty: 'Medium',
    difficultyLevel: 2,
    tagline: 'A midnight coastal drive with the windows down.',
    description: 'Smooth city-pop with electric piano, syncopated bass and soft bell hooks. The laid-back groove rewards patience and clean, connected phrases.',
    introBars: 4,
    outroBars: 4,
    chords: [[0, 'M'], [9, 'm'], [2, 'm'], [7, 'M']],
    phrases: {
      verse: [
        [[0, 0.75, 0], [0.75, 0.25, 2], [1, 0.5, 4], [1.5, 0.75, 5], [2.25, 0.25, 4], [2.5, 0.5, 2], [3, 0.75, 4]],
        [[0, 0.75, 4], [0.75, 0.25, 4], [1, 0.5, 5], [1.5, 0.75, 7], [2.25, 0.25, 5], [2.5, 0.5, 4], [3, 0.75, 2]],
        [[0, 0.5, 2], [0.5, 0.5, 4], [1, 0.5, 5], [1.5, 0.5, 7], [2, 0.5, 5], [2.5, 0.5, 4], [3, 0.75, 2], [3.75, 0.25, 4]],
        [[0, 0.5, 4], [0.5, 0.5, 4], [1, 0.5, 2], [1.5, 0.5, 2], [2, 0.5, 4], [2.5, 0.5, 5], [3, 0.75, 4], [3.75, 0.25, 2]],
      ],
      chorus: [
        [[0, 0.75, 7], [0.75, 0.25, 7], [1, 0.5, 9], [1.5, 0.5, 7], [2, 0.5, 5], [2.5, 0.5, 7], [3, 0.75, 9]],
        [[0, 0.75, 9], [0.75, 0.25, 9], [1, 0.5, 7], [1.5, 0.5, 5], [2, 0.5, 7], [2.5, 0.5, 5], [3, 0.75, 4]],
        [[0, 0.5, 7], [0.5, 0.5, 9], [1, 0.5, 9], [1.5, 0.5, 11], [2, 0.5, 12], [2.5, 0.5, 11], [3, 0.5, 9], [3.5, 0.5, 7]],
        [[0, 0.5, 7], [0.5, 0.5, 9], [1, 0.5, 9], [1.5, 0.5, 7], [2, 0.5, 5], [2.5, 0.5, 4], [3, 1, 7]],
      ],
      bridge: [
        [[0, 0.5, 2], [0.5, 0.5, 2], [1, 1, 4], [2, 0.5, 5], [2.5, 0.5, 4], [3, 1, 2]],
        [[0, 0.5, 4], [0.5, 0.5, 4], [1, 1, 5], [2, 0.5, 7], [2.5, 0.5, 5], [3, 1, 4]],
        [[0, 0.5, 5], [0.5, 0.5, 5], [1, 1, 7], [2, 0.5, 9], [2.5, 0.5, 7], [3, 1, 5]],
        [[0, 0.5, 7], [0.5, 0.5, 7], [1, 1, 9], [2, 0.5, 7], [2.5, 0.5, 5], [3, 1, 4]],
      ],
    },
    sections: [
      {
        id: 'verse1',
        name: 'Verse 1',
        type: 'verse',
        phrases: 'verse',
        phraseOrder: [0, 1, 0, 2, 0, 1, 3, 2],
        lines: [
          'Seaside radio on low',
          'Harbor lights begin to glow',
          'Windows open, engine hums',
          'Salt air in our lungs',
          'You said nothing, I just smiled',
          'Miles of water, miles of sky',
          'Left the map back in the glovebox',
          'Getting lost with you tonight',
        ],
      },
      {
        id: 'chorus1',
        name: 'Chorus',
        type: 'chorus',
        phrases: 'chorus',
        phraseOrder: [0, 1, 0, 2, 0, 1, 2, 3],
        lines: [
          'Tidal, tidal, pull me under',
          'Slow like honey, warm like summer',
          'Every wave just says your name',
          'Tidal, tidal, I’m not afraid',
          'Let the city fade behind us',
          'Let the ocean be our chorus',
          'Hold me like the moonlight holds the tide',
          'Tidal, tidal, stay tonight',
        ],
      },
      {
        id: 'verse2',
        name: 'Verse 2',
        type: 'verse',
        phrases: 'verse',
        phraseOrder: [0, 1, 0, 2, 0, 1, 3, 2],
        lines: [
          'Cassette deck is playing jazz',
          'Moonlight silver on the dash',
          'You draw circles on my knee',
          'While the waves keep time for me',
          'Half a tank and nowhere planned',
          'Barefoot footprints in the sand',
          'If tomorrow asks us where we’ve been',
          'Tell them we were tide and wind',
        ],
      },
      {
        id: 'bridge',
        name: 'Bridge',
        type: 'bridge',
        phrases: 'bridge',
        lines: [
          'Ebb and flow, let it go',
          'All the things we used to know',
          'Take my hand, the water’s warm',
          'We can ride another storm',
        ],
      },
      {
        id: 'chorus2',
        name: 'Final Chorus',
        type: 'chorus',
        phrases: 'chorus',
        phraseOrder: [0, 1, 0, 2, 0, 1, 2, 3],
        lines: [
          'Tidal, tidal, pull me under',
          'Slow like honey, warm like summer',
          'Every wave just says your name',
          'Tidal, tidal, I’m not afraid',
          'Let the city fade behind us',
          'Let the ocean be our chorus',
          'Hold me like the moonlight holds the tide',
          'Tidal, tidal, stay tonight',
        ],
      },
    ],
    arrangement: {
      style: 'citypop',
      chordStyle: 'keys',
      chordHits: [[0, 1.1, 0.72], [1.5, 0.8, 0.56], [2.5, 1.0, 0.64], [3.5, 0.4, 0.52]],
      pad: true,
      padLevel: 0.2,
      chordExt: true,
      bassPattern: 'R--R--R---R-O-F-',
      arp: { type: 'bell', pattern: '0..2..3..2..1...' },
      arpLevel: 0.27,
      chordLevel: 0.48,
      groove: 0.08,
    },
  },
];

export const SONGS = SONG_DEFS.map(buildSong);
export const SONG_BY_ID = Object.fromEntries(SONGS.map((song) => [song.id, song]));

export function findSong(id) {
  return SONG_BY_ID[id] || null;
}

export function getLineAtTime(song, time) {
  const lines = song.lines;
  if (!lines.length) return -1;
  if (time < lines[0].start) return -1;
  let low = 0;
  let high = lines.length - 1;
  let result = 0;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lines[mid].start <= time) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  // If we're past the last line, hold the last one until the outro, then return -1.
  const chosen = lines[result];
  if (time >= chosen.end && result === lines.length - 1) {
    return time < chosen.end + 0.5 ? result : -1;
  }
  return result;
}

export function sectionAtTime(song, time) {
  for (const section of song.sections) {
    if (time >= section.start && time < section.end) return section;
  }
  return song.sections[song.sections.length - 1];
}
