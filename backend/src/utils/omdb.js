// IMDb score, cast etc. from OMDb (https://www.omdbapi.com), only when the user opens a programme.
// Results are cached in the database. Needs OMDB_API_KEY.
const Info = require('../models/info');

const MAX_AGE = 90 * 24 * 60 * 60 * 1000;
const NOT_FOUND_AGE = 7 * 24 * 60 * 60 * 1000;

const configured = () => !!process.env.OMDB_API_KEY;

const na = (v) => (v && v !== 'N/A' ? v : null);

const query = async (params) => {
  const url = new URL('https://www.omdbapi.com/');
  Object.entries({ ...params, apikey: process.env.OMDB_API_KEY, plot: 'short' }).forEach(([k, v]) => url.searchParams.set(k, v));
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  const data = await res.json().catch(() => ({}));
  if (data.Response === 'True') return data;
  if (res.status === 401 || /api key/i.test(data.Error || '')) throw new Error(`OMDb: ${data.Error || 'Key ungültig'}`);
  if (/limit/i.test(data.Error || '')) throw new Error('OMDb: Tageslimit erreicht');
  return null;
};

// "Thatcher: A Very British Revolution (2019)" -> title and year
const split = (title) => {
  const m = title.match(/^(.*?)\s*\((\d{4})\)\s*$/);
  return m ? { title: m[1], year: m[2] } : { title, year: undefined };
};

const lookup = async (programme, isFilm) => {
  const { title, year } = split(programme.title);
  const types = isFilm ? ['movie', 'series'] : ['series', 'movie'];
  for (const type of types) {
    const found = await query({ t: title, type, ...(year ? { y: year } : {}) });
    if (found) return found;
  }
  return null;
};

// Returns the cached info, or fetches it. force: ignore the cache.
const getInfo = async (programme, { isFilm = false, force = false } = {}) => {
  const cached = Info.get(programme.id);
  if (cached && !force) {
    const age = Date.now() - cached.fetchedAt;
    if (age < (cached.notFound ? NOT_FOUND_AGE : MAX_AGE)) return cached;
  }

  const d = await lookup(programme, isFilm);
  const info = d
    ? {
      imdbID: d.imdbID,
      imdbRating: na(d.imdbRating),
      imdbVotes: na(d.imdbVotes),
      actors: na(d.Actors)?.split(',').map((a) => a.trim()) || [],
      director: na(d.Director),
      creator: na(d.Writer),
      genre: na(d.Genre),
      year: na(d.Year),
      plot: na(d.Plot),
      type: d.Type,
      matchedTitle: d.Title,
    }
    : { notFound: true };
  Info.set(programme.id, info);
  return Info.get(programme.id);
};

module.exports = { configured, getInfo };
