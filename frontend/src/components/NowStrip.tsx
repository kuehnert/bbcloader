import { Pause, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Status } from '@/lib/api';
import { useToggleDownloads } from '@/lib/queries';

// Why nothing is downloading right now, in plain words
const blocker = (s: Status) => {
  if (!s.downloadsActive) return 'Downloads sind pausiert.';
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
