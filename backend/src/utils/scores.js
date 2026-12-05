// Which programmes still need an IMDb score, and the background job that looks them up.
const Available = require('../models/available');
const Episodes = require('../models/episodes');
const omdb = require('./omdb');

// A film: from the films category, or a programme with exactly one episode
const isFilm = (programme, episodes) => programme.kind === 'film' || (episodes ? episodes.length === 1 : false);

// Year the programme first appeared: earliest release date of its episodes
const firstYear = (episodes) => {
  const years = (episodes || []).map((e) => Number((e.date || '').match(/\d{4}/)?.[0])).filter(Boolean);
  return years.length ? Math.min(...years) : null;
};

const item = (programme, episodes) => ({
  programme: { ...programme, year: firstYear(episodes) },
  isFilm: isFilm(programme, episodes),
});

const runBackfill = () => omdb.backfill(() => {
  const lists = Episodes.all();
  return Available.findAll().map((p) => item(p, lists.get(p.id)));
}).catch((error) => console.error('OMDb background:', error.message));

module.exports = { isFilm, firstYear, item, runBackfill };
