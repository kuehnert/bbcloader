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

const nf = (digits: number) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: digits, minimumFractionDigits: digits });

// 1234567890 -> "1,2 GB"
export const formatBytes = (bytes?: number | null) => {
  if (bytes == null || !Number.isFinite(bytes)) return '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let i = 0;
  while (value >= 1000 && i < units.length - 1) {
    value /= 1000;
    i += 1;
  }
  return `${nf(i >= 3 ? 1 : 0).format(value)} ${units[i]}`;
};

// 754 -> "13 Min.", 30 -> "30 s", 4000 -> "1 Std. 7 Min."
export const formatDuration = (seconds?: number | null) => {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '';
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} Min.`;
  return `${Math.floor(m / 60)} Std. ${m % 60} Min.`;
};

export const formatPercent = (value: number) => `${nf(value < 10 ? 1 : 0).format(value)} %`;

// "Atlantis" + 2013 -> "Atlantis (2013)"; leaves titles alone that already end in a year
export const withYear = (title: string, year?: number | null) =>
  year && !/\(\d{4}\)\s*$/.test(title) ? `${title} (${year})` : title;
