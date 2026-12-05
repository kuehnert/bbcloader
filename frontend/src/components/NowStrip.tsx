import { Pause, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Progress, Status } from '@/lib/api';
import { useToggleDownloads } from '@/lib/queries';
import { formatBytes, formatDuration, formatPercent } from '@/lib/utils';

const phaseLabel = (p: Progress) => {
  if (p.phase === 'merge') return 'Video und Ton werden zusammengefügt';
  if (p.phase === 'move') return 'Wird aufs NAS kopiert';
  if (p.stream === 'audio') return 'Ton wird geladen';
  if (p.downloadedBytes === 0) return 'Wird vorbereitet';
  return 'Video wird geladen';
};

function ProgressBar({ progress: p }: { progress: Progress }) {
  const indeterminate = p.percent == null;
  const details = [
    p.totalBytes ? `${formatBytes(p.downloadedBytes)} von ${formatBytes(p.totalBytes)}` : p.downloadedBytes ? formatBytes(p.downloadedBytes) : '',
    p.speed ? `${formatBytes(p.speed)}/s` : '',
    p.eta ? `noch ${formatDuration(p.eta)}` : '',
  ].filter(Boolean);

  return (
    <div className="mt-4 max-w-2xl">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <p className="text-paper">{phaseLabel(p)}</p>
        {!indeterminate && <p className="font-teletext text-3xl leading-none text-signal">{formatPercent(p.percent!)}</p>}
      </div>
      <div
        role="progressbar"
        aria-label={phaseLabel(p)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={indeterminate ? undefined : Math.round(p.percent!)}
        className="mt-2 h-3 overflow-hidden rounded-full bg-ink ring-1 ring-line"
      >
        {indeterminate ? (
          <div className="h-full w-1/3 rounded-full bg-cyan animate-[slide_1.4s_ease-in-out_infinite]" />
        ) : (
          <div
            className={`h-full rounded-full transition-[width] duration-700 ease-out ${p.phase === 'move' ? 'bg-ok' : 'bg-signal'}`}
            style={{ width: `${Math.max(1, p.percent!)}%` }}
          />
        )}
      </div>
      {details.length > 0 && <p className="mt-1.5 text-muted tabular-nums">{details.join(', ')}</p>}
    </div>
  );
}

// Why nothing is downloading right now, in plain words
const blocker = (s: Status) => {
  if (!s.downloadsActive) return 'Downloads sind pausiert.';
  if (s.lowSpace) return `Speicher fast voll. ${s.lowSpace}. Downloads warten.`;
  if (!s.shareAvailable) return 'Das NAS ist nicht erreichbar. Downloads warten, bis es wieder da ist.';
  if (s.requiredCountry && !s.country) return 'Keine Internetverbindung über das VPN. Downloads warten.';
  if (s.requiredCountry && s.country && !s.requiredCountry.toUpperCase().split(',').map((c) => c.trim()).includes(s.country))
    return `Das VPN kommt aus ${s.country}, erwartet wird ${s.requiredCountry}. Downloads warten.`;
  return null;
};

export default function NowStrip({ status }: { status?: Status }) {
  const toggle = useToggleDownloads();
  const current = status?.currentDownload;
  const problem = status ? blocker(status) : null;

  return (
    <section aria-label="Läuft gerade" className="relative overflow-hidden rounded-lg bg-night ring-1 ring-line">
      <div aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-signal" />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4 py-5 pl-7 pr-5">
        <div className="min-w-0 flex-1 basis-[22rem]">
          <p className="font-teletext text-2xl leading-none text-cyan">{current ? 'Läuft gerade' : 'Gerade frei'}</p>
          <p className="mt-2 break-words font-teletext text-4xl leading-tight text-signal sm:text-5xl" aria-live="polite">
            {current ? current.filename : problem || 'Nichts in Arbeit'}
            {current && (
              <span aria-hidden className="ml-2 inline-block h-[0.8em] w-[0.5em] translate-y-[0.1em] bg-signal animate-[blink_1.2s_steps(1)_infinite]" />
            )}
          </p>
          {current && status?.progress && <ProgressBar progress={status.progress} />}
          {current && current.attempts > 1 && (
            <p className="mt-2 text-muted">Versuch {current.attempts} von 6</p>
          )}
          {!current && !problem && (
            <p className="mt-2 text-muted">Neue Einträge starten sofort, freigegebene Einträge der Warteschlange werden regelmäßig abgearbeitet.</p>
          )}
        </div>
        {status && (
          <Button onClick={() => toggle.mutate()} disabled={toggle.isPending}>
            {status.downloadsActive ? <Pause /> : <Play />}
            {status.downloadsActive ? 'Downloads pausieren' : 'Downloads fortsetzen'}
          </Button>
        )}
      </div>
    </section>
  );
}
