// Knows which films, shows and episodes are already in Plex, so they are not downloaded twice.
// Configure with PLEX_URL (e.g. http://192.168.168.2:32400) and PLEX_TOKEN.
const debug = require('./debug');

const CACHE_TIME = 30 * 60 * 1000;

let cache = { movies: new Map(), shows: new Set(), episodes: new Set(), loadedAt: 0, error: null, loading: null };

// "Thatcher: A Very British Revolution" and "thatcher-a-very-british-revolution" become the same key
const normalize = (title = '') => String(title)
  .toLowerCase()
  .normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/\(\d{4}\)/g, '')
  .replace(/&/g, 'and')
  .replace(/^the\s+/, '')
  .replace(/[^a-z0-9]+/g, '');

const configured = () => !!(process.env.PLEX_URL && process.env.PLEX_TOKEN);

const plexGet = async (path) => {
  const url = `${process.env.PLEX_URL.replace(/\/$/, '')}${path}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'X-Plex-Token': process.env.PLEX_TOKEN },
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`Plex ${path}: HTTP ${res.status}`);
  return (await res.json()).MediaContainer || {};
};

const load = async () => {
  const movies = new Map();
  const shows = new Set();
  const episodes = new Set();

  const sections = (await plexGet('/library/sections')).Directory || [];
  for (const section of sections) {
    if (section.type === 'movie') {
      for (const m of (await plexGet(`/library/sections/${section.key}/all?type=1`)).Metadata || []) {
        for (const title of [m.title, m.originalTitle].filter(Boolean)) {
          const key = normalize(title);
          movies.set(key, [...(movies.get(key) || []), m.year]);
        }
      }
    } else if (section.type === 'show') {
      for (const s of (await plexGet(`/library/sections/${section.key}/all?type=2`)).Metadata || []) {
        shows.add(normalize(s.title));
        if (s.originalTitle) shows.add(normalize(s.originalTitle));
      }
      for (const e of (await plexGet(`/library/sections/${section.key}/all?type=4`)).Metadata || []) {
        episodes.add(`${normalize(e.grandparentTitle)}|${e.parentIndex}|${e.index}`);
      }
    }
  }

  return { movies, shows, episodes };
};

// Loads the Plex library (cached), never throws
const refresh = async (force = false) => {
  if (!configured()) return cache;
  if (!force && Date.now() - cache.loadedAt < CACHE_TIME) return cache;
  if (cache.loading) return cache.loading;

  cache.loading = (async () => {
    try {
      const data = await load();
      cache = { ...data, loadedAt: Date.now(), error: null, loading: null };
      console.log(`Plex library loaded: ${data.movies.size} films, ${data.shows.size} shows, ${data.episodes.size} episodes`);
    } catch (error) {
      console.error('Error loading Plex library:', error.message);
      // keep the last known library, retry next time
      cache = { ...cache, loadedAt: cache.loadedAt, error: error.message, loading: null };
    }
    return cache;
  })();
  return cache.loading;
};

// Is this download (film or episode) already in Plex?
const hasDownload = async (download) => {
  if (!configured()) return false;
  const { movies, episodes } = await refresh();

  if (download.isFilm) {
    const years = movies.get(normalize(download.programme));
    if (!years) return false;
    const year = Number(download.year);
    // with a known year, allow one year difference (release vs. broadcast year)
    const found = !year || years.some((y) => !y || Math.abs(y - year) <= 1);
    debug(`Plex film check ${download.programme} (${download.year}): ${found}`);
    return found;
  }

  return episodes.has(`${normalize(download.programme)}|${download.series}|${download.episodeNumber}`);
};

// Is there a show or film with this title in Plex? (for the list of available programmes)
const hasTitle = (title) => {
  const key = normalize(title);
  return cache.shows.has(key) || cache.movies.has(key);
};

const status = () => {
  if (!configured()) return { configured: false };
  return {
    configured: true,
    ok: !cache.error && cache.loadedAt > 0,
    error: cache.error,
    loadedAt: cache.loadedAt || null,
    films: cache.movies.size,
    shows: cache.shows.size,
    episodes: cache.episodes.size,
  };
};

module.exports = { refresh, hasDownload, hasTitle, status, normalize };
