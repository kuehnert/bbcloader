import { useQueryClient } from '@tanstack/react-query';
import { LogOut, Tv } from 'lucide-react';
import { NavLink, Outlet } from 'react-router';
import { Button } from '@/components/ui/button';
import { api, setToken, type Status } from '@/lib/api';
import { useStatus } from '@/lib/queries';
import { cn } from '@/lib/utils';

const nav = [
  { to: '/', label: 'Warteschlange', end: true },
  { to: '/available', label: 'Verfügbar' },
  { to: '/finished', label: 'Fertig' },
];

const vpnOk = (s?: Status) =>
  !!s?.country &&
  (!s.requiredCountry ||
    s.requiredCountry
      .toUpperCase()
      .split(',')
      .map((c) => c.trim())
      .includes(s.country));

function Indicator({ ok, label, title }: { ok: boolean | undefined; label: string; title: string }) {
  return (
    <span title={title} className="inline-flex items-center gap-1.5 text-[0.95rem] text-muted">
      <span
        aria-hidden
        className={cn('size-2.5 rounded-full', ok === undefined ? 'bg-muted/50' : ok ? 'bg-ok' : 'bg-alarm')}
      />
      <span className={cn(ok === false && 'text-alarm')}>{label}</span>
      <span className="sr-only">{ok ? 'in Ordnung' : 'gestört'}</span>
    </span>
  );
}

export function StatusIndicators() {
  const { data: s } = useStatus();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <Indicator
        ok={s ? vpnOk(s) : undefined}
        label={s?.country ? `VPN ${s.country}` : 'VPN'}
        title={s?.publicIP ? `Öffentliche IP ${s.publicIP}` : 'Keine Internetverbindung über das VPN'}
      />
      <Indicator ok={s?.shareAvailable} label="NAS" title={s?.shareAvailable ? 'NAS ist eingebunden' : 'NAS nicht erreichbar oder nicht beschreibbar'} />
      {s?.plex.configured && (
        <Indicator
          ok={s.plex.ok}
          label="Plex"
          title={s.plex.ok ? `${s.plex.films} Filme, ${s.plex.shows} Serien in Plex` : s.plex.error ? `Plex: ${s.plex.error.message}. Details unter Warteschlange, Technische Details.` : 'Plex wird geladen'}
        />
      )}
    </div>
  );
}

export default function Layout() {
  const qc = useQueryClient();

  const logout = async () => {
    try {
      await api('/users/logout', { method: 'POST' });
    } catch {
      /* token might be invalid already */
    }
    setToken(null);
    qc.clear();
  };

  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-night">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-3 px-4 py-3 sm:px-6">
          <NavLink to="/" className="flex items-center gap-2 text-paper no-underline hover:no-underline">
            <span aria-hidden className="flex h-7 gap-[3px]">
              <span className="w-2 bg-signal" />
              <span className="w-2 bg-cyan" />
              <span className="w-2 bg-paper" />
            </span>
            <span className="font-teletext text-[1.9rem] leading-none tracking-wide">BBC-Loader</span>
          </NavLink>

          <nav aria-label="Hauptnavigation" className="flex gap-1">
            {nav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'rounded-md px-3 py-1.5 font-bold text-paper no-underline hover:bg-panel hover:no-underline',
                    isActive && 'bg-panel text-signal',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-4">
            <StatusIndicators />
            <a href="https://app.plex.tv/desktop" target="_blank" rel="noreferrer" title="Plex öffnen" className="text-paper">
              <Tv className="size-5" aria-label="Plex öffnen" />
            </a>
            <Button variant="ghost" size="icon" onClick={logout} title="Abmelden" aria-label="Abmelden">
              <LogOut />
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
