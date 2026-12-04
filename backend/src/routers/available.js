const express = require('express');
const router = new express.Router();
const auth = require('../middleware/auth');
const Available = require('../models/available');
const fetchAvailable = require('../utils/fetchAvailable');

router.get('/available', auth, (req, res) => {
  res.send(Available.findAll());
});

// Fetch the list from the BBC now (instead of waiting for the daily update)
router.post('/available/refresh', auth, async (req, res) => {
  await fetchAvailable(true);
  res.send(Available.findAll());
});

module.exports = router;
