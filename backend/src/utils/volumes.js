// Free space and writability of the volumes for the status page, measured in the background.
// The NAS is a network share: asking it can take seconds (or block while it spins up or copies a file),
// and the synchronous calls used before froze the whole server meanwhile, so every page
// (queue, finished, ...) waited for it. Now the status page only reads the last measurement.
const fs = require('fs');
const path = require('path');
const diskSpace = require('./diskSpace');

const MAX_AGE = 10 * 1000;
const TIMEOUT = 8 * 1000;

const withTimeout = (promise) => Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(null), TIMEOUT))]);

const space = (dir) => withTimeout(
  fs.promises.statfs(dir).then((s) => ({ free: s.bavail * s.bsize, total: s.blocks * s.bsize })).catch(() => null),
);

const writable = (dir) => withTimeout(
  fs.promises.access(dir, fs.constants.W_OK).then(() => true).catch(() => false),
).then(Boolean);

let snapshot = { at: 0, disk: null, lowSpace: null, shareAvailable: false };
let refreshing = null;

const refresh = () => {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const { DB_PATH, DOWNLOAD_DIR, DESTINATION_TV, DESTINATION_MOVIES } = process.env;
    const [downloads, data, tv, movies] = await Promise.all([
      DOWNLOAD_DIR ? space(DOWNLOAD_DIR) : null,
      DB_PATH ? space(path.dirname(DB_PATH)) : null,
      DESTINATION_TV ? space(DESTINATION_TV) : null,
      DESTINATION_MOVIES ? space(DESTINATION_MOVIES) : null,
    ]);
    const dirs = [DOWNLOAD_DIR, DESTINATION_MOVIES, DESTINATION_TV];
    const shareAvailable = (await Promise.all(dirs.map((d) => (d ? writable(d) : false)))).every(Boolean);
    const disk = { minFree: diskSpace.MIN_FREE, downloads, data, tv, movies };
    snapshot = { at: Date.now(), disk, lowSpace: diskSpace.lowSpaceFrom(disk), shareAvailable };
  })().finally(() => { refreshing = null; });
  return refreshing;
};

// Last measurement, immediately. A new one is started if it is old. Only the very first call waits (briefly).
const get = async () => {
  if (Date.now() - snapshot.at > MAX_AGE) {
    const pending = refresh();
    if (!snapshot.at) await Promise.race([pending, new Promise((r) => setTimeout(r, 1500))]);
  }
  return snapshot;
};

module.exports = { get, refresh };
