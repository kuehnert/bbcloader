const db = require('../db/sqlite');

// TheTVDB episode lists of the available programmes (only for those with unnumbered specials)
const TvdbCache = {
  get(id) {
    const row = db.prepare('SELECT data, fetchedAt FROM available_tvdb WHERE id = ?').get(id);
    return row ? { ...JSON.parse(row.data), fetchedAt: row.fetchedAt } : null;
  },

  set(id, data) {
    db.prepare(
      'INSERT INTO available_tvdb (id, data, fetchedAt) VALUES (?, ?, ?) '
      + 'ON CONFLICT(id) DO UPDATE SET data = excluded.data, fetchedAt = excluded.fetchedAt',
    ).run(id, JSON.stringify(data), Date.now());
  },
};

module.exports = TvdbCache;
