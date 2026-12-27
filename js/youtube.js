/**
 * YouTube karaoke songs. The video plays in YouTube's own embedded player and
 * carries the music and the words; Belter only listens to the singer. There is
 * no melody data to score against, so these run as unscored open-mic takes.
 */
import { SONG_BY_ID } from './songs.js';
import { buildCustomSong } from './custom.js';

// [video id, title, artist, genre, gel, seconds]; every upload here allows embedding
const TRACKS = [
  ['tHnd7FkmruI', 'Fly Me to the Moon', 'Frank Sinatra', 'Swing', 'sky', 148],
  ['TFoXx8WmOZE', 'My Way', 'Frank Sinatra', 'Swing', 'amber', 280],
  ['s8lPbGlWd8A', 'New York, New York', 'Frank Sinatra', 'Swing', 'rose', 216],
  ['ZfQlVsOYgew', 'The Way You Look Tonight', 'Frank Sinatra', 'Swing', 'teal', 212],
  ['rW2541x8VzY', 'Piano Man', 'Billy Joel', 'Piano rock', 'tangerine', 336],
  ['BK75p7BBeuA', 'Uptown Girl', 'Billy Joel', 'Piano rock', 'lime', 213],
  ['SfIj1GMU45Q', 'Vienna', 'Billy Joel', 'Piano rock', 'sky', 214],
  ['jdglpqtNX_k', 'We Didn’t Start the Fire', 'Billy Joel', 'Piano rock', 'rose', 277],
  ['HNNxQdjXWkw', 'Margaritaville', 'Jimmy Buffett', 'Island', 'lime', 256],
  ['6x0px_qvhEM', 'Cheeseburger in Paradise', 'Jimmy Buffett', 'Island', 'amber', 204],
  ['WnIn-tK27nQ', 'Come Monday', 'Jimmy Buffett', 'Island', 'teal', 196],
  ['YHqt52v7v0c', 'It’s Five O’Clock Somewhere', 'Alan Jackson & Jimmy Buffett', 'Island', 'tangerine', 228],
];

export const YOUTUBE_SONGS = TRACKS.map(([youtube, title, artist, genre, gelId, duration]) => ({
  ...buildCustomSong({ id: `yt-${youtube}`, youtube, title, artist, gelId, duration, lyrics: [] }),
  genre,
  category: 'YouTube',
  difficulty: 'Unscored',
  tagline: 'Sing along with the video. Not graded.',
}));

// so findSong() reaches them like any other song
for (const song of YOUTUBE_SONGS) SONG_BY_ID[song.id] = song;

/** The video id in a pasted YouTube link, or null. */
export function youtubeId(link) {
  const match = link.trim().match(/^(?:https?:\/\/)?(?:[\w-]+\.)?(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})(?![\w-])/i);
  return match ? match[1] : null;
}

let api = null;

function loadApi() {
  api ??= new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => resolve(window.YT);
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = () => {
      api = null; // offline now is not offline forever
      reject(new Error('YouTube could not be reached.'));
    };
    document.head.append(script);
  });
  return api;
}

/** Put a video in `host` and resolve with its player once it takes commands. */
export async function openVideo(host, videoId, { onEnd, onError }) {
  const YT = await loadApi();
  host.replaceChildren(document.createElement('div'));
  return new Promise((resolve, reject) => {
    const fail = () => {
      window.clearTimeout(timer);
      reject(new Error('The video would not load.'));
      onError();
    };
    const timer = window.setTimeout(fail, 12000);
    const player = new YT.Player(host.firstChild, {
      host: 'https://www.youtube-nocookie.com',
      videoId,
      playerVars: { playsinline: 1, rel: 0 },
      events: {
        onReady: () => {
          window.clearTimeout(timer);
          resolve(player);
        },
        onError: fail,
        onStateChange: (event) => { if (event.data === YT.PlayerState.ENDED) onEnd(); },
      },
    });
  });
}

/** 1 is YT.PlayerState.PLAYING: not paused, buffering or waiting to start. */
export const isPlaying = (player) => player.getPlayerState() === 1;
