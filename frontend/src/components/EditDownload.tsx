import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FieldError, Input, Label } from '@/components/ui/input';
import type { Download } from '@/lib/api';
import { useUpdateDownload } from '@/lib/queries';
import { cn, episodeCode } from '@/lib/utils';

const optionalNumber = z.preprocess(
  (v) => (v === '' || v === null || v === undefined || Number.isNaN(v) ? undefined : Number(v)),
  z.number().int().min(0).optional(),
);

const schema = z
  .object({
    programme: z.string().trim().min(1, 'Bitte einen Titel angeben.'),
    isFilm: z.boolean(),
    series: optionalNumber,
    episodeNumber: optionalNumber,
    episodeTitle: z.string().optional(),
    year: z.string().regex(/^(\d{4})?$/, 'Jahr bitte vierstellig, z. B. 1995.').optional(),
    filename: z.string().trim().min(1, 'Bitte einen Dateinamen angeben.').refine((v) => !/[\\/:*?"<>|]/.test(v), 'Folgende Zeichen sind nicht erlaubt: \\ / : * ? " < > |'),
    attempts: z.coerce.number().int().min(0),
    tagged: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (!v.isFilm && v.series === undefined) ctx.addIssue({ code: 'custom', path: ['series'], message: 'Staffel fehlt.' });
    if (!v.isFilm && v.episodeNumber === undefined)
      ctx.addIssue({ code: 'custom', path: ['episodeNumber'], message: 'Episode fehlt.' });
  });

type Values = z.infer<typeof schema>;

const buildFilename = (v: Partial<Values>) =>
  v.isFilm
    ? `${(v.programme || '').replace(/\s*\(\d{4}\)$/, '')}${v.year ? ` (${v.year})` : ''}`.trim()
    : `${v.programme || ''} ${episodeCode(v.series, v.episodeNumber)} ${v.episodeTitle || ''}`.replace(/\s+/g, ' ').trim();

function Segmented({ value, onChange }: { value: boolean; onChange: (film: boolean) => void }) {
  return (
    <div role="radiogroup" aria-label="Art" className="inline-flex rounded-md bg-night p-1 ring-1 ring-line">
      {[
        { film: false, label: 'Serienfolge' },
        { film: true, label: 'Film' },
      ].map((o) => (
        <button
          key={o.label}
          type="button"
          role="radio"
          aria-checked={value === o.film}
          onClick={() => onChange(o.film)}
          className={cn(
            'rounded px-4 py-1.5 font-bold cursor-pointer',
            value === o.film ? 'bg-signal text-night' : 'text-paper hover:bg-panel',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function EditDownload({ download, onClose }: { download: Download | null; onClose: () => void }) {
  const update = useUpdateDownload();
  const filenameTouched = useRef(false);

  const form = useForm<Values>({ resolver: zodResolver(schema) });
  const { register, handleSubmit, watch, setValue, reset, formState } = form;
  const errors = formState.errors;

  useEffect(() => {
    if (!download) return;
    filenameTouched.current = false;
    reset({
      programme: download.programme,
      isFilm: download.isFilm,
      series: download.series,
      episodeNumber: download.episodeNumber,
      episodeTitle: download.episodeTitle || '',
      year: download.year || '',
      filename: download.filename,
      attempts: download.attempts,
      tagged: download.tagged,
    });
  }, [download, reset]);

  // keep the filename in step with the other fields until it is edited by hand
  const watched = watch(['programme', 'isFilm', 'series', 'episodeNumber', 'episodeTitle', 'year']);
  useEffect(() => {
    if (!download || filenameTouched.current || !formState.isDirty) return;
    const [programme, isFilm, series, episodeNumber, episodeTitle, year] = watched;
    setValue('filename', buildFilename({ programme, isFilm, series: Number(series), episodeNumber: Number(episodeNumber), episodeTitle, year }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(watched)]);

  const isFilm = watch('isFilm');

  const onSubmit = (values: Values) => {
    if (!download) return;
    update.mutate({ ...values, bbcID: download.bbcID }, { onSuccess: onClose });
  };

  return (
    <Dialog open={!!download} onOpenChange={(open) => !open && onClose()} title="Eintrag bearbeiten" description={download?.url}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Segmented value={!!isFilm} onChange={(film) => setValue('isFilm', film, { shouldDirty: true })} />

        <div>
          <Label htmlFor="programme">{isFilm ? 'Filmtitel' : 'Serie'}</Label>
          <Input id="programme" aria-invalid={!!errors.programme} {...register('programme')} />
          <FieldError message={errors.programme?.message} />
        </div>

        {isFilm ? (
          <div className="max-w-40">
            <Label htmlFor="year">Jahr</Label>
            <Input id="year" inputMode="numeric" aria-invalid={!!errors.year} {...register('year')} />
            <FieldError message={errors.year?.message} />
          </div>
        ) : (
          <div className="grid grid-cols-[6rem_6rem_1fr] gap-3">
            <div>
              <Label htmlFor="series">Staffel</Label>
              <Input id="series" type="number" min={0} aria-invalid={!!errors.series} {...register('series')} />
            </div>
            <div>
              <Label htmlFor="episodeNumber">Episode</Label>
              <Input id="episodeNumber" type="number" min={0} aria-invalid={!!errors.episodeNumber} {...register('episodeNumber')} />
            </div>
            <div>
              <Label htmlFor="episodeTitle">Episodentitel</Label>
              <Input id="episodeTitle" {...register('episodeTitle')} />
            </div>
            <div className="col-span-3 -mt-2">
              <FieldError message={errors.series?.message || errors.episodeNumber?.message} />
            </div>
          </div>
        )}

        <div>
          <Label htmlFor="filename">Dateiname</Label>
          <Input
            id="filename"
            aria-invalid={!!errors.filename}
            {...register('filename', { onChange: () => (filenameTouched.current = true) })}
          />
          <FieldError message={errors.filename?.message} />
          <p className="mt-1 text-[0.9rem] text-muted">Ohne Endung. So landet die Datei auf dem NAS und in Plex.</p>
        </div>

        <div className="flex flex-wrap items-end gap-6">
          <div className="w-28">
            <Label htmlFor="attempts">Versuche</Label>
            <Input id="attempts" type="number" min={0} {...register('attempts')} />
          </div>
          <label className="flex h-11 cursor-pointer items-center gap-3 font-bold">
            <input type="checkbox" className="size-5 accent-signal" {...register('tagged')} />
            Zum Download freigeben
          </label>
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Button onClick={onClose}>Abbrechen</Button>
          <Button type="submit" variant="primary" disabled={update.isPending}>
            {update.isPending ? 'Speichert…' : 'Speichern'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
