// Gives episodes without season and number (specials, "Christmas Special 2023") the numbers Plex uses:
// first from Plex itself (an episode with the same air date), then from TheTVDB. The result is marked
// with where the number came from, so it can be shown in the episode list.
const plex = require('./plex');
const tvdb = require('./tvdb');
const { order } = require('./fetchEpisodeList');

// Specials (season 0) go after the regular seasons
const display = (a, b) => order({ ...a, series: a.series === 0 ? 1e5 : a.series }, { ...b, series: b.series === 0 ? 1e5 : b.series });

// Multi-part stories ("The Ink Black Heart: Episode 3", "Troubled Blood: Part 2"): the BBC gives no series number,
// the date often matches only some parts. If the parts that were found agree on one offset (part k = number k + d
// in one series), the others follow the same pattern.
const arcOf = (name) => {
  const m = String(name || '').match(/^(.*?)\s*[:\-–]\s*(?:Episode|Part)\s+(\d+)$/i);
  return m && m[1].trim().length >= 3 ? { key: m[1].trim().toLowerCase(), k: Number(m[2]) } : null;
};

const inferParts = (episodes, numbers) => {
  const groups = new Map();
  for (const e of episodes.filter(plex.unnumbered)) {
    const arc = arcOf(e.name);
    if (arc) groups.set(arc.key, [...(groups.get(arc.key) || []), { e, k: arc.k }]);
  }
  const taken = new Set(episodes.filter((e) => e.series != null && e.number != null).map((e) => `${e.series}|${e.number}`));
  numbers.forEach((n) => taken.add(`${n.series}|${n.number}`));
  for (const parts of groups.values()) {
    const known = parts.filter(({ e }) => numbers.has(e.id));
    const rest = parts.filter(({ e }) => !numbers.has(e.id));
    if (!known.length || !rest.length) continue;
    const anchors = new Set(known.map(({ e, k }) => `${numbers.get(e.id).series}|${numbers.get(e.id).number - k}`));
    if (anchors.size !== 1) continue;
    const [series, offset] = [...anchors][0].split('|').map(Number);
    for (const { e, k } of rest) {
      if (k + offset < 1 || taken.has(`${series}|${k + offset}`)) continue;
      taken.add(`${series}|${k + offset}`);
      numbers.set(e.id, { series, number: k + offset, numbering: 'inferred' });
    }
  }
};

const assign = async (programme, episodes, year, { useTvdb = true } = {}) => {
  const loose = episodes.filter(plex.unnumbered);
  if (!loose.length) return episodes;

  const numbers = new Map([...plex.plexNumbers(programme.title, episodes, year)].map(([id, n]) => [id, { ...n, numbering: 'plex' }]));

  if (useTvdb && tvdb.configured() && loose.some((e) => !numbers.has(e.id))) {
    try {
      const remote = await tvdb.getEpisodes(programme, year);
      if (remote) {
        const rest = tvdb.matchSpecials(episodes.filter((e) => !numbers.has(e.id)), remote);
        rest.forEach((n, id) => numbers.set(id, { ...n, numbering: 'tvdb' }));
      }
    } catch (error) {
      console.error(`TheTVDB ${programme.title}: ${error.message}`);
    }
  }

  inferParts(episodes, numbers);

  return episodes.map((e) => (numbers.has(e.id) ? { ...e, ...numbers.get(e.id) } : e)).sort(display);
};

module.exports = { assign, inferParts };
