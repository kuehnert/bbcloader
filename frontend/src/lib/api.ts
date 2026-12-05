import { jwtDecode } from 'jwt-decode';

export interface Download {
  _id: string;
  bbcID: string;
  url: string;
  programme: string;
  series?: number;
  episodeNumber?: number;
  episodeTitle?: string;
  filename: string;
  attempts: number;
  year?: string;
  tagged: boolean;
  isFilm: boolean;
  downloaded?: boolean;
  downloadedAt?: string;
  inPlex?: boolean;
  fileSize?: number;
  lastError?: string;
  lastErrorHint?: string;
  lastErrorLog?: string;
  lastErrorAt?: string;
}

export interface Progress {
  phase: 'download' | 'merge' | 'move';
  stream: 'video' | 'audio' | null;
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number | null;
  speed: number | null;
  eta: number | null;
}

export interface PlexError {
  message: string;
  code: string | null;
  hint: string | null;
  url: string;
  at: number;
}

export interface Status {
  currentDownload: Download | null;
  progress: Progress | null;
  disk: Record<'downloads' | 'data' | 'tv' | 'movies', { free: number; total: number } | null> & { minFree: number };
  lowSpace: string | null;
  shareAvailable: boolean;
  downloadsActive: boolean;
  lastUpdate: string;
  publicIP: string | null;
  country: string | null;
  requiredCountry: string | null;
  plex: { configured: boolean; ok?: boolean; url?: string; error?: PlexError | null; loadedAt?: number | null; films?: number; shows?: number; episodes?: number };
  omdb: {
    configured: boolean;
    keyHint: string | null;
    last: { ok: boolean; message: string; at: number } | null;
    callsToday: number;
    dailyLimit: number;
    backgroundLimit: number;
    background: { running: boolean; lastRunAt: number | null; fetched: number };
  };
  tvdb: { configured: boolean; keyHint: string | null; last: { ok: boolean; message: string; at: number } | null };
  available: { at: number | null; sources: { source: string; ok: boolean; count?: number; added?: number; error?: string }[] };
  update: {
    version: string | null;
    ref: string;
    lastCheckAt: number | null;
    ok: boolean | null;
    error: string | null;
    latestSha: string | null;
    latestDate: string | null;
    imageReady: boolean | null;
    updateAvailable: boolean | null;
  };
  env: Record<string, string>;
}

export interface Programme {
  id: string;
  title: string;
  synopsis?: string;
  categories: string[];
  addedOn: number;
  inPlex?: boolean;
  // null until the BBC episode list has been fetched
  totalEpisodes?: number | null;
  plexEpisodes?: number;
  // all episodes Plex has of the show, matched to a BBC episode or not (numbering can differ)
  plexTotal?: number;
  imdbRating?: string | null;
  // first year on iPlayer (release date of the earliest episode), null until the episodes are known
  year?: number | null;
  kind?: 'film' | null;
  isFilm?: boolean;
  actors?: string[];
  // false: OMDb has not been asked yet; true: asked (imdbRating is null if it knows nothing)
  infoChecked?: boolean;
  // episodes that are in the queue or running / already downloaded, but not in Plex yet
  queuedEpisodes?: number;
  loadedEpisodes?: number;
}

export interface Info {
  configured: boolean;
  notFound?: boolean;
  imdbID?: string;
  imdbRating?: string | null;
  imdbVotes?: string | null;
  actors?: string[];
  director?: string | null;
  creator?: string | null;
  genre?: string | null;
  year?: string | null;
  plot?: string | null;
  matchedTitle?: string;
}

export interface Episode {
  id: string;
  series: number | null;
  label?: string | null;
  // where the number of a special came from (the BBC gives none)
  numbering?: 'plex' | 'tvdb' | 'inferred' | null;
  number: number | null;
  name: string;
  date: string | null;
  synopsis: string | null;
  plex: 'plex' | 'guess' | 'none';
  queued: boolean;
  downloaded: boolean;
}

export interface User {
  _id: string;
  name: string;
  email: string;
}

const TOKEN_KEY = 'token';

export const getToken = () => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return null;
  try {
    const { exp } = jwtDecode<{ exp?: number }>(token);
    if (exp && exp * 1000 < Date.now()) {
      localStorage.removeItem(TOKEN_KEY);
      return null;
    }
  } catch {
    localStorage.removeItem(TOKEN_KEY);
    return null;
  }
  return token;
};

export const setToken = (token: string | null) => {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem('query-cache');
  }
  window.dispatchEvent(new Event('auth-change'));
};

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T>(path: string, options: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = options;
  const token = getToken();
  const res = await fetch(`/api${path}`, {
    ...rest,
    headers: {
      ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });

  if (res.status === 401) {
    setToken(null);
    throw new ApiError(401, 'Bitte neu anmelden.');
  }
  if (!res.ok) {
    let message = `Fehler ${res.status}`;
    try {
      message = (await res.json()).error || message;
    } catch {
      /* no JSON body */
    }
    throw new ApiError(res.status, message);
  }

  const type = res.headers.get('content-type') || '';
  if (type.includes('application/json')) return res.json();
  return (await res.text()) as T;
}
