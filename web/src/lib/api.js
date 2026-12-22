async function parseJsonSafe(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

export async function fetchAvailableFormats(url, signal) {
  const res = await fetch(`/api/formats?url=${encodeURIComponent(url)}`, { signal });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(data.error || 'Could not inspect available formats.');
  }
  return data;
}

export async function searchAmazonSongs(query, page = 1, signal) {
  const params = new URLSearchParams({
    q: query,
    page: String(page),
    limit: '14',
  });
  const res = await fetch(`/api/search?${params.toString()}`, { signal });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(data.error || 'Could not search Amazon Music right now.');
  }
  return {
    results: data.results || [],
    page: data.page || page,
    hasMore: Boolean(data.has_more),
  };
}

export async function fetchPreview(url, signal) {
  const res = await fetch('/api/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
    signal,
  });
  const data = await parseJsonSafe(res);
  return { ok: res.ok && Boolean(data.ok), data };
}

export async function fetchHealth() {
  const res = await fetch('/api/health');
  if (!res.ok) throw new Error('Health check failed');
  return res.json();
}

export async function startDownloadJob(url, format) {
  const res = await fetch('/api/download', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, format }),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(data.error || 'Could not start download. Please try again.');
  }
  return data;
}

export async function fetchJobStatus(jobId, signal) {
  const res = await fetch(`/api/status/${encodeURIComponent(jobId)}`, {
    signal,
    cache: 'no-store',
  });
  if (!res.ok) {
    const err = new Error('Connection lost or server restarted. Please try again.');
    err.status = res.status;
    throw err;
  }
  return res.json();
}
