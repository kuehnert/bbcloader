// TheTVDB (v4 API): the standard season and episode numbers of specials, so they can be named like Plex
// expects them (Plex gets its TV data from TheTVDB). Needs TVDB_API_KEY (and TVDB_PIN for a
// subscriber-supported key). Only asked for programmes that have episodes without a number.
const TvdbCache = require('../models/tvdbCache');
const { isoDate, daysApart } = require('./dates');

const BASE = (process.env.TVDB_API_URL || 'https://api4.thetvdb.com/v4').replace(/\/$/, '');
const FOUND_AGE = 7 * 24 * 60 * 60 * 1000;
const NOT_FOUND_AGE = 24 * 60 * 60 * 1000;

const clean = (v) => (v || '').trim().replace(/^["']|["']$/g, '').trim();
const apiKey = () => clean(process.env.TVDB_API_KEY);
const pin = () => clean(process.env.TVDB_PIN);
const configured = () => !!apiKey();

let last = null;
const remember = (ok, message) => { last = { ok, message, at: Date.now() }; };

let token = null;
let tokenAt = 0;
const TOKEN_AGE = 20 * 24 * 60 * 60 * 1000; // they last a month

const login = async () => {
  let res;
  try {
    res = await fetch(`${BASE}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ apikey: apiKey(), ...(pin() ? { pin: pin() } : {}) }),
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    throw new Error(`TheTVDB nicht erreichbar: ${error.cause?.code || error.message}`);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.data?.token) {
    const hint = res.status === 401
      ? ' (Key falsch, noch nicht freigeschaltet, oder er braucht eine PIN: TVDB_PIN)'
      : '';
    throw new Error(`TheTVDB lehnt den Key ab: HTTP ${res.status} ${body.message || ''}${hint}`.trim());
  }
  token = body.data.token;
  tokenAt = Date.now();
};

const api = async (path, retry = true) => {
  if (!token || Date.now() - tokenAt > TOKEN_AGE) await login();
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    throw new Error(`TheTVDB nicht erreichbar: ${error.cause?.code || error.message}`);
  }
  if (res.status === 401 && retry) {
    token = null;
    return api(path, false);
  }
  if (!res.ok) throw new Error(`TheTVDB ${path}: HTTP ${res.status}`);
  return res.json();
};

const words = (text) => String(text || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/\b(19|20)\d{2}\b/g, ' ').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
const titleKey = (text) => words(text).filter((w) => w !== 'the').join('');

// 0..1: how much of the shorter name is in the other ("Christmas Special 2023" ~ "Christmas Special")
const similarity = (a, b) => {
  const x = new Set(words(a));
  const y = new Set(words(b));
  if (!x.size || !y.size) return 0;
  return [...x].filter((w) => y.has(w)).length / Math.min(x.size, y.size);
};

// A year in the BBC name ("Christmas Special 2024") must be the year of the TheTVDB episode: its name or air date
const sameYear = (e, t) => {
  const years = String(e.name || '').match(/\b(19|20)\d{2}\b/g);
  if (!years) return true;
  return years.some((y) => String(t.name || '').includes(y) || String(t.aired || '').startsWith(y));
};

// The series on TheTVDB for a title (the one whose year is closest, if several have the same name)
const findSeries = async (title, year) => {
  const found = (await api(`/search?query=${encodeURIComponent(title)}&type=series`)).data || [];
  const same = found.filter((s) => titleKey(s.name) === titleKey(title) || (s.aliases || []).some((a) => titleKey(a) === titleKey(title)));
  const pool = same.length ? same : [];
  if (!pool.length) return null;
  const byYear = year ? [...pool].sort((a, b) => Math.abs((Number(a.year) || 0) - year) - Math.abs((Number(b.year) || 0) - year)) : pool;
  const best = byYear[0];
  return { id: String(best.tvdb_id || String(best.id || '').replace(/\D/g, '')), name: best.name, year: best.year };
};

// All episodes of a series in the default order, reduced to what we need
const fetchEpisodes = async (seriesId) => {
  const out = [];
  for (let page = 0; page < 10; page += 1) {
    const body = await api(`/series/${seriesId}/episodes/default?page=${page}`);
    for (const e of body.data?.episodes || []) {
      if (e.seasonNumber == null || e.number == null) continue;
      out.push({ s: e.seasonNumber, n: e.number, name: e.name || '', aired: e.aired || null });
    }
    if (!body.links?.next) break;
  }
  return out;
};

// TheTVDB episodes of a programme, cached in the database. null: not on TheTVDB or no key.
const getEpisodes = async (programme, year) => {
  if (!configured()) return null;
  const cached = TvdbCache.get(programme.id);
  if (cached && Date.now() - cached.fetchedAt < (cached.notFound ? NOT_FOUND_AGE : FOUND_AGE)) return cached.notFound ? null : cached.episodes;

  try {
    const series = await findSeries(programme.title.replace(/\s*\(\d{4}\)\s*$/, ''), year);
    if (!series) {
      TvdbCache.set(programme.id, { notFound: true });
      remember(true, `Key funktioniert (${programme.title} nicht gefunden)`);
      return null;
    }
    const episodes = await fetchEpisodes(series.id);
    TvdbCache.set(programme.id, { seriesId: series.id, name: series.name, episodes });
    remember(true, `Key funktioniert (${series.name}: ${episodes.length} Episoden)`);
    return episodes;
  } catch (error) {
    remember(false, error.message);
    if (cached && !cached.notFound) return cached.episodes;
    throw error;
  }
};

// Which TheTVDB episode is each BBC episode without a number? Returns Map id -> { series, number }.
// By air date (a day off is fine), among several by name; without a date by name alone.
// Numbers that already belong to a numbered BBC episode are not given out again.
const matchSpecials = (episodes, tvdbEpisodes) => {
  const found = new Map();
  const taken = new Set(episodes.filter((e) => e.series != null && e.number != null).map((e) => `${e.series}|${e.number}`));
  const free = () => tvdbEpisodes.filter((t) => !taken.has(`${t.s}|${t.n}`));

  for (const e of episodes.filter((x) => x.series == null && !x.label && x.number == null)) {
    const date = isoDate(e.aired) || isoDate(e.date);
    let candidates = date ? free().filter((t) => isoDate(t.aired) && daysApart(isoDate(t.aired), date) <= 1 && sameYear(e, t)) : [];
    if (candidates.length > 1) {
      const scored = candidates.map((t) => [t, similarity(e.name, t.name)]).sort((a, b) => b[1] - a[1]);
      candidates = scored[0][1] >= 0.5 && scored[0][1] > (scored[1]?.[1] ?? -1) ? [scored[0][0]] : [];
    } else if (!candidates.length) {
      const named = free().filter((t) => sameYear(e, t)).map((t) => [t, similarity(e.name, t.name)]).filter(([, score]) => score >= 0.99 && words(e.name).length >= 2);
      // season 0 (specials) first
      named.sort((a, b) => (a[0].s === 0 ? 0 : 1) - (b[0].s === 0 ? 0 : 1));
      candidates = named.length && (named.length === 1 || named[0][0].s === 0 && named[1][0].s !== 0) ? [named[0][0]] : [];
    }
    if (candidates.length === 1) {
      const { s, n } = candidates[0];
      taken.add(`${s}|${n}`);
      found.set(e.id, { series: s, number: n });
    }
  }
  return found;
};

const status = () => ({
  configured: configured(),
  keyHint: configured() ? `${apiKey().slice(0, 2)}… (${apiKey().length} Zeichen)${pin() ? ', mit PIN' : ''}` : null,
  last,
});

// Logs in and runs one search, to find out whether the key works
const test = async () => {
  if (!configured()) return status();
  try {
    token = null;
    await login();
    await api('/search?query=Doctor%20Who&type=series');
    remember(true, 'Key funktioniert');
  } catch (error) {
    remember(false, error.message);
  }
  return status();
};

module.exports = { configured, getEpisodes, matchSpecials, similarity, status, test };
