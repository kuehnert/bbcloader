import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, type Download, type Episode, type Info, type Programme, type Status } from './api';

export const useStatus = () =>
  useQuery({
    queryKey: ['status'],
    queryFn: () => api<Status>('/status'),
    // faster while a download runs, so the progress bar moves
    refetchInterval: (query) => (query.state.data?.currentDownload ? 2000 : 5000),
  });

export const useQueue = () =>
  useQuery({ queryKey: ['queue'], queryFn: () => api<Download[]>('/downloads'), refetchInterval: 10000 });

export const useFinished = () => useQuery({ queryKey: ['finished'], queryFn: () => api<Download[]>('/finished') });

export const useAvailable = () => useQuery({ queryKey: ['available'], queryFn: () => api<Programme[]>('/available') });

const useInvalidate = () => {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['queue'] });
    qc.invalidateQueries({ queryKey: ['status'] });
    qc.invalidateQueries({ queryKey: ['finished'] });
  };
};

const onError = (error: Error) => toast.error(error.message);

interface AddResult {
  downloads: Download[];
  errors: { code: string | number; item?: string }[];
}

const reportAdded = ({ downloads, errors }: AddResult) => {
      const inPlex = errors.filter((e) => e.code === 'IN_PLEX').length;
      const duplicate = errors.filter((e) => e.code === 11000).length;
      const unknown = errors.length - inPlex - duplicate;

      if (downloads.length === 1) toast.success(`„${downloads[0].filename}“ steht in der Warteschlange.`);
      if (downloads.length > 1) toast.success(`${downloads.length} Episoden stehen in der Warteschlange.`);
      if (inPlex) toast.info(`${inPlex} ${inPlex === 1 ? 'Video ist' : 'Videos sind'} schon in Plex und ${inPlex === 1 ? 'wurde' : 'wurden'} übersprungen.`);
      if (duplicate) toast.info(`${duplicate} ${duplicate === 1 ? 'Video war' : 'Videos waren'} schon in der Liste.`);
      if (unknown) toast.error('Mit diesem Link kann der BBC-Loader nichts anfangen. Erwartet wird ein iPlayer-Link auf eine Episode, einen Film oder eine Serie.');
      if (!downloads.length && !errors.length) toast.info('Unter diesem Link wurden keine Episoden gefunden.');
      const untagged = downloads.filter((d) => !d.tagged).length;
      if (untagged) toast.info(`${untagged} ${untagged === 1 ? 'Eintrag hat' : 'Einträge haben'} keine Episodennummer und ${untagged === 1 ? 'muss' : 'müssen'} in der Warteschlange erst geprüft werden.`);
};

export const useAddDownload = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (url: string) => api<AddResult>('/downloads', { method: 'POST', json: { url } }),
    onSuccess: (result) => {
      invalidate();
      reportAdded(result);
    },
    onError,
  });
};

export const useEpisodes = (id: string | null) =>
  useQuery({
    queryKey: ['episodes', id],
    queryFn: () => api<{ programme: Programme; episodes: Episode[] }>(`/available/${id}/episodes`),
    enabled: !!id,
    staleTime: 0,
    gcTime: 0,
  });

// IMDb data: looked up when the details are opened, not before
export const useInfo = (id: string | null) =>
  useQuery({
    queryKey: ['info', id],
    queryFn: () => api<Info>(`/available/${id}/info`),
    enabled: !!id,
    staleTime: Infinity,
    retry: false,
  });

export const useDownloadEpisodes = () => {
  const invalidate = useInvalidate();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, episodeIds }: { id: string; episodeIds: string[] }) =>
      api<AddResult>(`/available/${id}/download`, { method: 'POST', json: { episodeIds } }),
    onSuccess: (result) => {
      invalidate();
      qc.invalidateQueries({ queryKey: ['episodes'] });
      reportAdded(result);
    },
    onError,
  });
};

export const useUpdateDownload = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (d: Partial<Download> & { bbcID: string }) => api<Download>(`/downloads/${d.bbcID}`, { method: 'PATCH', json: d }),
    onSuccess: (d) => {
      invalidate();
      toast.success(`„${d.filename}“ gespeichert.`);
    },
    onError,
  });
};

export const useDeleteDownload = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (bbcID: string) => api<Download>(`/downloads/${bbcID}`, { method: 'DELETE' }),
    onSuccess: (d) => {
      invalidate();
      toast.success(`„${d.filename || d.programme}“ entfernt.`);
    },
    onError,
  });
};

export const useClearDownloads = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (all: boolean) => api(`/downloads${all ? '?all=true' : ''}`, { method: 'DELETE' }),
    onSuccess: (_, all) => {
      invalidate();
      toast.success(all ? 'Warteschlange und Verlauf geleert.' : 'Warteschlange geleert.');
    },
    onError,
  });
};

export const useToggleDownloads = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: () => api<boolean>('/toggleDownloads', { method: 'POST' }),
    onSuccess: (active) => {
      invalidate();
      toast.success(active ? 'Downloads laufen wieder.' : 'Downloads pausiert.');
    },
    onError,
  });
};

export const useRefreshAvailable = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<Programme[]>('/available/refresh', { method: 'POST' }),
    onSuccess: (list) => {
      qc.setQueryData(['available'], list);
      toast.success('Liste von der BBC aktualisiert.');
    },
    onError,
  });
};

export const downloadQueueTxt = async () => {
  const txt = await api<string>('/downloads.txt');
  const href = URL.createObjectURL(new Blob([txt], { type: 'text/plain' }));
  const a = Object.assign(document.createElement('a'), { href, download: 'downloads.txt' });
  a.click();
  URL.revokeObjectURL(href);
};

export const useRefreshPlex = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<Status['plex']>('/plex/refresh', { method: 'POST' }),
    onSuccess: (plex) => {
      qc.invalidateQueries({ queryKey: ['status'] });
      if (plex.ok) toast.success(`Plex geladen: ${plex.films} Filme, ${plex.shows} Serien.`);
      else toast.error(`Plex: ${plex.error?.message || 'unbekannter Fehler'}`);
    },
    onError,
  });
};

export const useTestOmdb = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<Status['omdb']>('/omdb/test', { method: 'POST' }),
    onSuccess: (omdb) => {
      qc.invalidateQueries({ queryKey: ['status'] });
      if (omdb.last?.ok) toast.success('OMDb-Key funktioniert.');
      else toast.error(omdb.last?.message || 'OMDb-Key fehlt.');
    },
    onError,
  });
};

export const useCheckUpdate = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<Status['update']>('/update/check', { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['status'] }),
    onError,
  });
};

export const useTestTvdb = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<Status['tvdb']>('/tvdb/test', { method: 'POST' }),
    onSuccess: (tvdb) => {
      qc.invalidateQueries({ queryKey: ['status'] });
      if (tvdb.last?.ok) toast.success('TheTVDB-Key funktioniert.');
      else toast.error(tvdb.last?.message || 'TheTVDB-Key fehlt.');
    },
    onError,
  });
};
