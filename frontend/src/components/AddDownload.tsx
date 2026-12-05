import { Plus } from 'lucide-react';
import { useState, type DragEvent, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAddDownload } from '@/lib/queries';
import { cn } from '@/lib/utils';

const browse = [
  { label: 'Filme', url: 'https://www.bbc.co.uk/iplayer/categories/films/most-recent' },
  { label: 'Comedy', url: 'https://www.bbc.co.uk/iplayer/categories/comedy/most-recent' },
  { label: 'Drama', url: 'https://www.bbc.co.uk/iplayer/categories/drama-and-soaps/most-recent' },
  { label: 'Box Sets', url: 'https://www.bbc.co.uk/iplayer/group/p05pn9jr' },
];

const isIplayer = (url: string) => /^https?:\/\/(www\.)?bbc\.co\.uk\/iplayer\//.test(url.trim());

export default function AddDownload() {
  const add = useAddDownload();
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string>();
  const [dragging, setDragging] = useState(false);

  const submit = (value: string) => {
    if (!isIplayer(value)) {
      setError('Das ist kein iPlayer-Link. Er beginnt mit https://www.bbc.co.uk/iplayer/');
      return;
    }
    setError(undefined);
    add.mutate(value.trim(), { onSuccess: () => setUrl('') });
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit(url);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text');
    if (dropped) {
      setUrl(dropped.trim());
      submit(dropped);
    }
  };

  return (
    <section
      aria-labelledby="add-heading"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        'rounded-lg border-2 border-dashed border-line p-5 transition-colors',
        dragging && 'border-signal bg-panel',
      )}
    >
      <h2 id="add-heading" className="text-xl font-bold">
        Sendung hinzufügen
      </h2>
      <p className="mt-1 text-muted">
        Link einer Episode, eines Films oder einer ganzen Serie einfügen oder hierher ziehen.
      </p>
      <form onSubmit={onSubmit} className="mt-4 flex flex-col gap-3 sm:flex-row">
        <Input
          type="url"
          inputMode="url"
          placeholder="https://www.bbc.co.uk/iplayer/episode/…"
          aria-label="iPlayer-Link"
          aria-invalid={!!error}
          aria-describedby={error ? 'add-error' : undefined}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
        <Button type="submit" variant="primary" disabled={add.isPending}>
          <Plus />
          {add.isPending ? 'Wird hinzugefügt…' : 'Hinzufügen'}
        </Button>
      </form>
      {error && (
        <p id="add-error" className="mt-2 text-alarm">
          {error}
        </p>
      )}
      <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[0.95rem] text-muted">
        Im iPlayer stöbern:
        {browse.map((b) => (
          <a key={b.label} href={b.url} target="_blank" rel="noreferrer">
            {b.label}
          </a>
        ))}
      </p>
    </section>
  );
}
