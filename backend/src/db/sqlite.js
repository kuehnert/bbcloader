const path = require('path');
const fs = require('fs-extra');
const Database = require('better-sqlite3');

const dbPath = process.env.DB_PATH || path.join(__dirname, '..', '..', 'data', 'bbcloader.db');
fs.ensureDirSync(path.dirname(dbPath));

// Explain a full disk instead of only crashing with SQLITE_FULL
process.on('uncaughtException', (error) => {
  if (error.code === 'SQLITE_FULL') {
    let free = '';
    try {
      const s = fs.statfsSync(path.dirname(dbPath));
      free = ` Frei: ${((s.bavail * s.bsize) / 1e6).toFixed(0)} MB von ${((s.blocks * s.bsize) / 1e9).toFixed(1)} GB.`;
    } catch (e) { /* ignore */ }
    console.error(`\nKEIN SPEICHERPLATZ: Die Datenbank ${dbPath} kann nicht geschrieben werden.${free}`
      + '\nDer Datenträger hinter DATA_PATH ist voll. Liegt DOWNLOADS_PATH auf demselben Laufwerk, dort aufräumen,'
      + '\nsonst Platz schaffen (bei Docker Desktop: Laufwerk C: bzw. die WSL-Disk).\n');
  }
  console.error(error);
  process.exit(1);
});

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

  CREATE TABLE IF NOT EXISTS available_episodes (
    id        TEXT PRIMARY KEY,
    data      TEXT NOT NULL,
    fetchedAt INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS available_tvdb (
    id        TEXT PRIMARY KEY,
    data      TEXT NOT NULL,
    fetchedAt INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS available_info (
    id        TEXT PRIMARY KEY,
    data      TEXT NOT NULL,
    fetchedAt INTEGER NOT NULL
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

const availableColumns = db.prepare('PRAGMA table_info(available)').all().map((c) => c.name);
if (!availableColumns.includes('kind')) {
  // 'film' for programmes from the films category, otherwise unknown (decided by the number of episodes)
  db.exec('ALTER TABLE available ADD COLUMN kind TEXT');
}

console.log(`SQLite database: ${dbPath}`);

module.exports = db;
