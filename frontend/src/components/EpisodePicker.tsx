import { Download as DownloadIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import type { Episode, Programme } from '@/lib/api';
import { useQueryClient } from '@tanstack/react-query';
import { useDownloadEpisodes, useEpisodes, useInfo } from '@/lib/queries';
import { cn, episodeCode } from '@/lib/utils';

function InfoBox({ id }: { id: string }) {
  const { data, isLoading, error } = useInfo(id);
  const qc = useQueryClient();
  // the list shows the score from now on
  useEffect(() => {
    if (data?.imdbRating) qc.invalidateQueries({ queryKey: ['available'] });
  }, [data?.imdbRating, qc]);

  if (isLoading) return <p className="mb-4 text-muted">Lädt IMDb-Daten…</p>;
  if (error) return <p className="mb-4 text-[0.95rem] text-alarm">IMDb-Daten: {error.message}</p>;
  if (!data?.configured) return <p className="mb-4 text-[0.95rem] text-muted">Für IMDb-Score und Besetzung fehlt OMDB_API_KEY.</p>;
  if (data.notFound) return <p className="mb-4 text-[0.95rem] text-muted">Bei OMDb wurde dazu nichts gefunden.</p>;

  return (
    <div className="mb-4 rounded-lg bg-panel p-4">
      <p className="flex flex-wrap items-baseline gap-x-4">
        {data.imdbRating && (
          <span className="text-xl font-bold text-signal">
            ★ {data.imdbRating}
            <span className="text-[0.9rem] font-normal text-muted"> / 10{data.imdbVotes && ` (${data.imdbVotes} Stimmen)`}</span>
          </span>
        )}
        {data.year && <span className="text-muted">{data.year}</span>}
        {data.genre && <span className="text-muted">{data.genre}</span>}
        {data.imdbID && (
          <a href={`https://www.imdb.com/title/${data.imdbID}/`} target="_blank" rel="noreferrer" title={`Treffer bei OMDb: ${data.matchedTitle}`}>
            auf IMDb ansehen
          </a>
        )}
      </p>
      {data.actors && data.actors.length > 0 && (
        <p className="mt-2">
          <span className="font-bold">Besetzung:</span> {data.actors.join(', ')}
        </p>
      )}
      {(data.director || data.creator) && (
        <p className="text-[0.95rem] text-paper/85">
          {data.director && `Regie: ${data.director}. `}
          {data.creator && `Buch: ${data.creator}.`}
        </p>
      )}
      {data.plot && <p className="mt-1 text-[0.95rem] text-paper/85">{data.plot}</p>}
    </div>
  );
}

const badge = (e: Episode) => {
  if (e.downloaded) return { text: 'schon geladen', tone: 'text-ok' };
  if (e.queued) return { text: 'in der Warteschlange', tone: 'text-signal' };
  if (e.plex === 'plex') return { text: 'in Plex', tone: 'text-cyan' };
  if (e.plex === 'guess') return { text: 'vermutlich in Plex (gleicher Titel)', tone: 'text-cyan' };
  return null;
};

// Not in Plex, not queued, not downloaded yet
const missing = (e: Episode) => e.plex === 'none' && !e.queued && !e.downloaded;

export default function EpisodePicker({ programme, onClose }: { programme: Programme | null; onClose: () => void }) {
  const { data, isLoading, error } = useEpisodes(programme?.id ?? null);
  const download = useDownloadEpisodes();
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const episodes = data?.episodes;
  // preselect what is missing, once the list has arrived
  useEffect(() => {
    if (episodes) setSelected(new Set(episodes.filter(missing).map((e) => e.id)));
  }, [episodes]);

  const groups = useMemo(() => {
    const map = new Map<string | null, Episode[]>();
    const key = (e: Episode) => (e.series != null ? `s${e.series}` : e.label ? `l${e.label}` : null);
    (episodes || []).forEach((e) => map.set(key(e), [...(map.get(key(e)) || []), e]));
    return [...map.entries()];
  }, [episodes]);

  const toggle = (ids: string[], on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });

  const inPlex = episodes?.filter((e) => e.plex !== 'none').length ?? 0;

  return (
    <Dialog
      wide
      open={!!programme}
      onOpenChange={(open) => !open && onClose()}
      title={programme?.title ?? ''}
      description={episodes ? `${episodes.length} Folgen im iPlayer, ${inPlex} davon in Plex.` : undefined}
    >
      {programme && <InfoBox key={programme.id} id={programme.id} />}
      {isLoading && <p className="text-muted">Lädt die Folgenliste von der BBC…</p>}
      {error && <p className="text-alarm">{error.message}</p>}
      {episodes?.length === 0 && <p className="text-muted">Die BBC meldet keine Folgen.</p>}

      {episodes && episodes.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setSelected(new Set(episodes.filter(missing).map((e) => e.id)))}>
              Nur fehlende
            </Button>
            <Button size="sm" onClick={() => setSelected(new Set(episodes.filter((e) => !e.queued && !e.downloaded).map((e) => e.id)))}>
              Alle
            </Button>
            <Button size="sm" onClick={() => setSelected(new Set())}>
              Keine
            </Button>
          </div>

          <div className="mt-4 max-h-[55vh] overflow-y-auto rounded-lg ring-1 ring-line">
            {groups.map(([group, list]) => {
              const selectable = list.filter((e) => !e.queued && !e.downloaded).map((e) => e.id);
              const all = selectable.length > 0 && selectable.every((id) => selected.has(id));
              return (
                <div key={group ?? 'none'}>
                  <div className="sticky top-0 flex items-center gap-3 bg-panel px-4 py-2 font-bold">
                    <span className="flex-1">{group == null ? 'Ohne Staffelnummer' : group.startsWith('s') ? `Staffel ${group.slice(1)}` : group.slice(1)}</span>
                    <span className="text-[0.9rem] font-normal text-muted">
                      {list.filter((e) => e.plex !== 'none').length} von {list.length} in Plex
                    </span>
                    <Button size="sm" disabled={!selectable.length} onClick={() => toggle(selectable, !all)}>
                      {all ? 'Staffel abwählen' : 'Staffel wählen'}
                    </Button>
                  </div>
                  <ul className="divide-y divide-line">
                    {list.map((e) => {
                      const b = badge(e);
                      const locked = e.queued || e.downloaded;
                      return (
                        <li key={e.id}>
                          <label className={cn('flex cursor-pointer items-start gap-3 px-4 py-3 hover:bg-panel/60', locked && 'cursor-default opacity-70')}>
                            <input
                              type="checkbox"
                              className="mt-1.5 size-5 accent-signal"
                              checked={selected.has(e.id)}
                              disabled={locked}
                              onChange={(ev) => toggle([e.id], ev.target.checked)}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="font-bold">
                                {episodeCode(e.series ?? undefined, e.number ?? undefined) || (e.number != null ? `Folge ${e.number}` : 'Nr. unbekannt')}
                                {e.name && <span className="ml-2 font-normal">{e.name}</span>}
                              </span>
                              {e.date && <span className="ml-2 text-[0.9rem] text-muted">{e.date}</span>}
                              {b && <span className={cn('ml-2 text-[0.9rem] font-bold', b.tone)}>{b.text}</span>}
                              {e.synopsis && <span className="mt-0.5 block text-[0.95rem] text-paper/80">{e.synopsis}</span>}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
            <span className="text-muted">{selected.size} ausgewählt</span>
            <Button
              variant="primary"
              disabled={!selected.size || download.isPending || !programme}
              onClick={() => programme && download.mutate({ id: programme.id, episodeIds: [...selected] }, { onSuccess: onClose })}
            >
              <DownloadIcon />
              {selected.size === 1 ? '1 Folge herunterladen' : `${selected.size} Folgen herunterladen`}
            </Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
