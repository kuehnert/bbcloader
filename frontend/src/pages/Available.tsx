import { ExternalLink, ListChecks, RefreshCw, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import EpisodePicker from '@/components/EpisodePicker';
import { Input } from '@/components/ui/input';
import type { Programme } from '@/lib/api';
import { useAvailable, useRefreshAvailable } from '@/lib/queries';
import { cn, formatDay, withYear } from '@/lib/utils';

const PAGE = 40;
const LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const letterOf = (title: string) => {
  const c = title.trim().charAt(0).toUpperCase();
  return c >= 'A' && c <= 'Z' ? c : '#';
};

type Kind = 'all' | 'series' | 'films';
// A programme with exactly one episode is a film. While the episodes are unknown it counts as both.
const isFilm = (p: Programme) => p.totalEpisodes === 1;
const kindMatches = (p: Programme, kind: Kind) =>
  kind === 'all' || (kind === 'films' ? isFilm(p) || p.totalEpisodes == null : !isFilm(p));

type PlexFilter = 'all' | 'partial' | 'none' | 'complete';
const complete = (p: Programme) => p.totalEpisodes != null && p.totalEpisodes > 0 && (p.plexEpisodes ?? 0) >= p.totalEpisodes;
const inPlex = (p: Programme) => !!p.inPlex || (p.plexEpisodes ?? 0) > 0;
// some episodes are in Plex, but not all (or not known yet): new episodes may have come out
const partial = (p: Programme) => inPlex(p) && !complete(p);

const selectClass =
  'h-11 rounded-md bg-night px-3 text-paper ring-1 ring-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal';

function Counts({ p }: { p: Programme }) {
  const count = p.plexEpisodes ?? 0;
  if (p.totalEpisodes == null) {
    return <span>{count > 0 ? `${count} Episoden in Plex, Gesamtzahl wird noch ermittelt` : 'Episodenzahl wird noch ermittelt'}</span>;
  }
  const done = complete(p);
  if (isFilm(p)) {
    return <span className={cn(done && 'text-ok')}>{done ? 'Film, in Plex ✔' : 'Film, noch nicht in Plex'}</span>;
  }
  return (
    <span className={cn(done ? 'text-ok' : count > 0 && 'text-cyan')}>
      {p.totalEpisodes} {p.totalEpisodes === 1 ? 'Episode' : 'Episoden'} im iPlayer, {count} in Plex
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

export default function Available() {
  const { data, isLoading, error } = useAvailable();
  const refresh = useRefreshAvailable();
  const [query, setQuery] = useState('');
  const [onlyNew, setOnlyNew] = useState(false);
  const [plexFilter, setPlexFilter] = useState<PlexFilter>('all');
  const [kind, setKind] = useState<Kind>('all');
  const [genre, setGenre] = useState('');
  const [letter, setLetter] = useState('');
  const [picked, setPicked] = useState<Programme | null>(null);
  const [shown, setShown] = useState(PAGE);

  const newest = data?.[0]?.addedOn;
  const genres = useMemo(() => [...new Set((data || []).flatMap((p) => p.categories))].sort((a, b) => a.localeCompare(b)), [data]);
  // everything except the letter, so the letter bar can grey out letters without matches
  const matching = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data || []).filter(
      (p) =>
        kindMatches(p, kind) &&
        (!onlyNew || p.addedOn === newest) &&
        (plexFilter === 'all' ||
          (plexFilter === 'partial' && partial(p)) ||
          (plexFilter === 'none' && !inPlex(p)) ||
          (plexFilter === 'complete' && complete(p))) &&
        (!genre || p.categories.includes(genre)) &&
        (!q || p.title.toLowerCase().includes(q) || p.categories.some((c) => c.toLowerCase().includes(q))),
    );
  }, [data, query, kind, onlyNew, plexFilter, genre, newest]);
  const letters = useMemo(() => new Set(matching.map((p) => letterOf(p.title))), [matching]);
  const filtered = useMemo(() => (letter ? matching.filter((p) => letterOf(p.title) === letter) : matching), [matching, letter]);

  return (
    <section aria-labelledby="available-heading">
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex-1">
          <h1 id="available-heading" className="text-3xl font-bold">
            Programm
          </h1>
          <p className="mt-1 text-muted">
            Box Sets der BBC, einmal täglich aktualisiert.
            {newest && ` Neueste Einträge vom ${formatDay(newest)}.`}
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
            aria-pressed={kind === k}
            onClick={() => {
              setKind(k);
              setShown(PAGE);
            }}
            className={cn(
              'h-11 cursor-pointer px-5 font-bold first:rounded-l-md last:rounded-r-md',
              kind === k ? 'bg-signal text-night' : 'bg-panel text-paper hover:bg-line',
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
            placeholder="Titel oder Genre suchen"
            aria-label="Titel oder Genre suchen"
            className="pl-10"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShown(PAGE);
            }}
          />
        </div>
        <Toggle checked={onlyNew} onChange={setOnlyNew}>
          Nur neue
        </Toggle>
        <select
          aria-label="Nach Genre filtern"
          className={selectClass}
          value={genre}
          onChange={(e) => {
            setGenre(e.target.value);
            setShown(PAGE);
          }}
        >
          <option value="">Alle Genres</option>
          {genres.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <select
          aria-label="Nach Plex-Stand filtern"
          className={selectClass}
          value={plexFilter}
          onChange={(e) => {
            setPlexFilter(e.target.value as PlexFilter);
            setShown(PAGE);
          }}
        >
          <option value="all">Alle</option>
          <option value="partial">Unvollständig in Plex</option>
          <option value="none">Noch nicht in Plex</option>
          <option value="complete">Komplett in Plex</option>
        </select>
      </div>

      <div className="mt-3 flex flex-wrap gap-1" role="group" aria-label="Nach Anfangsbuchstaben filtern">
        <button
          type="button"
          aria-pressed={letter === ''}
          onClick={() => setLetter('')}
          className={cn('h-9 min-w-9 cursor-pointer rounded-md px-2 font-bold', letter === '' ? 'bg-signal text-night' : 'text-paper hover:bg-panel')}
        >
          Alle
        </button>
        {LETTERS.map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={letter === l}
            disabled={!letters.has(l)}
            onClick={() => {
              setLetter(letter === l ? '' : l);
              setShown(PAGE);
            }}
            className={cn(
              'h-9 min-w-9 cursor-pointer rounded-md px-2 font-bold disabled:cursor-default disabled:opacity-30',
              letter === l ? 'bg-signal text-night' : 'text-paper enabled:hover:bg-panel',
            )}
          >
            {l}
          </button>
        ))}
      </div>

      <div className="mt-4 overflow-hidden rounded-lg ring-1 ring-line">
        {isLoading && <p className="p-4 text-muted">Lädt…</p>}
        {error && <p className="p-4 text-alarm">Die Liste konnte nicht geladen werden: {error.message}</p>}
        {data?.length === 0 && (
          <p className="p-6 text-muted">Noch keine Sendungen geladen. Mit „Jetzt aktualisieren“ holst du die Liste von der BBC.</p>
        )}
        {data && data.length > 0 && filtered.length === 0 && <p className="p-6 text-muted">Keine Sendung passt zu diesem Filter.</p>}
        <ul className="divide-y divide-line">
          {filtered.slice(0, shown).map((p) => (
            <li
              key={p.id}
              onClick={() => setPicked(p)}
              className="flex cursor-pointer flex-wrap items-start gap-x-6 gap-y-2 px-4 py-4 hover:bg-panel/50"
            >
              <div className="min-w-0 flex-1 basis-80">
                <p className="font-bold">
                  {withYear(p.title, p.year)}
                  {p.imdbRating && <span className="ml-2 text-[0.9rem] font-normal text-signal" title="IMDb-Score">★ {p.imdbRating}</span>}
                  {p.addedOn === newest && <span className="ml-2 rounded bg-signal px-1.5 py-0.5 text-[0.8rem] text-night">neu</span>}
                  {inPlex(p) && <span className="ml-2 rounded bg-cyan/15 px-1.5 py-0.5 text-[0.8rem] text-cyan">in Plex</span>}
                </p>
                <p className="mt-0.5 text-[0.95rem]">
                  <Counts p={p} />
                </p>
                {p.synopsis && <p className="mt-0.5 max-w-[70ch] text-paper/85">{p.synopsis}</p>}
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
                <Button size="sm" onClick={() => setPicked(p)} title="Episoden ansehen und auswählen">
                  <ListChecks />
                  Episoden
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>
      {filtered.length > shown && (
        <div className="mt-4 flex justify-center">
          <Button onClick={() => setShown((n) => n + PAGE)}>Weitere {Math.min(PAGE, filtered.length - shown)} anzeigen</Button>
        </div>
      )}
      <EpisodePicker programme={picked} onClose={() => setPicked(null)} />
    </section>
  );
}
