const STORAGE_KEY = 'amazoe_recent_downloads_v1';
const MAX_HISTORY_ITEMS = 20;

export function normalizeCacheUrl(url) {
  return String(url || '')
    .trim()
    .split('?')[0]
    .replace(/\/+$/, '')
    .toLowerCase();
}

export function loadHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    const valid = parsed.filter(
      (item) =>
        item &&
        item.url &&
        Array.isArray(item.files) &&
        item.files.length > 0 &&
        typeof item.expiresAt === 'number' &&
        item.expiresAt > now,
    );
    if (valid.length !== parsed.length) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(valid));
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveHistory(items) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(items.slice(0, MAX_HISTORY_ITEMS)),
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function upsertHistoryItem(entry) {
  const key = `${normalizeCacheUrl(entry.url)}|${String(entry.format || '').toLowerCase()}`;
  const current = loadHistory().filter((item) => item.key !== key);
  const next = [{ ...entry, key }, ...current].slice(0, MAX_HISTORY_ITEMS);
  saveHistory(next);
  return next;
}

export function removeHistoryItem(key) {
  const next = loadHistory().filter((item) => item.key !== key);
  saveHistory(next);
  return next;
}

export function clearHistory() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
  return [];
}

export function findCachedHistory(url, format) {
  const key = `${normalizeCacheUrl(url)}|${String(format || '').toLowerCase()}`;
  const now = Date.now();
  return (
    loadHistory().find((item) => item.key === key && item.expiresAt > now + 60000) ||
    null
  );
}

export function formatRemaining(expiresAt) {
  const diffSec = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
  if (diffSec <= 0) return 'Expired';
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  if (hrs >= 1) return `${hrs}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}
