/**
 * YouTube karaoke songs. The video plays in YouTube's own embedded player and
 * carries the music and the words; Belter only listens to the singer. There is
 * no melody data to score against, so these are graded by FreeScorer.
 */
import { GELS, SONG_BY_ID, findSong } from './songs.js';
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

/** Make a video a song, known to findSong() like any other. */
export function youtubeSong({ youtube, genre = 'YouTube', ...rest }) {
  const song = {
    ...buildCustomSong({ ...rest, id: `yt-${youtube}`, youtube, lyrics: [] }),
    genre,
    category: 'YouTube',
    difficulty: 'Video',
    tagline: 'Sing along with the video.',
  };
  SONG_BY_ID[song.id] = song;
  return song;
}

/** The song a take or lineup entry is about, even if a search found it on an earlier visit. */
export function recallSong(id, details) {
  const [, youtube] = id.match(/^yt-([\w-]{11})$/) || [];
  return findSong(id) || (youtube ? youtubeSong({ ...details, youtube }) : null);
}

export const YOUTUBE_SONGS = TRACKS.map(([youtube, title, artist, genre, gelId, duration]) => (
  youtubeSong({ youtube, title, artist, genre, gelId, duration })));

/** "Queen - Bohemian Rhapsody (Karaoke Version)" without the packaging. */
export function tidyTitle(full) {
  const clean = full
    .replace(/[([{【][^)\]}】]*(?:karaoke|lyric|instrumental|melody|version|vocals|backing)[^)\]}】]*[)\]}】]/gi, ' ')
    .replace(/\b(?:karaoke(?: version)?|with lyrics)\b/gi, ' ')
    .replace(/\p{Extended_Pictographic}|♬|♪/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—|•:]+|[\s\-–—|•:]+$/g, '');
  return (clean || full).slice(0, 60);
}

/** Any karaoke song on YouTube that is allowed to play here. */
export async function searchSongs(query) {
  const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
  if (!response.ok) throw new Error('Search failed.');
  return (await response.json()).map(({ id, title, channel, seconds }, index) => SONG_BY_ID[`yt-${id}`] || youtubeSong({
    title: tidyTitle(title),
    artist: channel,
    youtube: id,
    gelId: GELS[index % GELS.length].id,
    duration: seconds,
  }));
}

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
