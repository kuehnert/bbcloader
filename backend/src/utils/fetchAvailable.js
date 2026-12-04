// Fetches the programmes currently available on iPlayer from the BBC iBL API
// (default: the "Box Sets" group) and stores new ones in the database.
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

const fetchGroup = async (groupId) => {
  const programmes = [];
  for (let page = 1; page <= 20; page += 1) {
    const url = `${API}/groups/${groupId}/episodes?rights=web&availability=available&initial_child_count=1&per_page=${PER_PAGE}&page=${page}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const data = await res.json();
    const group = data.group_episodes || {};
    const elements = group.elements || [];
    programmes.push(...elements.map(toProgramme).filter((p) => p.id && p.title));
    if (elements.length < PER_PAGE || programmes.length >= (group.count || 0)) break;
  }
  return programmes;
};

let running = false;

const fetchAvailable = async (force = false) => {
  if (running) return;
  if (!force && Date.now() - Available.getLastCheck() < ONE_DAY) return;

  running = true;
  try {
    const groups = (process.env.AVAILABLE_GROUPS || 'p05pn9jr').split(',').map((g) => g.trim()).filter(Boolean);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let total = 0;
    let added = 0;
    for (const group of groups) {
      const programmes = await fetchGroup(group);
      total += programmes.length;
      added += Available.addNew(programmes, today.getTime());
    }

    Available.setLastCheck(Date.now());
    console.log(`Available programmes: fetched ${total}, ${added} new`);
  } catch (error) {
    console.error('Error fetching available programmes:', error.message);
  } finally {
    running = false;
  }
};

module.exports = fetchAvailable;
