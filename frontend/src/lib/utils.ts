import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const pad = (n: number) => String(n).padStart(2, '0');

export const episodeCode = (series?: number, episode?: number) =>
  series != null && episode != null ? `S${pad(series)}E${pad(episode)}` : '';

export const formatDate = (value?: string | number | null) =>
  value
    ? new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
    : '';

export const formatDay = (value?: string | number | null) =>
  value ? new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' }).format(new Date(value)) : '';
