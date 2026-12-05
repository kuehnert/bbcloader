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

  // id -> { imdbRating, actors } for the list view. Programmes OMDb does not know are in it too
  // (with no rating), so the list can tell "not found" from "not looked up yet".
  summaries() {
    const map = new Map();
    db.prepare('SELECT id, data FROM available_info').all().forEach((r) => {
      const d = JSON.parse(r.data);
      map.set(r.id, { imdbRating: d.imdbRating || null, actors: (d.actors || []).slice(0, 4) });
    });
    return map;
  },

  has(id) {
    return !!db.prepare('SELECT 1 FROM available_info WHERE id = ?').get(id);
  },

  // OMDb requests made today (limit of the free key: 1000 a day)
  callsToday() {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(`omdbCalls:${new Date().toISOString().slice(0, 10)}`);
    return row ? Number(row.value) : 0;
  },

  countCall() {
    const key = `omdbCalls:${new Date().toISOString().slice(0, 10)}`;
    db.prepare('INSERT INTO settings (key, value) VALUES (?, 1) ON CONFLICT(key) DO UPDATE SET value = CAST(value AS INTEGER) + 1').run(key);
  },
};

module.exports = Info;
