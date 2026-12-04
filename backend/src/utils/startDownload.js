const Download = require('../models/download');
const downloadVideo = require('./downloadVideo');
const { shareAvailable } = require('./shareAvailable');
const { countryOk, checkPublicIP } = require('./publicIP');
const plex = require('./plex');
const progress = require('./progress');
const { recordFailure, setRunning } = require('./downloadError');
const diskSpace = require('./diskSpace');

// Starts the next queued download, unless one is already running.
const startDownload = async () => {
  if (!global.downloadsActive) {
    return console.log('Downloading inactive');
  }

  if (!shareAvailable()) {
    return console.error('Share not mounted or not writable. Skipping downloads.');
  }

  if (global.currentDownload != null) {
    return console.log('Download in progress. Skipping.');
  }

  const video = Download.findNextDownload();
  if (video == null) {
    return console.log('No download in list');
  }

  // remove leftovers of other videos, keep this video's partial files so yt-dlp can resume
  diskSpace.cleanDownloadDir(video.filename, Download.allFilenames());
  const full = diskSpace.lowSpace();
  if (full) {
    return console.error(`Not enough disk space, skipping downloads. ${full}`);
  }

  if (!(await countryOk())) {
    const { ip, country, error } = await checkPublicIP();
    return console.error(`VPN check failed (required ${process.env.REQUIRE_COUNTRY}, got ${country || 'none'}, IP ${ip || '-'}${error ? `, ${error}` : ''}). Skipping downloads.`);
  }

  // Plex may have got it in the meantime: mark it and go on with the next one
  if (await plex.hasDownload(video)) {
    console.log(`Already in Plex, skipping: ${video.filename}`);
    Download.update(video.bbcID, { inPlex: true });
    return startDownload();
  }

  if (global.currentDownload != null) {
    return console.log('Download in progress. Skipping.');
  }

  video.attempts += 1;
  Download.update(video.bbcID, { attempts: video.attempts });
  global.currentDownload = video;
  console.log(`Starting download ${video.url} (attempt ${video.attempts})...`);

  progress.start();
  setRunning(video.bbcID);
  try {
    const { fileSize } = await downloadVideo(video);
    Download.update(video.bbcID, { downloaded: true, downloadedAt: new Date(), fileSize });
    setRunning(null);
    global.currentDownload = null;
    progress.clear();
    startDownload();
  } catch (error) {
    console.error(`Error downloading ${video.url} (attempt ${video.attempts}): ${error.message}`);
    if (error.stack && !error.log) console.error(error.stack);
    try {
      recordFailure(video, error);
    } catch (e) {
      console.error('Could not save the error:', e.message);
    }
    setRunning(null);
    global.currentDownload = null;
    progress.clear();
  }
};

module.exports = startDownload;
