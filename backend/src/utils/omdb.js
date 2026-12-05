// IMDb score, cast etc. from OMDb (https://www.omdbapi.com), only when the user opens a programme.
// Results are cached in the database. Needs OMDB_API_KEY.
const Info = require('../models/info');

const MAX_AGE = 90 * 24 * 60 * 60 * 1000;
const NOT_FOUND_AGE = 7 * 24 * 60 * 60 * 1000;

// Tolerates spaces and quotes around the key (a common slip in .env files and stack variables)
const apiKey = () => (process.env.OMDB_API_KEY || '').trim().replace(/^["']|["']$/g, '').trim();

const configured = () => !!apiKey();

// What the last request to OMDb showed, for the technical details
let last = null;
const remember = (ok, message) => { last = { ok, message, at: Date.now() }; };

const na = (v) => (v && v !== 'N/A' ? v : null);

// Hard limit per day (the free key allows 1000) and a lower one for the background job
const dailyLimit = () => Number(process.env.OMDB_DAILY_LIMIT) || 900;
const backgroundLimit = () => (process.env.OMDB_BACKGROUND_LIMIT === undefined ? 600 : Number(process.env.OMDB_BACKGROUND_LIMIT) || 0);

const query = async (params) => {
  if (Info.callsToday() >= dailyLimit()) {
    const message = `Tageslimit erreicht (${dailyLimit()} Abfragen heute), morgen geht es weiter`;
    remember(false, message);
    throw new Error(`OMDb: ${message}`);
  }
  Info.countCall();
  const url = new URL('https://www.omdbapi.com/');
  Object.entries({ ...params, apikey: apiKey(), plot: 'short' }).forEach(([k, v]) => url.searchParams.set(k, v));
  let res;
  let data;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    data = await res.json().catch(() => ({}));
  } catch (error) {
    const message = `OMDb nicht erreichbar: ${error.cause?.code || error.message}`;
    remember(false, message);
    throw new Error(message);
  }
  if (data.Response === 'True') {
    remember(true, 'Key funktioniert');
    return data;
  }
  const error = data.Error || `HTTP ${res.status}`;
  if (res.status === 401 || /api key|no api key|invalid/i.test(error) && !/not found/i.test(error)) {
    const message = `OMDb lehnt den Key ab: ${error}`;
    remember(false, message);
    throw new Error(message);
  }
  if (/limit/i.test(error)) {
    remember(false, 'Tageslimit erreicht (der Key an sich funktioniert)');
    throw new Error('OMDb: Tageslimit erreicht');
  }
  remember(true, 'Key funktioniert (kein Treffer für diese Anfrage)');
  return null;
};

// Asks OMDb for a known film, to find out whether the key works
const test = async () => {
  if (!configured()) return status();
  try {
    await query({ i: 'tt0111161' });
  } catch (error) { /* recorded by query() */ }
  return status();
};

const status = () => {
  const key = apiKey();
  return {
    configured: !!key,
    // only enough to recognise it, never the whole key
    keyHint: key ? `${key.slice(0, 2)}… (${key.length} Zeichen)` : null,
    last,
    callsToday: Info.callsToday(),
    dailyLimit: dailyLimit(),
    backgroundLimit: backgroundLimit(),
    background,
  };
};

// "Thatcher: A Very British Revolution (2019)" -> title and year
const split = (title) => {
  const m = title.match(/^(.*?)\s*\((\d{4})\)\s*$/);
  return m ? { title: m[1], year: m[2] } : { title, year: undefined };
};

const lookup = async (programme, isFilm) => {
  const { title, year: inTitle } = split(programme.title);
  // the year is only reliable for films: for a series it is the first year available on iPlayer, not the start
  const year = inTitle || (isFilm ? programme.year : null);
  const types = isFilm ? ['movie', 'series'] : ['series', 'movie'];
  for (const type of types) {
    const found = (year && await query({ t: title, type, y: year })) || await query({ t: title, type });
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

// Looks up several programmes one after another (list items: { programme, isFilm }). Stops at the first error,
// e.g. the daily limit. Returns how many were fetched.
const ensureMany = async (items, { pause = 250, stopAt = dailyLimit() } = {}) => {
  let fetched = 0;
  for (const { programme, isFilm } of items) {
    if (Info.has(programme.id)) continue;
    if (Info.callsToday() >= stopAt) break;
    try {
      await getInfo(programme, { isFilm });
      fetched += 1;
    } catch (error) {
      console.error(`OMDb ${programme.title}: ${error.message}`);
      break;
    }
    await new Promise((r) => setTimeout(r, pause));
  }
  return fetched;
};

// Background job: fills in the scores of the programmes nobody has opened yet, slowly and within a daily budget,
// so good programmes can be found by score. Switch off with OMDB_BACKGROUND_LIMIT=0.
let background = { running: false, lastRunAt: null, fetched: 0 };
const backfill = async (candidates) => {
  if (!configured() || background.running || backgroundLimit() <= 0) return;
  const todo = candidates().filter(({ programme }) => !Info.has(programme.id));
  if (!todo.length || Info.callsToday() >= backgroundLimit()) return;
  background = { ...background, running: true };
  try {
    const fetched = await ensureMany(todo, { pause: 500, stopAt: backgroundLimit() });
    background = { running: false, lastRunAt: Date.now(), fetched };
    if (fetched) console.log(`OMDb: scores for ${fetched} programmes fetched in the background (${todo.length - fetched} left)`);
  } finally {
    background.running = false;
  }
};

module.exports = { configured, getInfo, ensureMany, backfill, status, test };
