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
const { isFilm, firstYear, item, runBackfill } = require('../utils/scores');
const plex = require('../utils/plex');
const omdb = require('../utils/omdb');
const numbering = require('../utils/numbering');
const Info = require('../models/info');

// Adds year, kind, Plex state, episode counts and IMDb data to a programme. Counts are null until the BBC
// episode list has been fetched. downloads: bbcID -> finished (see Download.states)
const describe = (a, episodes, summary = null, downloads = new Map()) => {
  const year = firstYear(episodes);
  const { inPlex, plexEpisodes, plexTotal, status } = plex.describeProgramme(a.title, episodes, year);
  // episodes Plex does not have yet, but that are in the queue (or running) or already downloaded
  const missing = episodes && status ? episodes.filter((e) => status[e.id] === 'none') : [];
  return {
    programme: {
      ...a,
      year,
      isFilm: isFilm(a, episodes),
      imdbRating: summary?.imdbRating || null,
      actors: summary?.actors || [],
      infoChecked: !!summary,
      inPlex,
      totalEpisodes: episodes ? episodes.length : null,
      plexEpisodes,
      plexTotal,
      queuedEpisodes: missing.filter((e) => downloads.get(e.id) === false).length,
      loadedEpisodes: missing.filter((e) => downloads.get(e.id) === true).length,
    },
    status,
  };
};

const withPlex = (list) => {
  const lists = Episodes.all();
  const summaries = Info.summaries(); // only what has been looked up before
  const downloads = Download.states();
  return list.map((a) => describe(a, lists.get(a.id), summaries.get(a.id), downloads).programme);
};

router.get('/available', auth, async (req, res) => {
  await plex.refreshInBackground();
  res.send(withPlex(Available.findAll()));
});

// Fetch the list from the BBC now (instead of waiting for the daily update)
router.post('/available/refresh', auth, async (req, res) => {
  await Promise.all([fetchAvailable(true), plex.refresh(true)]);
  syncEpisodes().then(runBackfill); // in the background, takes a while
  res.send(withPlex(Available.findAll()));
});

// All episodes of one programme with their state: in Plex, queued, downloaded
router.get('/available/:id/episodes', auth, async (req, res) => {
  const programme = Available.findAll().find((p) => p.id === req.params.id);
  if (!programme) return res.sendStatus(404);

  try {
    await plex.refreshInBackground();
    const fetched = await getEpisodes(programme.id, req.query.fresh ? 0 : undefined);
    // specials get their Plex / TheTVDB numbers here (needs a request to TheTVDB, so only when the list is opened)
    const episodes = await numbering.assign(programme, fetched, firstYear(fetched));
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
    const { programme: p, isFilm: film } = item(programme, episodes);
    const info = await omdb.getInfo(p, { isFilm: film, force: !!req.query.fresh });
    res.send({ configured: true, ...info });
  } catch (error) {
    console.error(`OMDb ${programme.title}:`, error.message);
    res.status(502).send({ error: error.message });
  }
});

// Scores for the programmes the page shows right now (up to 40), so the list can show them.
// Returns the summaries of the ones now known.
router.post('/available/infos', auth, async (req, res) => {
  if (!omdb.configured()) return res.send({ configured: false, summaries: {} });
  const ids = Array.isArray(req.body.ids) ? req.body.ids.slice(0, 40) : [];
  const lists = Episodes.all();
  const wanted = Available.findAll().filter((p) => ids.includes(p.id));
  await omdb.ensureMany(wanted.map((p) => item(p, lists.get(p.id))));
  const summaries = Info.summaries();
  res.send({ configured: true, summaries: Object.fromEntries(ids.filter((id) => summaries.has(id)).map((id) => [id, summaries.get(id)])) });
});

// Queue the chosen episodes
router.post('/available/:id/download', auth, async (req, res) => {
  const { episodeIds } = req.body;
  if (!Array.isArray(episodeIds) || !episodeIds.length) return res.status(400).send({ error: 'episodeIds missing' });

  const programme = Available.findAll().find((p) => p.id === req.params.id);
  if (!programme) return res.sendStatus(404);

  try {
    const fetched = await getEpisodes(programme.id);
    const episodes = await numbering.assign(programme, fetched, firstYear(fetched));
    const chosen = episodes.filter((e) => episodeIds.includes(e.id));
    const single = isFilm(programme, episodes);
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
