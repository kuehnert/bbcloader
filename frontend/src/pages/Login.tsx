import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { FieldError, Input, Label } from '@/components/ui/input';
import { api, setToken, type User } from '@/lib/api';

export default function Login() {
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(undefined);
    try {
      const { token } = await api<{ user: User; token: string }>('/users/login', {
        method: 'POST',
        json: { email: form.get('email'), password: form.get('password') },
      });
      setToken(token);
    } catch {
      setError('E-Mail oder Passwort stimmen nicht.');
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-dvh place-items-center bg-night px-4">
      <form onSubmit={submit} className="w-full max-w-sm">
        <div aria-hidden className="mb-6 flex h-3 gap-1">
          <span className="flex-1 bg-signal" />
          <span className="flex-1 bg-cyan" />
          <span className="flex-1 bg-paper" />
        </div>
        <h1 className="font-teletext text-6xl leading-none text-signal">BBC-Loader</h1>
        <p className="mt-2 text-muted">Sendungen aus dem iPlayer direkt aufs NAS.</p>

        <div className="mt-8 space-y-4">
          <div>
            <Label htmlFor="email">E-Mail</Label>
            <Input id="email" name="email" type="email" autoComplete="username" required autoFocus />
          </div>
          <div>
            <Label htmlFor="password">Passwort</Label>
            <Input id="password" name="password" type="password" autoComplete="current-password" required />
            <FieldError message={error} />
          </div>
          <Button type="submit" variant="primary" className="w-full" disabled={busy}>
            {busy ? 'Melde an…' : 'Anmelden'}
          </Button>
        </div>
      </form>
    </main>
  );
}
