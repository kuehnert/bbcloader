const db = require('../db/sqlite');

const fromRow = (row) => ({ ...row, categories: JSON.parse(row.categories || '[]') });

const Available = {
  findAll() {
    return db.prepare('SELECT * FROM available ORDER BY addedOn DESC, title COLLATE NOCASE').all().map(fromRow);
  },

  // Inserts programmes not seen before, returns the number of new ones
  addNew(programmes, addedOn) {
    const insert = db.prepare(
      'INSERT OR IGNORE INTO available (id, title, synopsis, categories, addedOn) VALUES (?, ?, ?, ?, ?)',
    );
    const run = db.transaction(() => programmes.reduce(
      (count, p) => count + insert.run(p.id, p.title, p.synopsis || null, JSON.stringify(p.categories || []), addedOn).changes,
      0,
    ));
    return run();
  },

  getLastCheck() {
    const row = db.prepare("SELECT value FROM settings WHERE key = 'availableLastCheck'").get();
    return row ? Number(row.value) : 0;
  },

  setLastCheck(time) {
    db.prepare("INSERT INTO settings (key, value) VALUES ('availableLastCheck', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(String(time));
  },
};

module.exports = Available;
