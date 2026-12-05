const db = require('../db/sqlite');

// Episode lists of the available programmes (fetched from the BBC, see utils/fetchEpisodeList.js)
const Episodes = {
  get(id) {
    const row = db.prepare('SELECT data, fetchedAt FROM available_episodes WHERE id = ?').get(id);
    return row ? { episodes: JSON.parse(row.data), fetchedAt: row.fetchedAt } : null;
  },

  set(id, episodes) {
    db.prepare(
      'INSERT INTO available_episodes (id, data, fetchedAt) VALUES (?, ?, ?) '
      + 'ON CONFLICT(id) DO UPDATE SET data = excluded.data, fetchedAt = excluded.fetchedAt',
    ).run(id, JSON.stringify(episodes), Date.now());
  },

  // id -> episodes, for all programmes
  all() {
    return new Map(db.prepare('SELECT id, data FROM available_episodes').all().map((r) => [r.id, JSON.parse(r.data)]));
  },

  // id -> time of the last fetch
  fetchedAt() {
    return new Map(db.prepare('SELECT id, fetchedAt FROM available_episodes').all().map((r) => [r.id, r.fetchedAt]));
  },
};

module.exports = Episodes;
