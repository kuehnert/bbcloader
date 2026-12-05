const db = require('../db/sqlite');

const MAX_ATTEMPTS = 6;
const BOOLEAN_FIELDS = ['downloaded', 'isFilm', 'tagged', 'inPlex'];
const COLUMNS = [
  'url', 'bbcID', 'addedAt', 'attempts', 'downloaded', 'downloadedAt', 'episodeNumber', 'episodeTitle',
  'filename', 'isFilm', 'orderIndex', 'programme', 'series', 'tagged', 'year', 'inPlex', 'fileSize',
  'lastError', 'lastErrorHint', 'lastErrorLog', 'lastErrorAt',
];

// Convert a DB row into the JSON shape the frontend expects
const fromRow = (row) => {
  if (!row) return null;
  // Leave out empty fields (like MongoDB did), so the frontend's defaults apply
  const d = Object.fromEntries(Object.entries(row).filter(([, v]) => v !== null));
  d._id = String(row.id);
  BOOLEAN_FIELDS.forEach((f) => { d[f] = !!row[f]; });
  return d;
};

// Convert a JS value into something SQLite can store
const toValue = (key, value) => {
  if (value === undefined) return null;
  if (BOOLEAN_FIELDS.includes(key)) return value ? 1 : 0;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'number' && key.endsWith('At')) return new Date(value).toISOString();
  if (typeof value === 'string') return value.trim();
  if (value === false || value === true) return value ? 1 : 0;
  return value;
};

const pickColumns = (obj) => Object.keys(obj).filter((k) => COLUMNS.includes(k) && obj[k] !== undefined);

const Download = {
  findQueue() {
    return db.prepare('SELECT * FROM downloads WHERE downloaded = 0 ORDER BY orderIndex').all().map(fromRow);
  },

  findFinished() {
    return db.prepare('SELECT * FROM downloads WHERE downloaded = 1 ORDER BY downloadedAt DESC').all().map(fromRow);
  },

  findByBbcID(bbcID) {
    return fromRow(db.prepare('SELECT * FROM downloads WHERE bbcID = ?').get(bbcID));
  },

  // bbcID -> downloaded (true: finished, false: in the queue or running)
  states() {
    return new Map(db.prepare('SELECT bbcID, downloaded FROM downloads').all().map((r) => [r.bbcID, !!r.downloaded]));
  },

  allFilenames() {
    return db.prepare('SELECT filename FROM downloads WHERE filename IS NOT NULL').all().map((r) => r.filename);
  },

  findNextDownload() {
    return fromRow(db.prepare(
      'SELECT * FROM downloads WHERE tagged = 1 AND downloaded = 0 AND inPlex = 0 AND attempts < ? ORDER BY orderIndex LIMIT 1',
    ).get(MAX_ATTEMPTS));
  },

  // Throws an error with code 11000 (as MongoDB did) on duplicate url/bbcID
  create(data) {
    const record = { ...data, url: data.url.trim().toLowerCase(), addedAt: data.addedAt || new Date() };
    const keys = pickColumns(record);
    const insert = db.transaction(() => {
      const info = db.prepare(
        `INSERT INTO downloads (${keys.join(', ')}) VALUES (${keys.map((k) => `@${k}`).join(', ')})`,
      ).run(Object.fromEntries(keys.map((k) => [k, toValue(k, record[k])])));
      // new entries go to the end of the queue
      db.prepare('UPDATE downloads SET orderIndex = id WHERE id = ? AND orderIndex IS NULL').run(info.lastInsertRowid);
      return info.lastInsertRowid;
    });

    try {
      const id = insert();
      return fromRow(db.prepare('SELECT * FROM downloads WHERE id = ?').get(id));
    } catch (error) {
      if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        const err = new Error('Duplicate download');
        err.code = 11000;
        err.keyValue = { url: record.url };
        throw err;
      }
      throw error;
    }
  },

  update(bbcID, patch) {
    const keys = pickColumns(patch).filter((k) => k !== 'bbcID');
    if (keys.length > 0) {
      db.prepare(`UPDATE downloads SET ${keys.map((k) => `${k} = @${k}`).join(', ')} WHERE bbcID = @__bbcID`)
        .run({ ...Object.fromEntries(keys.map((k) => [k, toValue(k, patch[k])])), __bbcID: bbcID });
    }
    return this.findByBbcID(bbcID);
  },

  delete(bbcID) {
    const download = this.findByBbcID(bbcID);
    if (download) db.prepare('DELETE FROM downloads WHERE bbcID = ?').run(bbcID);
    return download;
  },

  deleteQueue() {
    return db.prepare('DELETE FROM downloads WHERE downloaded = 0').run().changes;
  },

  deleteAll() {
    return db.prepare('DELETE FROM downloads').run().changes;
  },
};

module.exports = Download;
