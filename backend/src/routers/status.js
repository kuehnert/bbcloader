const express = require('express');
const router = new express.Router();
const auth = require('../middleware/auth');
const startDownload = require('../utils/startDownload');
const { shareAvailable, getEnv } = require('../utils/shareAvailable');
const debug = require('../utils/debug');
const { checkPublicIP } = require('../utils/publicIP');
const plex = require('../utils/plex');

// FETCH STATUS
router.get('/status', auth, async (req, res) => {
  const { ip, country } = await checkPublicIP();
  const payload = {
    currentDownload: global.currentDownload,
    shareAvailable: shareAvailable(),
    lastUpdate: new Date(),
    downloadsActive: global.downloadsActive,
    env: getEnv(),
    publicIP: ip,
    country,
    requiredCountry: process.env.REQUIRE_COUNTRY || null,
    plex: plex.status(),
  };

  debug(payload);
  res.send(payload);
});

router.post('/toggleDownloads', auth, (req, res) => {
  global.downloadsActive = !global.downloadsActive;
  res.send(global.downloadsActive);
  if (global.downloadsActive) {
    startDownload();
  }
});

module.exports = router;
