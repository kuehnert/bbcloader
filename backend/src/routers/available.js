const express = require('express');
const router = new express.Router();
const auth = require('../middleware/auth');
const Available = require('../models/available');
const fetchAvailable = require('../utils/fetchAvailable');
const plex = require('../utils/plex');

const withPlex = (list) => list.map((a) => ({ ...a, inPlex: plex.hasTitle(a.title) }));

router.get('/available', auth, async (req, res) => {
  await plex.refresh();
  res.send(withPlex(Available.findAll()));
});

// Fetch the list from the BBC now (instead of waiting for the daily update)
router.post('/available/refresh', auth, async (req, res) => {
  await Promise.all([fetchAvailable(true), plex.refresh(true)]);
  res.send(withPlex(Available.findAll()));
});

module.exports = router;
