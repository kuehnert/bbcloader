const path = require('path');
const fs = require('fs-extra');
const Database = require('better-sqlite3');

const dbPath = process.env.DB_PATH || path.join(__dirname, '..', '..', 'data', 'bbcloader.db');
fs.ensureDirSync(path.dirname(dbPath));

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    email      TEXT NOT NULL UNIQUE,
    password   TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tokens (
    token      TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS downloads (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    url           TEXT NOT NULL UNIQUE,
    bbcID         TEXT NOT NULL UNIQUE,
    addedAt       TEXT NOT NULL,
    attempts      INTEGER NOT NULL DEFAULT 0,
    downloaded    INTEGER NOT NULL DEFAULT 0,
    downloadedAt  TEXT,
    episodeNumber INTEGER,
    episodeTitle  TEXT,
    filename      TEXT,
    isFilm        INTEGER NOT NULL DEFAULT 0,
    orderIndex    INTEGER,
    programme     TEXT,
    series        INTEGER,
    tagged        INTEGER NOT NULL DEFAULT 0,
    year          TEXT
  );

  CREATE TABLE IF NOT EXISTS available (
    id         TEXT PRIMARY KEY,
    title      TEXT NOT NULL,
    synopsis   TEXT,
    categories TEXT NOT NULL DEFAULT '[]',
    addedOn    INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT
  );

  CREATE INDEX IF NOT EXISTS downloads_queue ON downloads (downloaded, tagged, orderIndex);
`);

// Migrations for databases created by older versions
const columns = db.prepare('PRAGMA table_info(downloads)').all().map((c) => c.name);
if (!columns.includes('inPlex')) {
  db.exec('ALTER TABLE downloads ADD COLUMN inPlex INTEGER NOT NULL DEFAULT 0');
}
if (!columns.includes('fileSize')) {
  db.exec('ALTER TABLE downloads ADD COLUMN fileSize INTEGER');
}
for (const column of ['lastError', 'lastErrorHint', 'lastErrorLog', 'lastErrorAt']) {
  if (!columns.includes(column)) db.exec(`ALTER TABLE downloads ADD COLUMN ${column} TEXT`);
}

console.log(`SQLite database: ${dbPath}`);

module.exports = db;
