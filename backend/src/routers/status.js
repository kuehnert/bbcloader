const express = require('express');
const router = new express.Router();
const auth = require('../middleware/auth');
const startDownload = require('../utils/startDownload');
const { getEnv } = require('../utils/shareAvailable');
const volumes = require('../utils/volumes');
const debug = require('../utils/debug');
const { checkPublicIP } = require('../utils/publicIP');
const plex = require('../utils/plex');
const progress = require('../utils/progress');
const omdb = require('../utils/omdb');
const version = require('../utils/version');
const fetchAvailable = require('../utils/fetchAvailable');
const tvdb = require('../utils/tvdb');

// FETCH STATUS
router.get('/status', auth, async (req, res) => {
  const [{ ip, country }, vol] = await Promise.all([checkPublicIP(), volumes.get()]);
  const payload = {
    currentDownload: global.currentDownload,
    progress: global.currentDownload ? progress.get() : null,
    disk: vol.disk,
    lowSpace: vol.lowSpace,
    shareAvailable: vol.shareAvailable,
    lastUpdate: new Date(),
    downloadsActive: global.downloadsActive,
    env: getEnv(),
    publicIP: ip,
    country,
    requiredCountry: process.env.REQUIRE_COUNTRY || null,
    plex: plex.status(),
    omdb: omdb.status(),
    update: version.status(),
    available: fetchAvailable.status(),
    tvdb: tvdb.status(),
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

router.post('/tvdb/test', auth, async (req, res) => {
  res.send(await tvdb.test());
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
