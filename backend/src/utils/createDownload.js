const parser = require('fast-html-parser');
const Download = require('../models/download');
const debug = require('./debug');
const plex = require('./plex');

function sentenceCase(str) {
  if (str == null || str === '') return false;
  return str.toString().replace(/\w\S*/g, (txt) => txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase());
}

function dd(n) {
  if (n < 10) {
    return `0${n}`;
  }

  return n;
}

async function getYearForFilm(url) {
  try {
    const response = await fetch(url);
    const root = parser.parse(await response.text());

    const dateInfo = root.querySelector('.episode-metadata').childNodes[1].childNodes[1].rawText;
    if (dateInfo == null) {
      return null;
    }

    const match = dateInfo.match(/\d{4}/);
    const year = match && match[0];
    // console.log('tagdownload year: ', url, year);
    return year;
  } catch (error) {
    // console.error('tagdownload year not found for', url);
    return null;
  }
}

const save = async (download) => {
  if (await plex.hasDownload(download)) {
    console.log(`Already in Plex, not added: ${download.filename || download.programme}`);
    return { error: { code: 'IN_PLEX', keyValue: { url: download.url } } };
  }

  try {
    return { download: Download.create(download) };
  } catch (error) {
    console.error(error.message, download.url);
    return { error };
  }
};

const createDownload = async (url) => {
  debug(`createDownload(${url})`)
  const download = { url, addedAt: new Date() };
  const match = url.match(/episode\/(\w+)\/([\w-]+)-series-(\d+)-(\d+)-(.+)$/);
  const match2 = url.match(/episode\/(\w+)\/([\w-]+)-series-(\d+)-episode-(\d+)/);
  const match3 = url.match(/episode\/(\w+)\/([^/]+)-episode-(\d)$/);

  if (match) {
    // Match /(killing-eve)-series-(2)-(7)-(wide-awake)
    [, download.bbcID, download.programme, download.series, download.episodeNumber, download.episodeTitle] = match;
    download.tagged = true;
  } else if (match2) {
    // Match /(21-again)-series-(1)-episode-(4)
    [, download.bbcID, download.programme, download.series, download.episodeNumber] = match2;
    download.episodeTitle = `Episode ${download.episodeNumber}`;
    download.tagged = true;
  } else if (match3) {
    // Match films: /iplayer/episode/b06whymr/war-and-peace-episode-2
    [, download.bbcID, download.programme, download.episodeNumber] = match3;
    download.series = 1;
    download.episodeTitle = `Episode ${download.episodeNumber}`;
    download.tagged = true;
  }

  if (download.tagged) {
    download.programme = sentenceCase(download.programme.replace(/-/g, ' '));
    download.episodeNumber = +download.episodeNumber;
    download.episodeTitle = sentenceCase(download.episodeTitle.replace(/-/g, ' '));
    download.filename = `${download.programme} S${dd(download.series)}E${dd(download.episodeNumber)} ${download.episodeTitle}`;
    download.isFilm = false;
    download.year = await getYearForFilm(url);

    return save(download);
  }

  const match4 = url.match(/episode\/([^\/]+)(?:\/sign)?\/([^/]+)$/);
  if (match4) {
    // Match films: /iplayer/episode/b0078rmt/lucky-jim
    [, download.bbcID, download.programme] = match4;
    download.programme = sentenceCase(download.programme.replace(/-/g, ' '));
    download.isFilm = true;
    const year = await getYearForFilm(url);

    if (year) {
      download.year = year;
      if (year > -1) {
        download.programme = `${download.programme} (${download.year})`;
      }
    }

    download.filename = download.programme;
    return save(download);
  }

  console.error('Unable to parse URL', url);
  return { error: { code: 2, message: "Unable to parse url", keyValue: { url } } };
};

// Folder and file names: no characters the share does not allow
const safe = (s) => String(s || '').replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();

// Same programme name the URL slug would give, so new files land in the folder of earlier downloads:
// "Mrs. Brown's Boys" -> "Mrs Browns Boys"
const programmeName = (title) => sentenceCase(
  String(title).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/['’]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim(),
) || safe(title);

// Queues an episode picked from the list of available programmes (data from fetchEpisodeList.js).
// Episodes without a season/episode number are queued untagged and must be checked in the queue first,
// like films. A programme with a single unnumbered episode counts as a film.
const createFromEpisode = async (programmeTitle, episode, { single = false } = {}) => {
  const download = {
    url: `https://www.bbc.co.uk/iplayer/episode/${episode.id}`,
    bbcID: episode.id,
    addedAt: new Date(),
  };
  const numbered = episode.series != null && episode.number != null;

  if (numbered) {
    download.programme = programmeName(programmeTitle);
    download.series = episode.series;
    download.episodeNumber = episode.number;
    download.episodeTitle = safe(episode.name) || `Episode ${episode.number}`;
    download.filename = `${download.programme} S${dd(download.series)}E${dd(download.episodeNumber)} ${download.episodeTitle}`;
    download.tagged = true;
    download.isFilm = false;
  } else if (single) {
    const year = (episode.date || '').match(/\d{4}/)?.[0] || null;
    download.programme = year ? `${programmeName(programmeTitle)} (${year})` : programmeName(programmeTitle);
    download.year = year;
    download.filename = download.programme;
    // title and year come from the BBC's own data, so nothing needs checking by hand
    download.tagged = !!year;
    download.isFilm = true;
  } else {
    download.programme = programmeName(programmeTitle);
    // year-style series ("2026/27") have no number Plex would know: checked by hand in the queue
    const where = episode.label ? ` ${episode.label.replace('/', '-')}${episode.number != null ? ` Episode ${episode.number}` : ''}` : '';
    download.episodeTitle = safe(episode.name) || null;
    download.filename = safe(`${download.programme}${where} ${episode.name || (where ? '' : episode.id)}`);
    download.tagged = false;
    download.isFilm = false;
  }

  return save(download);
};

createDownload.fromEpisode = createFromEpisode;

module.exports = createDownload;
