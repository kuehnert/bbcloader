import { ChevronRight, Download as DownloadIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import type { Episode, Programme } from '@/lib/api';
import { useQueryClient } from '@tanstack/react-query';
import { useDownloadEpisodes, useEpisodes, useInfo } from '@/lib/queries';
import { cn, episodeCode, withYear } from '@/lib/utils';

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
    <div className="mb-4 max-h-[30vh] shrink-0 overflow-y-auto rounded-lg bg-panel p-4">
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

// Checkbox that shows "some selected" for a season
function GroupCheckbox({ ids, selected, onChange, label }: { ids: string[]; selected: Set<string>; onChange: (on: boolean) => void; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const count = ids.filter((id) => selected.has(id)).length;
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = count > 0 && count < ids.length;
  }, [count, ids.length]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      className="size-5 accent-signal"
      disabled={!ids.length}
      checked={ids.length > 0 && count === ids.length}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}

export default function EpisodePicker({ programme, onClose }: { programme: Programme | null; onClose: () => void }) {
  const { data, isLoading, error } = useEpisodes(programme?.id ?? null);
  const download = useDownloadEpisodes();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());

  const episodes = data?.episodes;
  const groups = useMemo(() => {
    const map = new Map<string | null, Episode[]>();
    const key = (e: Episode) => (e.series != null ? `s${e.series}` : e.label ? `l${e.label}` : null);
    (episodes || []).forEach((e) => map.set(key(e), [...(map.get(key(e)) || []), e]));
    return [...map.entries()];
  }, [episodes]);

  // Once the list has arrived: preselect what is missing and open the seasons that have something missing
  useEffect(() => {
    if (!episodes) return;
    setSelected(new Set(episodes.filter(missing).map((e) => e.id)));
    const withMissing = groups.filter(([, list]) => list.some(missing)).map(([g]) => String(g));
    setOpen(new Set(withMissing.length ? withMissing : groups.length === 1 ? groups.map(([g]) => String(g)) : []));
  }, [episodes, groups]);

  const toggle = (ids: string[], on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });
  const toggleOpen = (g: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(g)) next.add(g);
      return next;
    });

  const inPlex = episodes?.filter((e) => e.plex !== 'none').length ?? 0;

  return (
    <Dialog
      wide
      open={!!programme}
      onOpenChange={(o) => !o && onClose()}
      title={programme ? withYear(data?.programme.title ?? programme.title, data?.programme.year ?? programme.year) : ''}
      description={episodes ? (data?.programme.isFilm ? (inPlex ? 'Film, schon in Plex.' : 'Film, noch nicht in Plex.') : `${episodes.length} Episoden im iPlayer, ${inPlex} davon in Plex.`) : undefined}
    >
      {programme && <InfoBox key={programme.id} id={programme.id} />}
      {isLoading && <p className="text-muted">Lädt die Episodenliste von der BBC…</p>}
      {error && <p className="text-alarm">{error.message}</p>}
      {episodes?.length === 0 && <p className="text-muted">Die BBC meldet keine Episoden.</p>}

      {episodes && episodes.length > 0 && (
        <>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button size="sm" onClick={() => setSelected(new Set(episodes.filter(missing).map((e) => e.id)))}>
              Nur fehlende
            </Button>
            <Button size="sm" onClick={() => setSelected(new Set(episodes.filter((e) => !e.queued && !e.downloaded).map((e) => e.id)))}>
              Alle
            </Button>
            <Button size="sm" onClick={() => setSelected(new Set())}>
              Keine
            </Button>
            {groups.length > 1 && (
              <>
                <span className="mx-1 w-px bg-line" aria-hidden />
                <Button size="sm" onClick={() => setOpen(new Set(groups.map(([g]) => String(g))))}>
                  Alle aufklappen
                </Button>
                <Button size="sm" onClick={() => setOpen(new Set())}>
                  Alle zuklappen
                </Button>
              </>
            )}
          </div>

          <div className="mt-4 min-h-0 flex-1 overflow-y-auto rounded-lg ring-1 ring-line">
            {groups.map(([group, list]) => {
              const key = String(group);
              const selectable = list.filter((e) => !e.queued && !e.downloaded).map((e) => e.id);
              const isOpen = open.has(key);
              const title =
                group == null
                  ? data?.programme.isFilm ? 'Film' : 'Ohne Staffelnummer'
                  : group === 's0' ? 'Specials' : group.startsWith('s') ? `Staffel ${group.slice(1)}` : group.slice(1);
              return (
                <div key={key}>
                  <div className="sticky top-0 z-10 flex items-center gap-3 bg-panel px-4 py-2 font-bold">
                    <GroupCheckbox ids={selectable} selected={selected} onChange={(on) => toggle(selectable, on)} label={`${title}: alle Episoden an- oder abwählen`} />
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => toggleOpen(key)}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                    >
                      <ChevronRight aria-hidden className={cn('size-5 shrink-0 transition-transform', isOpen && 'rotate-90')} />
                      <span>{title}</span>
                      <span className="text-[0.9rem] font-normal text-muted">
                        {list.length} {list.length === 1 ? 'Episode' : 'Episoden'}, {list.filter((e) => e.plex !== 'none').length} in Plex
                      </span>
                    </button>
                  </div>
                  {isOpen && (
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
                                  {episodeCode(e.series ?? undefined, e.number ?? undefined) || (e.number != null ? `Episode ${e.number}` : 'Nr. unbekannt')}
                                  {e.name && <span className="ml-2 font-normal">{e.name}</span>}
                                </span>
                                {e.numbering && (
                                  <span className="ml-2 text-[0.85rem] text-muted" title="Die BBC nummeriert diese Episode nicht. Die Nummer stammt von dort, wo Plex sie auch her hat.">
                                    Nummer {e.numbering === 'tvdb' ? 'von TheTVDB' : e.numbering === 'inferred' ? 'abgeleitet (Teil der Folge)' : 'aus Plex'}
                                  </span>
                                )}
                                {e.date && <span className="ml-2 text-[0.9rem] text-muted">{e.date}</span>}
                                {b && <span className={cn('ml-2 text-[0.9rem] font-bold', b.tone)}>{b.text}</span>}
                                {e.synopsis && <span className="mt-0.5 block text-[0.95rem] text-paper/80">{e.synopsis}</span>}
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-4 flex shrink-0 flex-wrap items-center justify-end gap-3">
            <span className="text-muted">{selected.size} ausgewählt</span>
            <Button
              variant="primary"
              disabled={!selected.size || download.isPending || !programme}
              onClick={() => programme && download.mutate({ id: programme.id, episodeIds: [...selected] }, { onSuccess: onClose })}
            >
              <DownloadIcon />
              {data?.programme.isFilm ? 'Film herunterladen' : selected.size === 1 ? '1 Episode herunterladen' : `${selected.size} Episoden herunterladen`}
            </Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
