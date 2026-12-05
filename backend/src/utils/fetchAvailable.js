// Fetches the programmes currently available on iPlayer from the BBC iBL API and stores new ones in the
// database: the groups in AVAILABLE_GROUPS (default p05pn9jr = "Box Sets", series) and the categories in
// AVAILABLE_CATEGORIES (default "films", they are marked as films).
const Available = require('../models/available');

const API = process.env.IBL_API_URL || 'https://ibl.api.bbci.co.uk/ibl/v1';
const ONE_DAY = 24 * 60 * 60 * 1000;
const PER_PAGE = 200;

const titleCase = (str) => str.replace(/-/g, ' ').replace(/(^|\s)\S/g, (t) => t.toUpperCase());

const toProgramme = (e) => ({
  id: e.tleo_id || e.id,
  title: (e.editorial_title || e.title || '').trim(),
  synopsis: e.synopses?.programme_small || e.synopses?.small || '',
  categories: (e.categories || []).map(titleCase),
});

// All pages of a list. The answer holds the list under a key that depends on the endpoint
// (group_episodes, category_programmes, ...), so the first object with "elements" is taken.
const fetchPaged = async (base) => {
  const programmes = [];
  for (let page = 1; page <= 20; page += 1) {
    const url = `${base}?rights=web&availability=available&initial_child_count=1&per_page=${PER_PAGE}&page=${page}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const data = await res.json();
    const list = Object.values(data).find((v) => v && Array.isArray(v.elements));
    if (!list) throw new Error(`${url}: unerwartete Antwort (${Object.keys(data).join(', ')})`);
    programmes.push(...list.elements.map(toProgramme).filter((p) => p.id && p.title));
    if (list.elements.length < PER_PAGE || programmes.length >= (list.count || 0)) break;
  }
  return programmes;
};

const csv = (value, fallback) => (value ?? fallback).split(',').map((g) => g.trim()).filter(Boolean);

const sources = () => [
  ...csv(process.env.AVAILABLE_GROUPS, 'p05pn9jr').map((id) => ({
    name: `group:${id}`,
    label: `Gruppe ${id}`,
    kind: null,
    fetch: () => fetchPaged(`${API}/groups/${id}/episodes`),
  })),
  ...csv(process.env.AVAILABLE_CATEGORIES, 'films').map((id) => ({
    name: `category:${id}`,
    label: `Kategorie ${id}`,
    kind: 'film',
    // not documented anywhere I could read: try both endpoints
    fetch: async () => {
      try {
        return await fetchPaged(`${API}/categories/${id}/programmes`);
      } catch (first) {
        try {
          return await fetchPaged(`${API}/categories/${id}/episodes`);
        } catch (second) {
          throw new Error(`${first.message}; ${second.message}`);
        }
      }
    },
  })),
];

// What the last run did, for the technical details
let lastRun = { at: null, sources: [] };
let running = false;

const fetchAvailable = async (force = false) => {
  if (running) return;
  running = true;
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const results = [];

    for (const source of sources()) {
      if (!force && Date.now() - Available.getLastCheck(source.name) < ONE_DAY) continue;
      try {
        const programmes = await source.fetch();
        const added = Available.addNew(programmes, today.getTime(), source.kind);
        Available.setLastCheck(source.name, Date.now());
        results.push({ source: source.label, ok: true, count: programmes.length, added });
        console.log(`Available programmes (${source.label}): fetched ${programmes.length}, ${added} new`);
      } catch (error) {
        results.push({ source: source.label, ok: false, error: error.message });
        console.error(`Error fetching available programmes (${source.label}):`, error.message);
      }
    }

    if (results.length) lastRun = { at: Date.now(), sources: results };
  } finally {
    running = false;
  }
};

fetchAvailable.status = () => lastRun;

module.exports = fetchAvailable;
