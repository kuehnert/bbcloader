// Knows which films, shows and episodes are already in Plex, so they are not downloaded twice.
// Configure with PLEX_URL (e.g. http://192.168.168.2:32400) and PLEX_TOKEN.
const debug = require('./debug');

const CACHE_TIME = 30 * 60 * 1000;

let cache = { movies: new Map(), shows: new Set(), episodes: new Set(), showEpisodes: new Map(), loadedAt: 0, error: null, loading: null };

// "Thatcher: A Very British Revolution" and "thatcher-a-very-british-revolution" become the same key
const normalize = (title = '') => String(title)
  .toLowerCase()
  .normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/\(\d{4}\)/g, '')
  .replace(/&/g, 'and')
  .replace(/^the\s+/, '')
  .replace(/[^a-z0-9]+/g, '');

const configured = () => !!(process.env.PLEX_URL && process.env.PLEX_TOKEN);

const baseUrl = () => (process.env.PLEX_URL || '').replace(/\/$/, '');

const NETWORK_HINT = 'Läuft der Container im VPN, muss das Heimnetz in LAN_SUBNETS stehen '
  + '(wird zu FIREWALL_OUTBOUND_SUBNETS im vpn-Dienst). Läuft Plex auf demselben Windows-PC, '
  + 'muss die Windows-Firewall Port 32400 aus dem Netz zulassen.';

// Turns Node's terse "fetch failed" into something actionable
const describe = (error, path) => {
  const cause = error.cause || {};
  const code = error.name === 'TimeoutError' ? 'TIMEOUT' : cause.code || null;
  const where = `${baseUrl()}${path}`;
  const known = {
    ECONNREFUSED: ['Verbindung abgelehnt', 'Der Rechner ist erreichbar, aber auf dem Port lauscht nichts. Läuft Plex, stimmt der Port (32400)?'],
    ENOTFOUND: ['Rechnername unbekannt', 'Der Name in PLEX_URL lässt sich nicht auflösen. Besser die IP-Adresse eintragen.'],
    EAI_AGAIN: ['DNS-Fehler', 'Der Name in PLEX_URL lässt sich gerade nicht auflösen. Besser die IP-Adresse eintragen.'],
    EHOSTUNREACH: ['Rechner nicht erreichbar', NETWORK_HINT],
    ENETUNREACH: ['Netz nicht erreichbar', NETWORK_HINT],
    ETIMEDOUT: ['Zeitüberschreitung', NETWORK_HINT],
    UND_ERR_CONNECT_TIMEOUT: ['Zeitüberschreitung beim Verbinden', NETWORK_HINT],
    TIMEOUT: ['Plex antwortet nicht rechtzeitig', NETWORK_HINT],
    ECONNRESET: ['Verbindung abgebrochen', 'Plex hat die Verbindung geschlossen. Eventuell https statt http in PLEX_URL verwenden (oder umgekehrt).'],
    UND_ERR_SOCKET: ['Verbindung abgebrochen', 'Plex hat die Verbindung geschlossen. Eventuell https statt http in PLEX_URL verwenden (oder umgekehrt).'],
  };
  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY/.test(code || '')) {
    known[code] = ['Zertifikat passt nicht', 'Plex hat nur ein Zertifikat für *.plex.direct, nicht für die IP-Adresse. Im Heimnetz einfach http:// statt https:// in PLEX_URL verwenden; steht in Plex „Sichere Verbindungen: Erforderlich“, auf „Bevorzugt“ stellen.'];
  }
  const [message, hint] = known[code] || [error.message, cause.message && cause.message !== error.message ? cause.message : null];
  return { message, code, hint, url: where };
};

class PlexError extends Error {
  constructor({ message, code, hint, url }) {
    super(message);
    Object.assign(this, { code, hint, url });
  }
}

const plexGet = async (path) => {
  let res;
  try {
    res = await fetch(`${baseUrl()}${path}`, {
      headers: { Accept: 'application/json', 'X-Plex-Token': process.env.PLEX_TOKEN },
      signal: AbortSignal.timeout(path === '/library/sections' ? 15000 : 120000),
    });
  } catch (error) {
    throw new PlexError(describe(error, path));
  }
  if (!res.ok) {
    const hints = {
      401: ['Token ungültig (HTTP 401)', 'PLEX_TOKEN prüfen: in Plex Web bei einem Titel „Informationen abrufen“ → „XML anzeigen“, der Wert hinter X-Plex-Token= in der Adresse.'],
      403: ['Zugriff verweigert (HTTP 403)', 'Das Token gehört zu einem Konto ohne Zugriff auf diesen Server.'],
    };
    const [message, hint] = hints[res.status] || [`HTTP ${res.status} ${res.statusText}`, null];
    throw new PlexError({ message, code: `HTTP_${res.status}`, hint, url: `${baseUrl()}${path}` });
  }
  try {
    return (await res.json()).MediaContainer || {};
  } catch (error) {
    throw new PlexError({ message: 'Antwort ist kein JSON', code: 'BAD_RESPONSE', hint: 'Zeigt PLEX_URL wirklich auf den Plex-Server (Port 32400)?', url: `${baseUrl()}${path}` });
  }
};

const load = async () => {
  const movies = new Map();
  const shows = new Set();
  const episodes = new Set();
  // show -> "season|episode" -> normalized episode title
  const showEpisodes = new Map();

  const sections = (await plexGet('/library/sections')).Directory || [];
  for (const section of sections) {
    if (section.type === 'movie') {
      for (const m of (await plexGet(`/library/sections/${section.key}/all?type=1`)).Metadata || []) {
        for (const title of [m.title, m.originalTitle].filter(Boolean)) {
          const key = normalize(title);
          movies.set(key, [...(movies.get(key) || []), m.year]);
        }
      }
    } else if (section.type === 'show') {
      for (const s of (await plexGet(`/library/sections/${section.key}/all?type=2`)).Metadata || []) {
        shows.add(normalize(s.title));
        if (s.originalTitle) shows.add(normalize(s.originalTitle));
      }
      for (const e of (await plexGet(`/library/sections/${section.key}/all?type=4`)).Metadata || []) {
        const show = normalize(e.grandparentTitle);
        episodes.add(`${show}|${e.parentIndex}|${e.index}`);
        if (!showEpisodes.has(show)) showEpisodes.set(show, new Map());
        showEpisodes.get(show).set(`${e.parentIndex}|${e.index}`, normalize(e.title));
      }
    }
  }

  return { movies, shows, episodes, showEpisodes };
};

// Loads the Plex library (cached), never throws
const refresh = async (force = false) => {
  if (!configured()) return cache;
  if (!force && Date.now() - cache.loadedAt < CACHE_TIME) return cache;
  if (cache.loading) return cache.loading;

  cache.loading = (async () => {
    try {
      const data = await load();
      cache = { ...data, loadedAt: Date.now(), error: null, loading: null };
      console.log(`Plex library loaded: ${data.movies.size} films, ${data.shows.size} shows, ${data.episodes.size} episodes`);
    } catch (error) {
      const details = { message: error.message, code: error.code || null, hint: error.hint || null, url: error.url || baseUrl(), at: Date.now() };
      console.error(`Error loading Plex library: ${details.message} [${details.code}] ${details.url}${details.hint ? ` (${details.hint})` : ''}`);
      // keep the last known library, retry next time
      cache = { ...cache, loadedAt: cache.loadedAt, error: details, loading: null };
    }
    return cache;
  })();
  return cache.loading;
};

// Is this download (film or episode) already in Plex?
const hasDownload = async (download) => {
  if (!configured()) return false;
  const { movies, episodes } = await refresh();

  if (download.isFilm) {
    const years = movies.get(normalize(download.programme));
    if (!years) return false;
    const year = Number(download.year);
    // with a known year, allow one year difference (release vs. broadcast year)
    const found = !year || years.some((y) => !y || Math.abs(y - year) <= 1);
    debug(`Plex film check ${download.programme} (${download.year}): ${found}`);
    return found;
  }

  return episodes.has(`${normalize(download.programme)}|${download.series}|${download.episodeNumber}`);
};

// Is there a show or film with this title in Plex? (for the list of available programmes)
const hasTitle = (title) => {
  const key = normalize(title);
  return cache.shows.has(key) || cache.movies.has(key);
};

// Number of episodes Plex has of a show
const showEpisodeCount = (title) => cache.showEpisodes.get(normalize(title))?.size || 0;

// Which of the BBC episodes ({ id, series, number, name }) does Plex have?
// Returns { [id]: 'plex' | 'guess' | 'none' }. 'plex': same season and episode number.
// 'guess': numbers differ (the BBC files specials and the like differently), but the episode title is the same.
const matchEpisodes = (title, episodes) => {
  const key = normalize(title);
  const plexEpisodes = cache.showEpisodes.get(key);
  const result = {};

  if (!plexEpisodes) {
    // a film has no episodes in Plex, but may be in the movie library
    const film = episodes.length === 1 && cache.movies.has(key);
    episodes.forEach((e) => { result[e.id] = film ? 'plex' : 'none'; });
    return result;
  }

  const titles = new Set([...plexEpisodes.values()].filter(Boolean));
  episodes.forEach((e) => {
    // "Special: Behind the Scenes" is also tried as "Behind the Scenes"
    const names = [e.name, String(e.name || '').split(/:\s+/).slice(1).join(': ')].map(normalize)
      .filter((n) => n.length >= 4 && !/^episode\d*$/.test(n));
    if (e.series != null && e.number != null && plexEpisodes.has(`${e.series}|${e.number}`)) result[e.id] = 'plex';
    else if (names.some((n) => titles.has(n))) result[e.id] = 'guess';
    else result[e.id] = 'none';
  });
  return result;
};

const status = () => {
  if (!configured()) return { configured: false };
  return {
    configured: true,
    ok: !cache.error && cache.loadedAt > 0,
    url: baseUrl(),
    error: cache.error,
    loadedAt: cache.loadedAt || null,
    films: cache.movies.size,
    shows: cache.shows.size,
    episodes: cache.episodes.size,
  };
};

module.exports = { refresh, hasDownload, hasTitle, showEpisodeCount, matchEpisodes, status, normalize };
