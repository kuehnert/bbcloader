const Download = require('../models/download');
const downloadVideo = require('./downloadVideo');
const { shareAvailable } = require('./shareAvailable');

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

  video.attempts += 1;
  Download.update(video.bbcID, { attempts: video.attempts });
  global.currentDownload = video;
  console.log(`Starting download ${video.url} (attempt ${video.attempts})...`);

  try {
    await downloadVideo(video);
    Download.update(video.bbcID, { downloaded: true, downloadedAt: new Date() });
    global.currentDownload = null;
    startDownload();
  } catch (error) {
    console.error(`Error downloading ${video.url}: ${error.message}`);
    global.currentDownload = null;
  }
};

module.exports = startDownload;
