import { Download as DownloadIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import type { Episode, Programme } from '@/lib/api';
import { useDownloadEpisodes, useEpisodes } from '@/lib/queries';
import { cn, episodeCode } from '@/lib/utils';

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
    const map = new Map<number | null, Episode[]>();
    (episodes || []).forEach((e) => map.set(e.series, [...(map.get(e.series) || []), e]));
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
            {groups.map(([series, list]) => {
              const selectable = list.filter((e) => !e.queued && !e.downloaded).map((e) => e.id);
              const all = selectable.length > 0 && selectable.every((id) => selected.has(id));
              return (
                <div key={series ?? 'none'}>
                  <div className="sticky top-0 flex items-center gap-3 bg-panel px-4 py-2 font-bold">
                    <span className="flex-1">{series == null ? 'Ohne Staffelnummer' : `Staffel ${series}`}</span>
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
                                {episodeCode(e.series ?? undefined, e.number ?? undefined) || 'Nr. unbekannt'}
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
