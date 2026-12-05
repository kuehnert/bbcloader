// Gives episodes without season and number (specials, "Christmas Special 2023") the numbers Plex uses:
// first from Plex itself (an episode with the same air date), then from TheTVDB. The result is marked
// with where the number came from, so it can be shown in the episode list.
const plex = require('./plex');
const tvdb = require('./tvdb');
const { order } = require('./fetchEpisodeList');

// Specials (season 0) go after the regular seasons
const display = (a, b) => order({ ...a, series: a.series === 0 ? 1e5 : a.series }, { ...b, series: b.series === 0 ? 1e5 : b.series });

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

  return episodes.map((e) => (numbers.has(e.id) ? { ...e, ...numbers.get(e.id) } : e)).sort(display);
};

module.exports = { assign };
