import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export function isValidMusicUrl(value) {
  return typeof value === 'string' && /^(https?:\/\/|spotify:)/i.test(value.trim());
}

export function isValidHttpUrl(value) {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim());
}

export function friendlyStage(stage) {
  const s = String(stage || '').toLowerCase();
  if (!s || s.includes('queued')) return 'Starting up...';
  if (s.includes('resolving')) return 'Finding your song...';
  if (s.startsWith('loaded:')) return 'Song found, preparing...';
  if (s.includes('searching')) return 'Finding best audio quality...';
  if (s.includes('downloading')) return 'Downloading audio...';
  if (s.includes('tagging') || s.includes('converting')) return 'Finishing up...';
  if (s.includes('done') || s.includes('ready')) return 'Ready to save';
  if (s.includes('fail')) return 'Download failed';
  return stage;
}

export function classifyLogLine(line) {
  const low = String(line || '').toLowerCase();
  if (low.includes('[complete]') || low.includes('done!') || low.includes('100%')) {
    return 'text-emerald-400';
  }
  if (
    low.includes('[error]') ||
    low.includes('[failed]') ||
    low.startsWith('error:') ||
    low.startsWith('failed:')
  ) {
    return 'text-red-400';
  }
  if (low.includes('[loaded]') || low.includes('[fallback]') || low.startsWith('fetching')) {
    return 'text-zinc-200';
  }
  if (low.includes('[download]') || low.includes('eta')) {
    return 'text-emerald-300/90';
  }
  if (low.includes('warning')) {
    return 'text-amber-400';
  }
  return 'text-zinc-400';
}

export const DEFAULT_QUALITY_OPTIONS = [
  { id: 'lossless-16', label: 'CD Quality — FLAC 16-bit' },
  { id: 'lossless-24', label: 'Studio Hi-Res — FLAC 24-bit' },
  { id: 'alac-16', label: 'Apple Lossless — ALAC 16-bit' },
  { id: 'alac-24', label: 'Apple Hi-Res — ALAC 24-bit' },
  { id: 'mp3', label: 'Standard — MP3 320 kbps' },
  { id: 'aac', label: 'Small File — AAC' },
  { id: 'source', label: 'Best Original Source' },
];
