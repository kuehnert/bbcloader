const express = require('express');
const router = new express.Router();
const auth = require('../middleware/auth');
const Available = require('../models/available');
const Episodes = require('../models/episodes');
const Download = require('../models/download');
const fetchAvailable = require('../utils/fetchAvailable');
const { getEpisodes, syncEpisodes } = require('../utils/fetchEpisodeList');
const createDownload = require('../utils/createDownload');
const startDownload = require('../utils/startDownload');
const plex = require('../utils/plex');
const omdb = require('../utils/omdb');
const Info = require('../models/info');

// Year the programme first appeared: earliest release date of its episodes
const firstYear = (episodes) => {
  const years = (episodes || []).map((e) => Number((e.date || '').match(/\d{4}/)?.[0])).filter(Boolean);
  return years.length ? Math.min(...years) : null;
};

// Adds year, Plex status and episode counts (total from the BBC, in Plex) to a programme.
// Counts are null until the BBC episode list has been fetched.
const describe = (a, episodes, imdbRating = null) => {
  const year = firstYear(episodes);
  const { inPlex, plexEpisodes, status } = plex.describeProgramme(a.title, episodes, year);
  return {
    programme: { ...a, year, imdbRating, inPlex, totalEpisodes: episodes ? episodes.length : null, plexEpisodes },
    status,
  };
};

const withPlex = (list) => {
  const lists = Episodes.all();
  const ratings = Info.ratings(); // only what has been looked up before
  return list.map((a) => describe(a, lists.get(a.id), ratings.get(a.id) || null).programme);
};

router.get('/available', auth, async (req, res) => {
  await plex.refreshInBackground();
  res.send(withPlex(Available.findAll()));
});

// Fetch the list from the BBC now (instead of waiting for the daily update)
router.post('/available/refresh', auth, async (req, res) => {
  await Promise.all([fetchAvailable(true), plex.refresh(true)]);
  syncEpisodes(); // in the background, takes a while
  res.send(withPlex(Available.findAll()));
});

// All episodes of one programme with their state: in Plex, queued, downloaded
router.get('/available/:id/episodes', auth, async (req, res) => {
  const programme = Available.findAll().find((p) => p.id === req.params.id);
  if (!programme) return res.sendStatus(404);

  try {
    await plex.refreshInBackground();
    const episodes = await getEpisodes(programme.id, req.query.fresh ? 0 : undefined);
    const { programme: described, status } = describe(programme, episodes);
    res.send({
      programme: described,
      episodes: episodes.map((e) => {
        const download = Download.findByBbcID(e.id);
        return { ...e, plex: status[e.id], queued: !!download && !download.downloaded, downloaded: !!download && download.downloaded };
      }),
    });
  } catch (error) {
    console.error(`Episodes of ${programme.title}:`, error.message);
    res.status(502).send({ error: `Die Folgenliste konnte nicht von der BBC geladen werden: ${error.message}` });
  }
});

// IMDb score, cast etc. (OMDb). Only looked up when asked for, then cached.
router.get('/available/:id/info', auth, async (req, res) => {
  if (!omdb.configured()) return res.send({ configured: false });
  const programme = Available.findAll().find((p) => p.id === req.params.id);
  if (!programme) return res.sendStatus(404);

  try {
    const episodes = Episodes.get(programme.id)?.episodes;
    const info = await omdb.getInfo({ ...programme, year: firstYear(episodes) }, { isFilm: episodes?.length === 1, force: !!req.query.fresh });
    res.send({ configured: true, ...info });
  } catch (error) {
    console.error(`OMDb ${programme.title}:`, error.message);
    res.status(502).send({ error: error.message });
  }
});

// Queue the chosen episodes
router.post('/available/:id/download', auth, async (req, res) => {
  const { episodeIds } = req.body;
  if (!Array.isArray(episodeIds) || !episodeIds.length) return res.status(400).send({ error: 'episodeIds missing' });

  const programme = Available.findAll().find((p) => p.id === req.params.id);
  if (!programme) return res.sendStatus(404);

  try {
    const episodes = await getEpisodes(programme.id);
    const chosen = episodes.filter((e) => episodeIds.includes(e.id));
    const single = episodes.length === 1;
    const results = [];
    for (const e of chosen) {
      results.push(await createDownload.fromEpisode(programme.title, e, { single }));
    }
    const downloads = results.map((r) => r.download).filter((d) => d != null);
    const errors = results.map((r) => r.error).filter((e) => e != null).map((e) => ({ code: e.code, item: e.keyValue?.url }));
    res.status(201).send({ downloads, errors });
    startDownload();
  } catch (error) {
    console.error(error);
    res.status(500).send({ error: error.message });
  }
});

module.exports = router;
