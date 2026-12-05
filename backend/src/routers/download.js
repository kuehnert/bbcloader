const express = require('express');
const router = new express.Router();
const auth = require('../middleware/auth');
const Download = require('../models/download');
const fetchEpisodes = require('../utils/fetchEpisodes');
const createDownload = require('../utils/createDownload');
const startDownload = require('../utils/startDownload');

const formatError = (e) => ({ code: e.code, item: e.keyValue?.url });

// FETCH QUEUE
router.get('/downloads', auth, (req, res) => {
  res.send(Download.findQueue());
});

// FETCH FINISHED
router.get('/finished', auth, (req, res) => {
  res.send(Download.findFinished());
});

// FETCH BATCH.TXT
router.get('/downloads.txt', auth, (req, res) => {
  const txt = Download.findQueue().map((d) => d.url).join('\n');
  res.writeHead(200, { 'Content-Type': 'application/force-download', 'Content-disposition': 'attachment; filename=downloads.txt' });
  res.end(txt);
});

// CREATE
router.post('/downloads', auth, async (req, res) => {
  const { url } = req.body;

  if (!url || typeof url !== 'string') {
    return res.status(400).send({ error: 'url missing' });
  }

  try {
    // Programme page => add all episodes, otherwise individual video
    const urls = url.match(/\/episodes\/|\?seriesId=/) ? await fetchEpisodes(url) : [url];
    const results = [];
    for (const u of urls) {
      results.push(await createDownload(u));
    }

    const downloads = results.map((r) => r.download).filter((d) => d != null);
    const errors = results.map((r) => r.error).filter((e) => e != null).map(formatError);
    res.status(201).send({ downloads, errors });
  } catch (error) {
    console.error(error);
    res.status(500).send({ error: error.message });
  }

  startDownload();
});

// UPDATE
router.patch('/downloads/:id', auth, (req, res) => {
  const ALLOWED = ['attempts', 'episodeNumber', 'episodeTitle', 'filename', 'isFilm', 'orderIndex', 'programme', 'series', 'tagged', 'year', 'inPlex'];
  const IGNORED = ['addedAt', 'bbcID', 'downloaded', 'downloadedAt', 'url', '_id', 'id', '__v', 'fileSize', 'lastError', 'lastErrorHint', 'lastErrorLog', 'lastErrorAt'];
  const updates = Object.keys(req.body).filter((k) => !IGNORED.includes(k));
  const invalid = updates.filter((k) => !ALLOWED.includes(k));

  if (invalid.length > 0) {
    console.log('Invalid attributes', invalid);
    return res.status(400).send({ error: 'Invalid updates' });
  }

  try {
    const patch = Object.fromEntries(updates.map((k) => [k, req.body[k]]));
    const download = Download.findByBbcID(req.params.id) && Download.update(req.params.id, patch);

    if (!download) {
      return res.sendStatus(404);
    }

    res.status(201).send(download);
    startDownload();
  } catch (error) {
    console.error(error);
    res.sendStatus(500);
  }
});

// DELETE ONE
router.delete('/downloads/:id', auth, (req, res) => {
  const result = Download.delete(req.params.id);
  if (result) {
    res.status(201).send(result);
  } else {
    res.sendStatus(404);
  }
});

// DELETE QUEUE (or everything with ?all=true)
router.delete('/downloads', auth, (req, res) => {
  if (req.query.all) {
    console.log('deleting ALL downloads');
    Download.deleteAll();
  } else {
    console.log('deleting downloads in QUEUE');
    Download.deleteQueue();
  }
  res.sendStatus(200);
});

module.exports = router;
