const db = require('../db/sqlite');

// OMDb data (IMDb score, cast ...) of the available programmes, only fetched on request
const Info = {
  get(id) {
    const row = db.prepare('SELECT data, fetchedAt FROM available_info WHERE id = ?').get(id);
    return row ? { ...JSON.parse(row.data), fetchedAt: row.fetchedAt } : null;
  },

  set(id, data) {
    db.prepare(
      'INSERT INTO available_info (id, data, fetchedAt) VALUES (?, ?, ?) '
      + 'ON CONFLICT(id) DO UPDATE SET data = excluded.data, fetchedAt = excluded.fetchedAt',
    ).run(id, JSON.stringify(data), Date.now());
  },

  // id -> { imdbRating } for the list view
  ratings() {
    const map = new Map();
    db.prepare('SELECT id, data FROM available_info').all().forEach((r) => {
      const { imdbRating } = JSON.parse(r.data);
      if (imdbRating) map.set(r.id, imdbRating);
    });
    return map;
  },
};

module.exports = Info;
