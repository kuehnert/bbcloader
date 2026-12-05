// Fetches the list of all episodes of a programme from the BBC iBL API, so the web UI can show
// how many episodes exist, which of them Plex has, and let the user pick the ones to download.
const Available = require('../models/available');
const Episodes = require('../models/episodes');
const debug = require('./debug');

const API = process.env.IBL_API_URL || 'https://ibl.api.bbci.co.uk/ibl/v1';
const PER_PAGE = 200;
const MAX_AGE = 24 * 60 * 60 * 1000;
const PAUSE = 300;

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// iBL has no separate fields for series and episode number, they are part of the subtitle:
//   "Series 2: 5. Downfall", "Series 3: Episode 5", "2026/27: Episode 18", "2026/27: 21. Final",
//   "Christmas Special: Part 1", or nothing at all (films).
// Returns the series number, a label for year-style series ("2026/27", they have no number that
// would match Plex), the episode number and the episode name.
const parseSubtitle = (subtitle) => {
  let series = null;
  let label = null;
  let number = null;
  let name = clean(subtitle);

  let m = name.match(/^(?:Series|Season)\s+(\d+)\s*[:,]?\s*(.*)$/i);
  if (m) {
    series = Number(m[1]);
    name = m[2];
  } else if ((m = name.match(/^(\d{4}(?:\/\d{2,4})?)\s*:\s*(.*)$/))) {
    label = m[1];
    name = m[2];
  }
  m = name.match(/^Episode\s+(\d+)\s*[:.\-–]?\s*(.*)$/i) || name.match(/^(\d+)\.\s+(.*)$/);
  if (m) {
    number = Number(m[1]);
    name = m[2];
  }
  return { series, label, number, name };
};

const toEpisode = (e) => {
  const { series, label, number, name } = parseSubtitle(e.subtitle);
  const position = Number(e.parent_position);
  return {
    id: e.id,
    series,
    label,
    number: number ?? ((series != null || label) && position > 0 ? position : null),
    name,
    date: clean(e.release_date || e.first_broadcast_date) || null,
    // exact broadcast time (ISO), used to recognise specials by their date
    aired: e.versions?.[0]?.first_broadcast_date_time || e.release_date_time || null,
    synopsis: clean(e.synopses?.small || e.synopses?.programme_small) || null,
  };
};

// "Episode 3" without a series (single-series shows): series 1
const fillSeries = (episodes) => {
  if (episodes.some((e) => e.series != null || e.label)) return episodes;
  return episodes.map((e) => (e.number != null ? { ...e, series: 1 } : e));
};

const order = (a, b) => (a.series ?? 1e6) - (b.series ?? 1e6)
  || String(a.label ?? '~').localeCompare(String(b.label ?? '~'))
  || (a.number ?? 1e6) - (b.number ?? 1e6);

const fetchProgramme = async (id) => {
  const all = [];
  for (let page = 1; page <= 10; page += 1) {
    const url = `${API}/programmes/${encodeURIComponent(id)}/episodes?rights=web&availability=available&per_page=${PER_PAGE}&page=${page}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const data = (await res.json()).programme_episodes || {};
    const elements = (data.elements || []).filter((e) => e.id);
    all.push(...elements);
    if (elements.length < PER_PAGE || all.length >= (data.count || 0)) break;
  }
  const seen = new Set();
  const episodes = all.filter((e) => !seen.has(e.id) && seen.add(e.id)).map(toEpisode);
  return fillSeries(episodes).sort(order);
};

// Episodes of a programme, cached in the database. Falls back to the stale copy if the BBC cannot be reached.
const getEpisodes = async (id, maxAge = MAX_AGE) => {
  const cached = Episodes.get(id);
  if (cached && Date.now() - cached.fetchedAt < maxAge) return cached.episodes;
  try {
    const episodes = await fetchProgramme(id);
    Episodes.set(id, episodes);
    return episodes;
  } catch (error) {
    if (cached) {
      console.error(`Could not refresh episodes of ${id}, using the stored list: ${error.message}`);
      return cached.episodes;
    }
    throw error;
  }
};

let running = false;

// Background job: keeps the episode lists of all available programmes up to date (at most once a day each)
const syncEpisodes = async () => {
  if (running) return;
  running = true;
  try {
    const fetchedAt = Episodes.fetchedAt();
    const stale = Available.findAll().filter((p) => Date.now() - (fetchedAt.get(p.id) || 0) >= MAX_AGE);
    if (!stale.length) return;

    console.log(`Fetching episode lists for ${stale.length} programmes`);
    let done = 0;
    let failures = 0;
    for (const p of stale) {
      try {
        Episodes.set(p.id, await fetchProgramme(p.id));
        done += 1;
        failures = 0;
      } catch (error) {
        debug(`episodes of ${p.id}: ${error.message}`);
        failures += 1;
        if (failures >= 5) {
          console.error(`Fetching episode lists stopped after repeated errors: ${error.message}`);
          break;
        }
      }
      await new Promise((r) => setTimeout(r, PAUSE));
    }
    console.log(`Episode lists: ${done} of ${stale.length} fetched`);
  } finally {
    running = false;
  }
};

module.exports = { getEpisodes, syncEpisodes, parseSubtitle, toEpisode, fillSeries, order };
