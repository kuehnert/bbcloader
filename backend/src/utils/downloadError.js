// Turns download failures into something a person can act on.
const Download = require('../models/download');
const db = require('../db/sqlite');

const HINTS = [
  [/geo.?restrict|not available (in|from) your (location|country)|only available in the uk|available to (users|viewers) in the uk/i,
    'Die BBC lässt diese Verbindung nicht zu: Der VPN-Server steht nicht in UK/Irland oder wird als VPN erkannt. Anderen Server versuchen (SERVER_CITIES im vpn-Dienst) und den vpn-Container neu starten.'],
  [/HTTP Error 403|Forbidden/i,
    'Zugriff verweigert (HTTP 403). Meist erkennt die BBC den VPN-Server; ein anderer Server hilft oft.'],
  [/HTTP Error 404|no longer available|has expired|not currently available|is not available/i,
    'Die Sendung ist im iPlayer nicht (mehr) verfügbar.'],
  [/No space left on device|ENOSPC/i,
    'Kein Speicherplatz mehr frei, entweder im Download-Ordner (DOWNLOADS_PATH) oder auf dem NAS.'],
  [/EACCES|EPERM|Permission denied|read-only file system|EROFS/i,
    'Keine Schreibrechte im Zielordner. NAS-Freigabe und NAS_UID/NAS_GID prüfen.'],
  [/EHOSTDOWN|EHOSTUNREACH|ENOTCONN|EIO|Stale file handle|Host is down/i,
    'Das NAS war beim Kopieren nicht erreichbar. Beim nächsten Versuch geht es von vorn los.'],
  [/timed out|Connection reset|getaddrinfo|Temporary failure in name resolution|Unable to download (webpage|JSON)|Network is unreachable|IncompleteRead|Read timed out/i,
    'Netzwerkproblem beim Laden. Wird automatisch erneut versucht; tritt es dauernd auf, die VPN-Verbindung prüfen.'],
  [/Unsupported URL/i, 'Dieser Link wird von yt-dlp nicht unterstützt.'],
  [/No video formats found|Requested format is not available/i,
    'Die BBC liefert für diese Sendung keine passenden Videoformate. Eventuell hilft ein yt-dlp-Update (Container neu starten).'],
  [/SIGKILL|code 137/i,
    'yt-dlp wurde hart beendet, meist weil der Container gestoppt wurde oder der Arbeitsspeicher voll war.'],
  [/SIGTERM|code 143/i, 'yt-dlp wurde beendet, weil der Container gestoppt oder neu gestartet wurde.'],
  [/ffmpeg/i, 'Fehler beim Zusammenfügen von Video und Ton (ffmpeg).'],
];

const hintFor = (text) => (HINTS.find(([re]) => re.test(text)) || [])[1] || null;

// Saves the reason of a failed attempt with the download
const recordFailure = (video, error) => {
  const log = error.log || [];
  const message = error.message || String(error);
  Download.update(video.bbcID, {
    lastError: message,
    lastErrorHint: hintFor(`${message}\n${log.join('\n')}`),
    lastErrorLog: log.length ? log.join('\n') : null,
    lastErrorAt: new Date(),
  });
};

// The running download is remembered, so a restart can tell why it stopped
const RUNNING_KEY = 'runningDownload';
const setRunning = (bbcID) => {
  if (bbcID) {
    db.prepare(`INSERT INTO settings (key, value) VALUES ('${RUNNING_KEY}', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(bbcID);
  } else {
    db.prepare(`DELETE FROM settings WHERE key = '${RUNNING_KEY}'`).run();
  }
};

// Called at start-up: a download that was running when the server stopped gets a reason
const recoverInterrupted = () => {
  const row = db.prepare(`SELECT value FROM settings WHERE key = '${RUNNING_KEY}'`).get();
  if (!row) return null;
  const video = Download.findByBbcID(row.value);
  if (video && !video.downloaded) {
    console.log(`Download was interrupted by a restart: ${video.filename}`);
    Download.update(video.bbcID, {
      attempts: Math.max(0, (video.attempts || 1) - 1), // a restart is not the video's fault
      lastError: 'Abgebrochen, weil der Server während des Downloads neu gestartet oder gestoppt wurde',
      lastErrorHint: 'Kein Fehler der Sendung, zählt nicht als Fehlversuch. Der Download wird beim nächsten Durchlauf fortgesetzt.',
      lastErrorLog: null,
      lastErrorAt: new Date(),
    });
  }
  setRunning(null);
  return video && !video.downloaded ? video : null;
};

module.exports = { recordFailure, setRunning, recoverInterrupted, hintFor };
