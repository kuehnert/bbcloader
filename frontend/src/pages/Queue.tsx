import { ExternalLink, FileDown, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import AddDownload from '@/components/AddDownload';
import EditDownload from '@/components/EditDownload';
import NowStrip from '@/components/NowStrip';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/dialog';
import type { Download, Status } from '@/lib/api';
import { downloadQueueTxt, useClearDownloads, useDeleteDownload, useQueue, useRefreshPlex, useStatus, useTestOmdb, useTestTvdb, useCheckUpdate } from '@/lib/queries';
import { cn, episodeCode, formatBytes, formatDate } from '@/lib/utils';

function Tag({ tone, children }: { tone: 'wait' | 'info' | 'warn' | 'live'; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded px-2 py-0.5 text-[0.85rem] font-bold',
        tone === 'wait' && 'bg-paper/10 text-paper',
        tone === 'info' && 'bg-cyan/15 text-cyan',
        tone === 'warn' && 'bg-alarm/15 text-alarm',
        tone === 'live' && 'bg-signal text-night',
      )}
    >
      {children}
    </span>
  );
}

function FailureInfo({ d }: { d: Download }) {
  return (
    <div className="w-full rounded-md bg-alarm/10 px-3 py-2 text-[0.95rem]">
      <p className="text-paper">
        <span className="font-bold text-alarm">Letzter Fehler{d.lastErrorAt ? ` (${formatDate(d.lastErrorAt)})` : ''}: </span>
        <span className="break-words">{d.lastError}</span>
      </p>
      {d.lastErrorHint && <p className="mt-1 text-muted">{d.lastErrorHint}</p>}
      {d.lastErrorLog && (
        <details className="mt-1">
          <summary className="cursor-pointer text-cyan">Ausgabe von yt-dlp</summary>
          <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded bg-night p-3 font-mono text-[0.8rem] leading-snug text-muted">
            {d.lastErrorLog}
          </pre>
        </details>
      )}
    </div>
  );
}

function Row({ d, current, onEdit }: { d: Download; current: boolean; onEdit: () => void }) {
  const remove = useDeleteDownload();
  const detail = d.isFilm
    ? ['Film', d.year].filter(Boolean).join(', ')
    : [episodeCode(d.series, d.episodeNumber), d.episodeTitle].filter(Boolean).join('  ');

  return (
    <li className={cn('flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3', current && 'bg-panel')}>
      <div className="min-w-0 flex-1 basis-64">
        <p className="truncate font-bold">{d.isFilm ? d.programme : d.programme}</p>
        <p className="truncate text-muted">{detail}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {current && <Tag tone="live">Lädt</Tag>}
        {!d.tagged && <Tag tone="wait">Wartet auf Freigabe</Tag>}
        {d.inPlex && <Tag tone="info">Schon in Plex, übersprungen</Tag>}
        {d.attempts >= 6 && <Tag tone="warn">Fehlgeschlagen</Tag>}
        {d.attempts > 0 && d.attempts < 6 && !current && <Tag tone="warn">{d.attempts} Fehlversuch{d.attempts > 1 ? 'e' : ''}</Tag>}
      </div>
      <div className="flex gap-1">
        <Button variant="ghost" size="icon" onClick={onEdit} disabled={current} title="Bearbeiten" aria-label={`${d.filename} bearbeiten`}>
          <Pencil />
        </Button>
        <a
          href={d.url}
          target="_blank"
          rel="noreferrer"
          title="Im iPlayer öffnen"
          aria-label={`${d.filename} im iPlayer öffnen`}
          className="inline-flex size-10 items-center justify-center rounded-md text-paper hover:bg-panel"
        >
          <ExternalLink className="size-[1.1em]" />
        </a>
        <Confirm
          title="Eintrag entfernen?"
          description={`„${d.filename}“ wird aus der Warteschlange entfernt. Auf dem NAS wird nichts gelöscht.`}
          action="Entfernen"
          onConfirm={() => remove.mutate(d.bbcID)}
          trigger={
            <Button variant="ghost" size="icon" disabled={current} title="Entfernen" aria-label={`${d.filename} entfernen`}>
              <Trash2 />
            </Button>
          }
        />
      </div>
      {d.lastError && !current && d.attempts > 0 && <FailureInfo d={d} />}
    </li>
  );
}

function PlexInfo({ plex }: { plex: Status['plex'] }) {
  const refresh = useRefreshPlex();
  const e = plex.error;
  return (
    <div className={`mt-6 rounded-lg p-4 ring-1 ${e ? 'ring-alarm' : 'ring-line'}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h3 className="flex-1 font-bold text-paper">Plex</h3>
        <Button size="sm" onClick={() => refresh.mutate()} disabled={refresh.isPending}>
          <RefreshCw className={refresh.isPending ? 'animate-spin' : ''} />
          {refresh.isPending ? 'Verbinde…' : 'Erneut verbinden'}
        </Button>
      </div>
      <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-[0.95rem]">
        <dt>Adresse</dt>
        <dd className="break-all text-paper">{plex.url}</dd>
        {plex.loadedAt ? (
          <>
            <dt>Bibliothek</dt>
            <dd className="text-paper">
              {plex.films} Filme, {plex.shows} Serien, {plex.episodes} Episoden (Stand {formatDate(plex.loadedAt)})
            </dd>
          </>
        ) : null}
        {e && (
          <>
            <dt>Fehler</dt>
            <dd className="text-alarm">
              {e.message}
              {e.code && <span className="text-muted"> ({e.code})</span>}
              {e.at && <span className="text-muted">, {formatDate(e.at)}</span>}
            </dd>
            <dt>Aufgerufen</dt>
            <dd className="break-all text-paper">{e.url}</dd>
            {e.hint && (
              <>
                <dt>Tipp</dt>
                <dd className="text-paper">{e.hint}</dd>
              </>
            )}
          </>
        )}
        {!e && !plex.loadedAt && (
          <>
            <dt>Zustand</dt>
            <dd className="text-paper">wird geladen</dd>
          </>
        )}
      </dl>
    </div>
  );
}

function AvailableInfo({ available }: { available: Status['available'] }) {
  if (!available.sources.length) return null;
  const failed = available.sources.some((s) => !s.ok);
  return (
    <div className={`mt-6 rounded-lg p-4 ring-1 ${failed ? 'ring-alarm' : 'ring-line'}`}>
      <h3 className="font-bold text-paper">Programmliste von der BBC</h3>
      <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-[0.95rem]">
        {available.at && (
          <>
            <dt>Letzter Abruf</dt>
            <dd className="text-paper">{formatDate(available.at)}</dd>
          </>
        )}
        {available.sources.map((s) => (
          <div key={s.source} className="contents">
            <dt>{s.source}</dt>
            <dd className={s.ok ? 'text-ok' : 'break-all text-alarm'}>
              {s.ok ? `${s.count} Sendungen, ${s.added} neu` : `Fehler: ${s.error}`}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function OmdbInfo({ omdb }: { omdb: Status['omdb'] }) {
  const test = useTestOmdb();
  const last = omdb.last;
  return (
    <div className={`mt-6 rounded-lg p-4 ring-1 ${last && !last.ok ? 'ring-alarm' : 'ring-line'}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h3 className="flex-1 font-bold text-paper">OMDb (IMDb-Score)</h3>
        {omdb.configured && (
          <Button size="sm" onClick={() => test.mutate()} disabled={test.isPending}>
            <RefreshCw className={test.isPending ? 'animate-spin' : ''} />
            {test.isPending ? 'Teste…' : 'Key testen'}
          </Button>
        )}
      </div>
      <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-[0.95rem]">
        <dt>Key hinterlegt</dt>
        <dd className={omdb.configured ? 'text-paper' : 'text-alarm'}>
          {omdb.configured
            ? `ja, ${omdb.keyHint}`
            : 'nein: OMDB_API_KEY kommt im Container nicht an. In Dockhand als Stack-Variable eintragen und den Stack neu deployen (die compose.yaml muss die Variable weiterreichen).'}
        </dd>
        {omdb.configured && (
          <>
            <dt>Abfragen heute</dt>
            <dd className="text-paper">
              {omdb.callsToday} von {omdb.dailyLimit}
              {omdb.backgroundLimit > 0
                ? `, im Hintergrund bis ${omdb.backgroundLimit} (OMDB_BACKGROUND_LIMIT)`
                : ', Hintergrund-Suche aus'}
              {omdb.background.running && ', läuft gerade'}
              {omdb.background.lastRunAt ? `, zuletzt ${formatDate(omdb.background.lastRunAt)}: ${omdb.background.fetched} geholt` : ''}
            </dd>
            <dt>Letzte Anfrage</dt>
            <dd className={last ? (last.ok ? 'text-ok' : 'text-alarm') : 'text-paper'}>
              {last ? `${last.message} (${formatDate(last.at)})` : 'noch keine. „Key testen“ prüft ihn sofort.'}
            </dd>
          </>
        )}
      </dl>
    </div>
  );
}

function TvdbInfo({ tvdb }: { tvdb: Status['tvdb'] }) {
  const test = useTestTvdb();
  const last = tvdb.last;
  return (
    <div className={`mt-6 rounded-lg p-4 ring-1 ${last && !last.ok ? 'ring-alarm' : 'ring-line'}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h3 className="flex-1 font-bold text-paper">TheTVDB (Nummern für Specials)</h3>
        {tvdb.configured && (
          <Button size="sm" onClick={() => test.mutate()} disabled={test.isPending}>
            <RefreshCw className={test.isPending ? 'animate-spin' : ''} />
            {test.isPending ? 'Teste…' : 'Key testen'}
          </Button>
        )}
      </div>
      <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-[0.95rem]">
        <dt>Key hinterlegt</dt>
        <dd className={tvdb.configured ? 'text-paper' : 'text-muted'}>
          {tvdb.configured ? `ja, ${tvdb.keyHint}` : 'nein (optional). Ohne Key kennt der BBC-Loader nur die Nummern, die Plex schon hat.'}
        </dd>
        {tvdb.configured && (
          <>
            <dt>Letzte Anfrage</dt>
            <dd className={last ? (last.ok ? 'text-ok' : 'text-alarm') : 'text-paper'}>
              {last ? `${last.message} (${formatDate(last.at)})` : 'noch keine. „Key testen“ prüft ihn sofort.'}
            </dd>
          </>
        )}
      </dl>
    </div>
  );
}

const shortSha = (sha?: string | null) => (sha ? sha.slice(0, 7) : null);

function UpdateInfo({ update: u }: { update: Status['update'] }) {
  const check = useCheckUpdate();
  const result =
    u.ok === null
      ? 'noch nicht geprüft'
      : !u.ok
        ? `Prüfung fehlgeschlagen: ${u.error}`
        : u.updateAvailable === null
          ? 'Dieses Image kennt seine Version nicht (erst Images ab dem nächsten Build tun das)'
          : !u.updateAvailable
            ? 'Aktuell, kein neues Image'
            : u.imageReady
              ? 'Neues Image ist bereit (Dockhand holt es zum nächsten Zeitplan, oder per Hand pull und neu deployen)'
              : 'Neuer Stand auf GitHub, das Image wird noch gebaut';
  const tone = u.ok === false ? 'text-alarm' : u.updateAvailable ? 'text-signal' : 'text-ok';
  return (
    <div className={`mt-6 rounded-lg p-4 ring-1 ${u.ok === false ? 'ring-alarm' : 'ring-line'}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h3 className="flex-1 font-bold text-paper">Updates</h3>
        <Button size="sm" onClick={() => check.mutate()} disabled={check.isPending}>
          <RefreshCw className={check.isPending ? 'animate-spin' : ''} />
          {check.isPending ? 'Prüfe…' : 'Jetzt prüfen'}
        </Button>
      </div>
      <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-[0.95rem]">
        <dt>Laufende Version</dt>
        <dd className="text-paper">{u.version ? `${shortSha(u.version)} (Branch ${u.ref})` : 'unbekannt'}</dd>
        {u.latestSha && (
          <>
            <dt>Neueste Version</dt>
            <dd className="text-paper">
              {shortSha(u.latestSha)}
              {u.latestDate && ` vom ${formatDate(u.latestDate)}`}
            </dd>
          </>
        )}
        <dt>Letzte Prüfung</dt>
        <dd className="text-paper">{u.lastCheckAt ? formatDate(u.lastCheckAt) : 'noch keine (alle 15 Minuten)'}</dd>
        <dt>Ergebnis</dt>
        <dd className={tone}>{result}</dd>
      </dl>
    </div>
  );
}

function TechInfo() {
  const { data: s } = useStatus();
  if (!s) return null;
  const rows: [string, string][] = [
    ['Öffentliche IP', s.publicIP ? `${s.publicIP} (${s.country})` : 'keine Verbindung'],
    ...Object.entries(s.env),
    ...(
      [
        ['Frei: Download-Ordner', s.disk?.downloads],
        ['Frei: Datenbank', s.disk?.data],
        ['Frei: NAS Serien', s.disk?.tv],
        ['Frei: NAS Filme', s.disk?.movies],
      ] as const
    )
      .filter(([, v]) => v)
      .map(([k, v]) => [k, `${formatBytes(v!.free)} von ${formatBytes(v!.total)}`] as [string, string]),
  ];
  return (
    <details className="group mt-12 text-muted">
      <summary className="cursor-pointer font-bold text-paper">Technische Details</summary>
      <dl className="mt-3 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-[0.95rem]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt>{k}</dt>
            <dd className="break-all text-paper">{v}</dd>
          </div>
        ))}
      </dl>
      {s.plex.configured && <PlexInfo plex={s.plex} />}
      <AvailableInfo available={s.available} />
      <OmdbInfo omdb={s.omdb} />
      <TvdbInfo tvdb={s.tvdb} />
      <UpdateInfo update={s.update} />
    </details>
  );
}

export default function Queue() {
  const { data: status } = useStatus();
  const { data: queue, isLoading, error } = useQueue();
  const clear = useClearDownloads();
  const [editing, setEditing] = useState<Download | null>(null);
  const currentId = status?.currentDownload?.bbcID;
  const waiting = queue?.filter((d) => !d.tagged).length || 0;

  return (
    <div className="space-y-8">
      <NowStrip status={status} />
      <AddDownload />

      <section aria-labelledby="queue-heading">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <div className="flex-1">
            <h2 id="queue-heading" className="text-2xl font-bold">
              Downloads
            </h2>
            {queue && queue.length > 0 && (
              <p className="text-muted">
                {queue.length} {queue.length === 1 ? 'Eintrag' : 'Einträge'}
                {waiting > 0 && `, davon ${waiting} noch nicht freigegeben`}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={downloadQueueTxt} disabled={!queue?.length}>
              <FileDown />
              Als Textdatei
            </Button>
            <Confirm
              title="Warteschlange leeren?"
              description="Alle Einträge, die noch nicht heruntergeladen sind, werden entfernt. Fertige Downloads und Dateien auf dem NAS bleiben."
              action="Warteschlange leeren"
              onConfirm={() => clear.mutate(false)}
              trigger={
                <Button size="sm" disabled={!queue?.length}>
                  Warteschlange leeren
                </Button>
              }
            />
            <Confirm
              title="Alles löschen?"
              description="Warteschlange und Liste der fertigen Downloads werden geleert. Dateien auf dem NAS bleiben erhalten."
              action="Alles löschen"
              onConfirm={() => clear.mutate(true)}
              trigger={
                <Button size="sm" variant="ghost" className="text-alarm">
                  Alles löschen
                </Button>
              }
            />
          </div>
        </div>

        <div className="mt-4 overflow-hidden rounded-lg ring-1 ring-line">
          {isLoading && <p className="p-4 text-muted">Lädt…</p>}
          {error && <p className="p-4 text-alarm">Die Warteschlange konnte nicht geladen werden: {error.message}</p>}
          {queue && queue.length === 0 && (
            <p className="p-6 text-muted">Die Warteschlange ist leer. Füge oben einen iPlayer-Link ein.</p>
          )}
          {queue && queue.length > 0 && (
            <ul className="divide-y divide-line">
              {queue.map((d) => (
                <Row key={d.bbcID} d={d} current={d.bbcID === currentId} onEdit={() => setEditing(d)} />
              ))}
            </ul>
          )}
        </div>
      </section>

      <TechInfo />
      <EditDownload download={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
