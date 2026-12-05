import { ExternalLink } from 'lucide-react';
import { useFinished } from '@/lib/queries';
import { episodeCode, formatBytes, formatDate } from '@/lib/utils';

export default function Finished() {
  const { data, isLoading, error } = useFinished();

  return (
    <section aria-labelledby="finished-heading">
      <h1 id="finished-heading" className="text-3xl font-bold">
        Fertig
      </h1>
      <p className="mt-1 text-muted">Alles, was der BBC-Loader aufs NAS gebracht hat, das Neueste zuerst.</p>

      <div className="mt-6 overflow-hidden rounded-lg ring-1 ring-line">
        {isLoading && <p className="p-4 text-muted">Lädt…</p>}
        {error && <p className="p-4 text-alarm">Die Liste konnte nicht geladen werden: {error.message}</p>}
        {data?.length === 0 && <p className="p-6 text-muted">Noch nichts heruntergeladen.</p>}
        {data && data.length > 0 && (
          <ul className="divide-y divide-line">
            {data.map((d) => (
              <li key={d.bbcID} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="truncate font-bold">{d.programme}</p>
                  <p className="truncate text-muted">
                    {d.isFilm ? ['Film', d.year].filter(Boolean).join(', ') : [episodeCode(d.series, d.episodeNumber), d.episodeTitle].filter(Boolean).join('  ')}
                  </p>
                </div>
                {d.fileSize ? <span className="text-muted tabular-nums">{formatBytes(d.fileSize)}</span> : null}
                <time className="text-muted" dateTime={d.downloadedAt}>
                  {formatDate(d.downloadedAt)}
                </time>
                <a href={d.url} target="_blank" rel="noreferrer" aria-label={`${d.filename} im iPlayer öffnen`} title="Im iPlayer öffnen" className="inline-flex size-10 items-center justify-center rounded-md text-paper hover:bg-panel">
                  <ExternalLink className="size-[1.1em]" />
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
