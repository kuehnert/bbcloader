// Free space on the volumes and clean-up of the local download directory.
const fs = require('fs-extra');
const path = require('path');

const MIN_FREE = (Number(process.env.MIN_FREE_GB) || 3) * 1e9;

const space = (dir) => {
  try {
    const s = fs.statfsSync(dir);
    return { free: s.bavail * s.bsize, total: s.blocks * s.bsize };
  } catch (error) {
    return null;
  }
};

const gb = (bytes) => `${(bytes / 1e9).toFixed(1)} GB`;

// yt-dlp's temporary files: unfinished downloads, fragments, half merged files
const TEMP_FILE = /\.(part|ytdl)$|\.part-Frag\d+|\.temp\.\w+$/;

// Deletes leftovers of aborted downloads in DOWNLOAD_DIR. The folder may be on the NAS and
// shared with other files, so only the BBC-Loader's own files are touched: yt-dlp's temporary
// files and files named like a download in the database (knownNames). Files starting with
// keepPrefix stay, so yt-dlp can resume the current video.
const cleanDownloadDir = (keepPrefix = null, knownNames = []) => {
  const dir = process.env.DOWNLOAD_DIR;
  if (!dir || !fs.existsSync(dir)) return 0;
  let freed = 0;
  for (const name of fs.readdirSync(dir)) {
    if (keepPrefix && name.startsWith(`${keepPrefix}.`)) continue;
    const ours = TEMP_FILE.test(name) || knownNames.some((known) => known && name.startsWith(`${known}.`));
    if (!ours) continue;
    const file = path.join(dir, name);
    try {
      const stat = fs.statSync(file);
      if (!stat.isFile()) continue;
      fs.removeSync(file);
      freed += stat.size;
      console.log(`Removed leftover ${file} (${gb(stat.size)})`);
    } catch (error) {
      console.error(`Could not remove ${file}: ${error.message}`);
    }
  }
  return freed;
};

const status = () => {
  const { DB_PATH, DOWNLOAD_DIR, DESTINATION_TV, DESTINATION_MOVIES } = process.env;
  return {
    minFree: MIN_FREE,
    downloads: DOWNLOAD_DIR ? space(DOWNLOAD_DIR) : null,
    data: DB_PATH ? space(path.dirname(DB_PATH)) : null,
    tv: DESTINATION_TV ? space(DESTINATION_TV) : null,
    movies: DESTINATION_MOVIES ? space(DESTINATION_MOVIES) : null,
  };
};

// Reason why there is not enough space to start a download, or null
const lowSpaceFrom = (s) => {
  const checks = [['Download-Ordner', s.downloads], ['Datenbank-Ordner', s.data], ['NAS (Serien)', s.tv], ['NAS (Filme)', s.movies]];
  const full = checks.find(([, v]) => v && v.free < MIN_FREE);
  return full ? `${full[0]}: nur noch ${gb(full[1].free)} frei (mindestens ${gb(MIN_FREE)} nötig)` : null;
};

const lowSpace = () => lowSpaceFrom(status());

module.exports = { space, cleanDownloadDir, status, lowSpace, lowSpaceFrom, gb, MIN_FREE };
