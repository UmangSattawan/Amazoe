import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export function isAmazonMusicUrl(value) {
  const low = String(value || '').trim().toLowerCase();
  if (!/^https?:\/\//i.test(low)) return false;
  return (
    low.includes('music.amazon.') ||
    low.includes('amazon.') ||
    low.includes('music.apple.com')
  );
}

export function isValidHttpUrl(value) {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim());
}

export function friendlyStage(stage) {
  const s = String(stage || '').toLowerCase();
  if (s.includes('waiting in queue')) return stage;
  if (!s || s.includes('queued')) return 'Starting request...';
  if (s.includes('fetching from amazon')) return 'Connecting to Amazon Music...';
  if (s.includes('checking amazon')) return 'Checking available quality...';
  if (s.includes('matching')) return 'Matching track on Amazon Music...';
  if (s.includes('trying next')) return stage;
  if (s.includes('preparing amazon')) return 'Preparing lossless stream...';
  if (s.includes('downloading')) return 'Downloading audio...';
  if (s.includes('finalizing')) return 'Embedding artwork & metadata...';
  if (s.includes('creating temporary')) return 'Preparing direct download link...';
  if (s.includes('done') || s.includes('ready')) return 'Ready to save';
  if (s.includes('fail')) return 'Download failed';
  return stage;
}

export function classifyLogLine(line) {
  const low = String(line || '').toLowerCase();
  if (
    low.includes('[complete]') ||
    low.includes('done!') ||
    low.includes('ready on tmpfiles') ||
    low.includes('[cleanup]')
  ) {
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
  if (
    low.includes('[loaded]') ||
    low.includes('[resolved]') ||
    low.includes('[upload]') ||
    low.includes('[notice]') ||
    low.startsWith('fetching')
  ) {
    return 'text-zinc-200';
  }
  if (low.includes('[download]') || low.includes('eta')) {
    return 'text-sky-400';
  }
  if (low.includes('[quality]') || low.includes('warning') || low.includes('unavailable')) {
    return 'text-amber-400';
  }
  return 'text-zinc-400';
}

export const QUALITY_OPTIONS = [
  { id: 'lossless-24', title: 'FLAC 24-bit', tag: 'Hi-Res', desc: 'Studio Master' },
  { id: 'lossless-16', title: 'FLAC 16-bit', tag: 'CD', desc: 'Lossless Audio' },
  { id: 'alac-24', title: 'ALAC 24-bit', tag: 'Hi-Res', desc: 'Apple Lossless' },
  { id: 'alac-16', title: 'ALAC 16-bit', tag: 'CD', desc: 'Apple Lossless' },
  { id: 'mp3', title: 'MP3 320k', tag: '320', desc: 'Universal' },
  { id: 'aac', title: 'AAC', tag: 'Lite', desc: 'Compact File' },
  { id: 'source', title: 'Best Source', tag: 'Auto', desc: 'Original Tier' },
];
