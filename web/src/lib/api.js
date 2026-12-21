async function parseJsonSafe(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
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

export async function fetchJobStatus(jobId) {
  const res = await fetch(`/api/status/${encodeURIComponent(jobId)}`);
  if (!res.ok) {
    throw new Error('Connection lost or server restarted. Please try again.');
  }
  return res.json();
}
