/**
 * YouTube search for the local server. A browser page cannot read youtube.com,
 * and the official search API needs a personal key, so this reads the public
 * results page instead.
 * shortcut: breaks if YouTube reshapes that page; move to the Data API then.
 */
const MAX_SECONDS = 15 * 60;
const MAX_RESULTS = 15;

/** Songs listed on a YouTube results page: [{ id, title, channel, seconds }]. */
export function readResults(html) {
  const data = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
  if (!data) throw new Error('YouTube sent a page without results.');
  const found = new Map();
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    const video = node.videoRenderer;
    const length = video?.lengthText?.simpleText; // live streams have none
    if (length && /^[\w-]{11}$/.test(video.videoId)) {
      const seconds = length.split(':').reduce((total, part) => total * 60 + Number(part), 0);
      if (seconds <= MAX_SECONDS) {
        found.set(video.videoId, {
          id: video.videoId,
          title: video.title?.runs?.[0]?.text || 'Untitled',
          channel: video.ownerText?.runs?.[0]?.text || 'YouTube',
          seconds,
        });
      }
    }
    Object.values(node).forEach(walk);
  };
  walk(JSON.parse(data[1]));
  return [...found.values()];
}

/** YouTube answers this lookup with an error for videos that only play on its own site. */
async function canEmbed({ id }) {
  try {
    const link = encodeURIComponent(`https://www.youtube.com/watch?v=${id}`);
    const response = await fetch(`https://www.youtube.com/oembed?format=json&url=${link}`, { signal: AbortSignal.timeout(6000) });
    return response.ok;
  } catch {
    return false;
  }
}

export async function searchKaraoke(query) {
  const words = encodeURIComponent(`${query} karaoke`);
  const response = await fetch(`https://www.youtube.com/results?search_query=${words}`, {
    headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'en' },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`YouTube answered ${response.status}.`);
  const songs = readResults(await response.text()).slice(0, MAX_RESULTS);
  const playable = await Promise.all(songs.map(canEmbed));
  return songs.filter((song, index) => playable[index]);
}
