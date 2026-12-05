import { Download as DownloadIcon, ExternalLink, RefreshCw, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAddDownload, useAvailable, useRefreshAvailable } from '@/lib/queries';
import { cn, formatDay } from '@/lib/utils';

const PAGE = 40;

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
  const add = useAddDownload();
  const [query, setQuery] = useState('');
  const [onlyNew, setOnlyNew] = useState(false);
  const [hidePlex, setHidePlex] = useState(false);
  const [shown, setShown] = useState(PAGE);

  const newest = data?.[0]?.addedOn;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data || []).filter(
      (p) =>
        (!onlyNew || p.addedOn === newest) &&
        (!hidePlex || !p.inPlex) &&
        (!q || p.title.toLowerCase().includes(q) || p.categories.some((c) => c.toLowerCase().includes(q))),
    );
  }, [data, query, onlyNew, hidePlex, newest]);

  return (
    <section aria-labelledby="available-heading">
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex-1">
          <h1 id="available-heading" className="text-3xl font-bold">
            Verfügbar im iPlayer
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

      <div className="mt-6 flex flex-wrap gap-3">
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
        <Toggle checked={hidePlex} onChange={setHidePlex}>
          Ohne Plex-Titel
        </Toggle>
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
            <li key={p.id} className="flex flex-wrap items-start gap-x-6 gap-y-2 px-4 py-4">
              <div className="min-w-0 flex-1 basis-80">
                <p className="font-bold">
                  {p.title}
                  {p.addedOn === newest && <span className="ml-2 rounded bg-signal px-1.5 py-0.5 text-[0.8rem] text-night">neu</span>}
                  {p.inPlex && <span className="ml-2 rounded bg-cyan/15 px-1.5 py-0.5 text-[0.8rem] text-cyan">in Plex</span>}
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
                  title="Im iPlayer öffnen"
                  aria-label={`${p.title} im iPlayer öffnen`}
                  className="inline-flex size-10 items-center justify-center rounded-md text-paper hover:bg-panel"
                >
                  <ExternalLink className="size-[1.1em]" />
                </a>
                <Button
                  size="sm"
                  onClick={() => add.mutate(`https://www.bbc.co.uk/iplayer/episodes/${p.id}`)}
                  disabled={add.isPending}
                  title="Alle Folgen in die Warteschlange"
                >
                  <DownloadIcon />
                  Alle Folgen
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
    </section>
  );
}
