import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, ExternalLink, ListChecks, RefreshCw, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import EpisodePicker from '@/components/EpisodePicker';
import { Input } from '@/components/ui/input';
import { api, type Programme } from '@/lib/api';
import { useAvailable, useRefreshAvailable } from '@/lib/queries';
import { useStoredState } from '@/lib/useStoredState';
import { cn, formatDay, withYear } from '@/lib/utils';

const PAGE = 30;
const LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const letterOf = (title: string) => {
  const c = title.trim().charAt(0).toUpperCase();
  return c >= 'A' && c <= 'Z' ? c : '#';
};

type Kind = 'all' | 'series' | 'films';
type PlexFilter = 'all' | 'partial' | 'none' | 'complete';
type Sort = 'new' | 'title' | 'score';

interface Filters {
  query: string;
  kind: Kind;
  plex: PlexFilter;
  genre: string;
  letter: string;
  onlyNew: boolean;
  // minimum IMDb score as text ('' = any, 'none' = no score known)
  score: string;
  sort: Sort;
  page: number;
}
const DEFAULTS: Filters = { query: '', kind: 'all', plex: 'all', genre: '', letter: '', onlyNew: false, score: '', sort: 'new', page: 1 };

// While the episodes are unknown, a programme counts as both
const kindMatches = (p: Programme, kind: Kind) =>
  kind === 'all' || (kind === 'films' ? !!p.isFilm || p.totalEpisodes == null : !p.isFilm);

const complete = (p: Programme) => p.totalEpisodes != null && p.totalEpisodes > 0 && (p.plexEpisodes ?? 0) >= p.totalEpisodes;
const inPlex = (p: Programme) => !!p.inPlex || (p.plexEpisodes ?? 0) > 0;
// some episodes are in Plex, but not all (or not known yet): new episodes may have come out
const partial = (p: Programme) => inPlex(p) && !complete(p);
const score = (p: Programme) => (p.imdbRating ? Number(p.imdbRating) : null);

const selectClass =
  'h-11 rounded-md bg-night px-3 text-paper ring-1 ring-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal';

function Counts({ p }: { p: Programme }) {
  const inPlexCount = p.plexEpisodes ?? 0;
  const queued = p.queuedEpisodes ?? 0;
  const loaded = p.loadedEpisodes ?? 0;

  if (p.isFilm) {
    const status = complete(p) ? 'in Plex ✔' : queued ? 'in Downloads' : loaded ? 'geladen, noch nicht in Plex' : 'noch nicht in Plex';
    return <span className={cn(complete(p) ? 'text-ok' : queued || loaded ? 'text-signal' : 'text-muted')}>Film, {status}</span>;
  }
  if (p.totalEpisodes == null) {
    return <span className="text-muted">{inPlexCount > 0 ? `${inPlexCount} Episoden in Plex, Gesamtzahl wird noch ermittelt` : 'Episodenzahl wird noch ermittelt'}</span>;
  }
  const done = complete(p);
  // everything is in Plex, on its way or already downloaded
  const covered = !done && inPlexCount + queued + loaded >= p.totalEpisodes;
  return (
    <span className={cn(done ? 'text-ok' : covered ? 'text-signal' : inPlexCount > 0 ? 'text-cyan' : 'text-muted')}>
      {p.totalEpisodes} {p.totalEpisodes === 1 ? 'Episode' : 'Episoden'}, {inPlexCount} in Plex
      {inPlexCount === 0 && (p.plexTotal ?? 0) > 0 && ` zuzuordnen (Plex hat ${p.plexTotal} mit anderer Nummerierung)`}
      {queued > 0 && `, ${queued} in Downloads`}
      {loaded > 0 && `, ${loaded} geladen`}
      {done && ' ✔'}
    </span>
  );
}

function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        'h-11 cursor-pointer rounded-md px-4 font-bold ring-1 ring-line',
        checked ? 'bg-signal text-night ring-signal' : 'bg-panel text-paper hover:bg-line',
      )}
    >
      {children}
    </button>
  );
}

function Pagination({ page, pages, onChange }: { page: number; pages: number; onChange: (page: number) => void }) {
  if (pages <= 1) return null;
  // 1 … 4 5 [6] 7 8 … 20
  const numbers = [...new Set([1, 2, page - 2, page - 1, page, page + 1, page + 2, pages - 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  return (
    <nav aria-label="Seiten" className="mt-4 flex flex-wrap items-center justify-center gap-1">
      <Button size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Vorherige Seite">
        <ChevronLeft />
      </Button>
      {numbers.map((n, i) => (
        <span key={n} className="contents">
          {i > 0 && n - numbers[i - 1] > 1 && <span aria-hidden className="px-1 text-muted">…</span>}
          <button
            type="button"
            aria-current={n === page ? 'page' : undefined}
            onClick={() => onChange(n)}
            className={cn('h-10 min-w-10 cursor-pointer rounded-md px-2 font-bold', n === page ? 'bg-signal text-night' : 'text-paper hover:bg-panel')}
          >
            {n}
          </button>
        </span>
      ))}
      <Button size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)} aria-label="Nächste Seite">
        <ChevronRight />
      </Button>
    </nav>
  );
}

export default function Available() {
  const { data, isLoading, error } = useAvailable();
  const refresh = useRefreshAvailable();
  const qc = useQueryClient();
  const [f, set] = useStoredState<Filters>('programm-filter', DEFAULTS);
  const [picked, setPicked] = useState<Programme | null>(null);
  const top = useRef<HTMLDivElement>(null);
  // changing a filter goes back to page 1
  const filter = (patch: Partial<Filters>) => set({ ...patch, page: 1 });

  const newest = data?.reduce((max, p) => Math.max(max, p.addedOn), 0);
  const genres = useMemo(() => [...new Set((data || []).flatMap((p) => p.categories))].sort((a, b) => a.localeCompare(b)), [data]);

  // everything except the letter, so the letter bar can grey out letters without matches
  const matching = useMemo(() => {
    const q = f.query.trim().toLowerCase();
    const min = f.score && f.score !== 'none' ? Number(f.score) : null;
    const list = (data || []).filter((p) => {
      const s = score(p);
      return (
        kindMatches(p, f.kind) &&
        (!f.onlyNew || p.addedOn === newest) &&
        (f.plex === 'all' ||
          (f.plex === 'partial' && partial(p)) ||
          (f.plex === 'none' && !inPlex(p)) ||
          (f.plex === 'complete' && complete(p))) &&
        (!f.genre || p.categories.includes(f.genre)) &&
        (min == null || (s != null && s >= min)) &&
        (f.score !== 'none' || s == null) &&
        (!q ||
          p.title.toLowerCase().includes(q) ||
          p.categories.some((c) => c.toLowerCase().includes(q)) ||
          (p.actors || []).some((a) => a.toLowerCase().includes(q)))
      );
    });
    if (f.sort === 'title') return [...list].sort((a, b) => a.title.localeCompare(b.title));
    if (f.sort === 'score') return [...list].sort((a, b) => (score(b) ?? -1) - (score(a) ?? -1) || a.title.localeCompare(b.title));
    return list;
  }, [data, f.query, f.kind, f.onlyNew, f.plex, f.genre, f.score, f.sort, newest]);

  const letters = useMemo(() => new Set(matching.map((p) => letterOf(p.title))), [matching]);
  const filtered = useMemo(() => (f.letter ? matching.filter((p) => letterOf(p.title) === f.letter) : matching), [matching, f.letter]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const page = Math.min(f.page, pages);
  const visible = filtered.slice((page - 1) * PAGE, page * PAGE);

  const goTo = (n: number) => {
    set({ page: n });
    top.current?.scrollIntoView({ block: 'start' });
  };

  // Scores of what is on the page: asked from OMDb once, then the server keeps them
  const asked = useRef(new Set<string>());
  const omdbOff = useRef(false);
  const visibleKey = visible.map((p) => p.id).join(',');
  useEffect(() => {
    if (omdbOff.current) return;
    const ids = visible.filter((p) => !p.infoChecked && !asked.current.has(p.id)).map((p) => p.id);
    if (!ids.length) return;
    ids.forEach((id) => asked.current.add(id));
    api<{ configured: boolean; summaries: Record<string, { imdbRating: string | null; actors: string[] }> }>('/available/infos', {
      method: 'POST',
      json: { ids },
    })
      .then(({ configured, summaries }) => {
        if (!configured) omdbOff.current = true;
        qc.setQueryData<Programme[]>(['available'], (list) =>
          list?.map((p) => (summaries[p.id] ? { ...p, imdbRating: summaries[p.id].imdbRating, actors: summaries[p.id].actors, infoChecked: true } : p)),
        );
      })
      .catch(() => ids.forEach((id) => asked.current.delete(id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleKey]);

  return (
    <section aria-labelledby="available-heading">
      <div ref={top} className="flex scroll-mt-4 flex-wrap items-end gap-4">
        <div className="flex-1">
          <h1 id="available-heading" className="text-3xl font-bold">
            Programm
          </h1>
          <p className="mt-1 text-muted">
            Serien (Box Sets) und Filme der BBC, einmal täglich aktualisiert.
            {newest ? ` Neueste Einträge vom ${formatDay(newest)}.` : ''}
          </p>
        </div>
        <Button onClick={() => refresh.mutate()} disabled={refresh.isPending}>
          <RefreshCw className={cn(refresh.isPending && 'animate-spin')} />
          {refresh.isPending ? 'Lädt von der BBC…' : 'Jetzt aktualisieren'}
        </Button>
      </div>

      <div className="mt-6 inline-flex rounded-md ring-1 ring-line" role="group" aria-label="Serien oder Filme">
        {(['all', 'series', 'films'] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={f.kind === k}
            onClick={() => filter({ kind: k })}
            className={cn(
              'h-11 cursor-pointer px-5 font-bold first:rounded-l-md last:rounded-r-md',
              f.kind === k ? 'bg-signal text-night' : 'bg-panel text-paper hover:bg-line',
            )}
          >
            {k === 'all' ? 'Alle' : k === 'series' ? 'Serien' : 'Filme'}
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-3">
        <div className="relative min-w-64 flex-1">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted" />
          <Input
            type="search"
            placeholder="Titel, Genre oder Schauspieler suchen"
            aria-label="Titel, Genre oder Schauspieler suchen"
            className="pl-10"
            value={f.query}
            onChange={(e) => filter({ query: e.target.value })}
          />
        </div>
        <Toggle checked={f.onlyNew} onChange={(v) => filter({ onlyNew: v })}>
          Nur neue
        </Toggle>
        <select aria-label="Nach Genre filtern" className={selectClass} value={f.genre} onChange={(e) => filter({ genre: e.target.value })}>
          <option value="">Alle Genres</option>
          {genres.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <select aria-label="Nach Plex-Stand filtern" className={selectClass} value={f.plex} onChange={(e) => filter({ plex: e.target.value as PlexFilter })}>
          <option value="all">Plex: alle</option>
          <option value="partial">Unvollständig in Plex</option>
          <option value="none">Noch nicht in Plex</option>
          <option value="complete">Komplett in Plex</option>
        </select>
        <select aria-label="Nach IMDb-Score filtern" className={selectClass} value={f.score} onChange={(e) => filter({ score: e.target.value })}>
          <option value="">IMDb: alle</option>
          {[5, 6, 7, 8, 9].map((n) => (
            <option key={n} value={n}>
              IMDb ab {n},0
            </option>
          ))}
          <option value="none">Ohne Score</option>
        </select>
        <select aria-label="Sortierung" className={selectClass} value={f.sort} onChange={(e) => filter({ sort: e.target.value as Sort })}>
          <option value="new">Neueste zuerst</option>
          <option value="title">Titel A–Z</option>
          <option value="score">Beste Bewertung</option>
        </select>
      </div>

      <div className="mt-3 flex flex-wrap gap-1" role="group" aria-label="Nach Anfangsbuchstaben filtern">
        <button
          type="button"
          aria-pressed={f.letter === ''}
          onClick={() => filter({ letter: '' })}
          className={cn('h-9 min-w-9 cursor-pointer rounded-md px-2 font-bold', f.letter === '' ? 'bg-signal text-night' : 'text-paper hover:bg-panel')}
        >
          Alle
        </button>
        {LETTERS.map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={f.letter === l}
            disabled={!letters.has(l)}
            onClick={() => filter({ letter: f.letter === l ? '' : l })}
            className={cn(
              'h-9 min-w-9 cursor-pointer rounded-md px-2 font-bold disabled:cursor-default disabled:opacity-30',
              f.letter === l ? 'bg-signal text-night' : 'text-paper enabled:hover:bg-panel',
            )}
          >
            {l}
          </button>
        ))}
      </div>

      {data && data.length > 0 && (
        <p className="mt-3 text-[0.95rem] text-muted">
          {filtered.length} Treffer
          {filtered.length !== data.length && ` von ${data.length}`}
          {pages > 1 && `, Seite ${page} von ${pages}`}
        </p>
      )}

      <div className="mt-2 overflow-hidden rounded-lg ring-1 ring-line">
        {isLoading && <p className="p-4 text-muted">Lädt…</p>}
        {error && <p className="p-4 text-alarm">Die Liste konnte nicht geladen werden: {error.message}</p>}
        {data?.length === 0 && (
          <p className="p-6 text-muted">Noch keine Sendungen geladen. Mit „Jetzt aktualisieren“ holst du die Liste von der BBC.</p>
        )}
        {data && data.length > 0 && filtered.length === 0 && <p className="p-6 text-muted">Keine Sendung passt zu diesem Filter.</p>}
        <ul className="divide-y divide-line">
          {visible.map((p) => (
            <li
              key={p.id}
              onClick={() => setPicked(p)}
              className="flex cursor-pointer flex-wrap items-start gap-x-6 gap-y-2 px-4 py-4 hover:bg-panel/50"
            >
              <div className="min-w-0 flex-1 basis-80">
                <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-bold">{withYear(p.title, p.year)}</span>
                  {p.imdbRating && (
                    <span className="font-bold text-signal" title="IMDb-Score">
                      ★ {p.imdbRating}
                    </span>
                  )}
                  {p.addedOn === newest && <span className="rounded bg-signal px-1.5 py-0.5 text-[0.8rem] text-night">neu</span>}
                  {inPlex(p) && <span className="rounded bg-cyan/15 px-1.5 py-0.5 text-[0.8rem] text-cyan">in Plex</span>}
                  <span className="text-[0.95rem]">
                    <Counts p={p} />
                  </span>
                </p>
                {p.synopsis && <p className="mt-0.5 max-w-[80ch] text-paper/85">{p.synopsis}</p>}
                {p.actors && p.actors.length > 0 && (
                  <p className="mt-0.5 text-[0.95rem]">
                    <span className="text-muted">Mit </span>
                    {p.actors.join(', ')}
                  </p>
                )}
                <p className="mt-1 text-[0.9rem] text-muted">
                  {p.categories.join(', ')}
                  {p.categories.length > 0 && ', '}seit {formatDay(p.addedOn)}
                </p>
              </div>
              <div className="flex gap-1">
                <a
                  href={`https://www.bbc.co.uk/iplayer/episodes/${p.id}`}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  title="Im iPlayer öffnen"
                  aria-label={`${p.title} im iPlayer öffnen`}
                  className="inline-flex size-10 items-center justify-center rounded-md text-paper hover:bg-panel"
                >
                  <ExternalLink className="size-[1.1em]" />
                </a>
                <Button size="sm" onClick={() => setPicked(p)} title={p.isFilm ? 'Film ansehen und laden' : 'Episoden ansehen und auswählen'}>
                  <ListChecks />
                  {p.isFilm ? 'Film' : 'Episoden'}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <Pagination page={page} pages={pages} onChange={goTo} />
      <EpisodePicker programme={picked} onClose={() => setPicked(null)} />
    </section>
  );
}
