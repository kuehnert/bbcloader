const db = require('../db/sqlite');

const fromRow = (row) => ({ ...row, categories: JSON.parse(row.categories || '[]') });

const Available = {
  findAll() {
    return db.prepare('SELECT * FROM available ORDER BY addedOn DESC, title COLLATE NOCASE').all().map(fromRow);
  },

  // Inserts programmes not seen before, returns the number of new ones.
  // kind ('film' or null) is also set on programmes we already have.
  addNew(programmes, addedOn, kind = null) {
    const insert = db.prepare(
      'INSERT OR IGNORE INTO available (id, title, synopsis, categories, addedOn, kind) VALUES (?, ?, ?, ?, ?, ?)',
    );
    const setKind = db.prepare('UPDATE available SET kind = ? WHERE id = ? AND (kind IS NULL OR kind != ?)');
    const run = db.transaction(() => programmes.reduce((count, p) => {
      const added = insert.run(p.id, p.title, p.synopsis || null, JSON.stringify(p.categories || []), addedOn, kind).changes;
      if (kind && !added) setKind.run(kind, p.id, kind);
      return count + added;
    }, 0));
    return run();
  },

  // per source ('group:p05pn9jr', 'category:films'), so a failing source is retried without refetching the others
  getLastCheck(source) {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(`availableLastCheck:${source}`);
    return row ? Number(row.value) : 0;
  },

  setLastCheck(source, time) {
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(`availableLastCheck:${source}`, String(time));
  },
};

module.exports = Available;
