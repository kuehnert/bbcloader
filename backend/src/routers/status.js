const express = require('express');
const router = new express.Router();
const auth = require('../middleware/auth');
const startDownload = require('../utils/startDownload');
const { shareAvailable, getEnv } = require('../utils/shareAvailable');
const debug = require('../utils/debug');
const { checkPublicIP } = require('../utils/publicIP');
const plex = require('../utils/plex');
const progress = require('../utils/progress');
const diskSpace = require('../utils/diskSpace');
const omdb = require('../utils/omdb');
const version = require('../utils/version');

// FETCH STATUS
router.get('/status', auth, async (req, res) => {
  const { ip, country } = await checkPublicIP();
  const payload = {
    currentDownload: global.currentDownload,
    progress: global.currentDownload ? progress.get() : null,
    disk: diskSpace.status(),
    lowSpace: diskSpace.lowSpace(),
    shareAvailable: shareAvailable(),
    lastUpdate: new Date(),
    downloadsActive: global.downloadsActive,
    env: getEnv(),
    publicIP: ip,
    country,
    requiredCountry: process.env.REQUIRE_COUNTRY || null,
    plex: plex.status(),
    omdb: omdb.status(),
    update: version.status(),
  };

  debug(payload);
  res.send(payload);
});

router.post('/plex/refresh', auth, async (req, res) => {
  await plex.refresh(true);
  res.send(plex.status());
});

router.post('/omdb/test', auth, async (req, res) => {
  res.send(await omdb.test());
});

router.post('/update/check', auth, async (req, res) => {
  res.send(await version.check());
});

router.post('/toggleDownloads', auth, (req, res) => {
  global.downloadsActive = !global.downloadsActive;
  res.send(global.downloadsActive);
  if (global.downloadsActive) {
    startDownload();
  }
});

module.exports = router;
