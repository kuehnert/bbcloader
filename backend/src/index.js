const path = require('path');
const crypto = require('crypto');
const fs = require('fs-extra');
const express = require('express');
const cors = require('cors');

// TOKEN_SECRET: use env, otherwise generate once and persist next to the database
if (!process.env.TOKEN_SECRET) {
  const dataDir = path.dirname(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'bbcloader.db'));
  const secretFile = path.join(dataDir, 'token_secret');
  fs.ensureDirSync(dataDir);
  if (!fs.existsSync(secretFile)) {
    fs.writeFileSync(secretFile, crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
  }
  process.env.TOKEN_SECRET = fs.readFileSync(secretFile, 'utf8').trim();
}

require('./db/sqlite');
require('./models/user');
const userRouter = require('./routers/user');
const downloadRouter = require('./routers/download');
const statusRouter = require('./routers/status');
const availableRouter = require('./routers/available');
const fetchAvailable = require('./utils/fetchAvailable');
const { syncEpisodes } = require('./utils/fetchEpisodeList');
const plex = require('./utils/plex');
const log = require('./middleware/log');
const startNextDownload = require('./utils/startDownload');
// A download cut off by a stop or redeploy keeps its partial files, so yt-dlp can resume it;
// other leftovers would only fill the disk
{
  const interrupted = require('./utils/downloadError').recoverInterrupted();
  require('./utils/diskSpace').cleanDownloadDir(interrupted && interrupted.filename, require('./models/download').allFilenames());
}

const app = express();
const port = process.env.PORT || 5000;
global.currentDownload = null;
global.downloadInterval = 1000 * 60 * (Number(process.env.DOWNLOAD_INTERVAL) || 10);
global.downloadsActive = process.env.DOWNLOAD_ACTIVE !== 'false';

app.use(express.json());
if (process.env.CORS_ORIGIN) {
  app.use(cors({ origin: process.env.CORS_ORIGIN }));
}

// API
const api = express.Router();
api.use(log);
api.use(userRouter);
api.use(downloadRouter);
api.use(statusRouter);
api.use(availableRouter);
api.get('/health', (_, res) => res.send({ ok: true }));
app.use('/api', api);
app.use('/api', (_, res) => res.sendStatus(404));

// Frontend (single page app)
const publicDir = process.env.PUBLIC_DIR || path.join(__dirname, '..', 'public');
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir));
  app.get('*', (_, res) => res.sendFile(path.join(publicDir, 'index.html')));
} else {
  console.log(`No frontend found at ${publicDir}, serving API only.`);
}

app.listen(port, () => {
  console.log('Server running on port', port);
});

console.log(`Checking for downloads every ${global.downloadInterval / 1000 / 60} minutes.`);
setInterval(startNextDownload, global.downloadInterval);
startNextDownload();

// Update the list of available programmes and their episode lists once a day
const updateAvailable = () => fetchAvailable().then(syncEpisodes).then(require('./utils/scores').runBackfill).catch((e) => console.error(e.message));
setInterval(updateAvailable, 60 * 60 * 1000);
updateAvailable();
plex.refresh();
require('./utils/volumes').refresh();
require('./utils/version').start();
