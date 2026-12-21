import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Cloud, Download, ShieldCheck, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  fetchHealth,
  fetchJobStatus,
  fetchPreview,
  startDownloadJob,
} from './lib/api';
import {
  friendlyStage,
  isAmazonMusicUrl,
  isValidHttpUrl,
  QUALITY_OPTIONS,
} from './lib/utils';
import {
  clearHistory,
  findCachedHistory,
  loadHistory,
  removeHistoryItem,
  upsertHistoryItem,
} from './lib/history';
import { StudioHeader } from './components/StudioHeader';
import { LinkInput } from './components/LinkInput';
import { TrackPreview } from './components/TrackPreview';
import { QualitySelect } from './components/QualitySelect';
import { ProgressPanel } from './components/ProgressPanel';
import { ReadyFiles } from './components/ReadyFiles';
import { RecentHistory } from './components/RecentHistory';
import { ServerPanel } from './components/ServerPanel';

const MAX_POLL_RETRIES = 4;

function ActiveEqBars() {
  return (
    <span className="inline-flex h-3.5 items-center gap-[3px]" aria-hidden="true">
      {[0, 0.14, 0.28].map((delay, i) => (
        <motion.span
          key={i}
          className="h-3.5 w-[2.5px] origin-center rounded-full bg-zinc-950"
          animate={{ scaleY: [0.35, 1, 0.45] }}
          transition={{
            duration: 0.7,
            repeat: Infinity,
            ease: 'easeInOut',
            delay,
          }}
        />
      ))}
    </span>
  );
}

export default function App() {
  const [url, setUrl] = useState('');
  const [format, setFormat] = useState('lossless-24');
  const [busy, setBusy] = useState(false);

  const [hint, setHint] = useState(null);
  const [error, setError] = useState('');

  const [previewLoading, setPreviewLoading] = useState(false);
  const [track, setTrack] = useState(null);

  const [progressState, setProgressState] = useState({
    visible: false,
    progress: 0,
    label: '',
    eta: '',
    done: false,
  });
  const [files, setFiles] = useState([]);
  const [qualityLabel, setQualityLabel] = useState('');
  const [history, setHistory] = useState(() => loadHistory());

  const [health, setHealth] = useState(null);
  const [queue, setQueue] = useState({ active: 0, queued: 0, total: 0 });
  const [serverStatus, setServerStatus] = useState('online');
  const [logs, setLogs] = useState('');

  const inputRef = useRef(null);
  const urlRef = useRef('');
  const lastPreviewUrlRef = useRef('');
  const previewTimerRef = useRef(null);
  const previewAbortRef = useRef(null);
  const hintTimerRef = useRef(null);

  const activeJobRef = useRef(null);
  const pollTimeoutRef = useRef(null);
  const pollAbortRef = useRef(null);

  useEffect(() => {
    urlRef.current = url;
  }, [url]);

  const stopPolling = useCallback(() => {
    activeJobRef.current = null;
    clearTimeout(pollTimeoutRef.current);
    pollAbortRef.current?.abort();
    pollAbortRef.current = null;
  }, []);

  const showHint = useCallback((text, warn = false) => {
    clearTimeout(hintTimerRef.current);
    setHint({ text, warn });
    hintTimerRef.current = setTimeout(() => setHint(null), 4500);
  }, []);

  const hideHint = useCallback(() => {
    clearTimeout(hintTimerRef.current);
    setHint(null);
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const data = await fetchHealth();
      setHealth(data);
      if (data.queue) setQueue(data.queue);
      setServerStatus('online');
    } catch {
      setServerStatus('offline');
    }
  }, []);

  useEffect(() => {
    refreshHealth();
    const id = setInterval(refreshHealth, 12000);
    const pruneId = setInterval(() => setHistory(loadHistory()), 60000);
    return () => {
      clearInterval(id);
      clearInterval(pruneId);
      stopPolling();
      clearTimeout(previewTimerRef.current);
      clearTimeout(hintTimerRef.current);
      previewAbortRef.current?.abort();
    };
  }, [refreshHealth, stopPolling]);

  const runPreview = useCallback(async (rawUrl) => {
    const trimmed = String(rawUrl || '').trim();
    if (!isAmazonMusicUrl(trimmed)) return;
    if (trimmed === lastPreviewUrlRef.current) return;

    lastPreviewUrlRef.current = trimmed;
    previewAbortRef.current?.abort();
    const controller = new AbortController();
    previewAbortRef.current = controller;

    setPreviewLoading(true);
    try {
      const { ok, data } = await fetchPreview(trimmed, controller.signal);
      if (trimmed !== urlRef.current.trim()) return;
      if (ok) {
        setTrack({
          title: data.title || 'Amazon Music Track',
          artist: data.artist || 'Ready to download',
          artwork_url: data.artwork_url || '',
          platform: 'Amazon Music',
        });
      } else {
        setTrack({
          title: 'Amazon Music link ready',
          artist: 'Tap Download Audio to fetch artwork & lossless file',
          artwork_url: '',
          platform: 'Amazon Music',
        });
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      if (trimmed !== urlRef.current.trim()) return;
      setTrack({
        title: 'Amazon Music link ready',
        artist: 'Tap Download Audio to continue',
        artwork_url: '',
        platform: 'Amazon Music',
      });
    } finally {
      if (trimmed === urlRef.current.trim()) {
        setPreviewLoading(false);
      }
    }
  }, []);

  const handleUrlChange = (nextVal) => {
    setUrl(nextVal);
    hideHint();
    setError('');
    clearTimeout(previewTimerRef.current);

    const trimmed = nextVal.trim();
    if (!trimmed) {
      lastPreviewUrlRef.current = '';
      previewAbortRef.current?.abort();
      setPreviewLoading(false);
      setTrack(null);
      return;
    }

    if (isAmazonMusicUrl(trimmed)) {
      setPreviewLoading(true);
      previewTimerRef.current = setTimeout(() => runPreview(trimmed), 400);
    } else if (/^https?:\/\//i.test(trimmed)) {
      setPreviewLoading(false);
      setTrack(null);
      showHint('Amazon Music links only (e.g. music.amazon.com/...)', true);
    }
  };

  const handlePasteEvent = () => {
    setTimeout(() => {
      const val = (inputRef.current?.value || '').trim();
      hideHint();
      setError('');
      if (isAmazonMusicUrl(val)) {
        runPreview(val);
      } else if (val) {
        showHint('Amazon Music links only (e.g. music.amazon.com/...)', true);
      }
    }, 40);
  };

  const handlePasteClick = async () => {
    if (busy) return;
    setError('');
    try {
      const txt = String((await navigator.clipboard.readText()) || '').trim();
      if (txt) {
        setUrl(txt);
        hideHint();
        if (isAmazonMusicUrl(txt)) {
          runPreview(txt);
        } else {
          setTrack(null);
          showHint('Amazon Music links only (e.g. music.amazon.com/...)', true);
        }
      } else {
        showHint('Clipboard is empty. Copy an Amazon Music link first.');
      }
    } catch {
      inputRef.current?.focus();
      showHint('Tap and hold inside the box, then choose Paste.');
    }
  };

  const handleClear = () => {
    if (busy) return;
    stopPolling();
    clearTimeout(previewTimerRef.current);
    previewAbortRef.current?.abort();
    lastPreviewUrlRef.current = '';
    setUrl('');
    setPreviewLoading(false);
    setTrack(null);
    setError('');
    hideHint();
    setProgressState({ visible: false, progress: 0, label: '', eta: '', done: false });
    setFiles([]);
    setQualityLabel('');
    inputRef.current?.focus();
  };

  const schedulePoll = useCallback(
    (jobId, attempt = 0) => {
      if (activeJobRef.current !== jobId) return;

      const delayMs = attempt === 0 ? 1000 : Math.min(2500, 1000 + attempt * 500);
      pollTimeoutRef.current = setTimeout(async () => {
        if (activeJobRef.current !== jobId) return;

        const controller = new AbortController();
        pollAbortRef.current = controller;

        try {
          const s = await fetchJobStatus(jobId, controller.signal);
          if (activeJobRef.current !== jobId) return;

          if (s.logs) setLogs(s.logs);
          if (s.health) setHealth(s.health);
          if (s.queue) setQueue(s.queue);

          if (s.title || s.artwork_url) {
            setPreviewLoading(false);
            setTrack((prev) => ({
              title: s.title || prev?.title || 'Amazon Music Track',
              artist: s.artist || prev?.artist || '',
              artwork_url: isValidHttpUrl(s.artwork_url)
                ? s.artwork_url
                : prev?.artwork_url || '',
              platform: s.quality_label || 'Amazon Music',
            }));
          }

          if (s.status === 'done') {
            stopPolling();
            setError('');
            setBusy(false);
            setProgressState({
              visible: true,
              progress: 100,
              label: s.cache_hit ? 'Ready (instant cache)' : 'Ready to save',
              eta: '',
              done: true,
            });
            setQualityLabel(s.quality_label || '');
            const doneFiles = s.files || [];
            setFiles(doneFiles);
            if (doneFiles.length > 0 && doneFiles[0]?.storage === 'tmpfiles') {
              const expireSec = Number(doneFiles[0].expires_in_sec) || 172800;
              const expiresAt = s.expires_at
                ? s.expires_at * 1000
                : Date.now() + expireSec * 1000;
              const nextHistory = upsertHistoryItem({
                url: urlRef.current.trim(),
                format,
                title: s.title || '',
                artist: s.artist || '',
                artwork_url: s.artwork_url || '',
                quality_label: s.quality_label || '',
                files: doneFiles,
                expiresAt,
              });
              setHistory(nextHistory);
            }
            refreshHealth();
          } else if (s.status === 'error') {
            stopPolling();
            setBusy(false);
            setProgressState((p) => ({ ...p, visible: false }));
            setError(
              'Could not download this Amazon Music link. Try another link or check logs below.',
            );
            refreshHealth();
          } else {
            setError('');
            setProgressState({
              visible: true,
              progress: s.progress,
              label: friendlyStage(s.stage),
              eta: s.eta,
              done: false,
            });
            schedulePoll(jobId, 0);
          }
        } catch (pollErr) {
          if (pollErr?.name === 'AbortError' || activeJobRef.current !== jobId) return;

          if (attempt < MAX_POLL_RETRIES) {
            schedulePoll(jobId, attempt + 1);
            return;
          }

          stopPolling();
          setBusy(false);
          setProgressState((p) => ({ ...p, visible: false }));
          setError(
            pollErr?.message || 'Connection interrupted while checking progress. Please try again.',
          );
          refreshHealth();
        }
      }, delayMs);
    },
    [refreshHealth, stopPolling],
  );

  const handleDownload = async () => {
    const trimmed = url.trim();
    if (!trimmed) {
      showHint('Please paste an Amazon Music link first.', true);
      inputRef.current?.focus();
      return;
    }
    if (!isAmazonMusicUrl(trimmed)) {
      showHint('Amazoe supports Amazon Music links only (music.amazon.*).', true);
      inputRef.current?.focus();
      return;
    }

    if (trimmed !== lastPreviewUrlRef.current) {
      runPreview(trimmed);
    }

    // Instant local 48h cache hit — zero server load!
    const localCached = findCachedHistory(trimmed, format);
    if (localCached) {
      stopPolling();
      hideHint();
      setError('');
      setBusy(false);
      if (localCached.title || localCached.artwork_url) {
        setPreviewLoading(false);
        setTrack({
          title: localCached.title || 'Amazon Music Track',
          artist: localCached.artist || '',
          artwork_url: localCached.artwork_url || '',
          platform: localCached.quality_label || 'Amazon Music',
        });
      }
      setQualityLabel(localCached.quality_label || '');
      setFiles(localCached.files || []);
      setProgressState({
        visible: true,
        progress: 100,
        label: 'Ready (instant local cache)',
        eta: '',
        done: true,
      });
      setLogs('[Cache] Instant hit from browser 48h history — zero server load.');
      return;
    }

    stopPolling();
    hideHint();
    setError('');
    setFiles([]);
    setQualityLabel('');
    setBusy(true);
    setProgressState({
      visible: true,
      progress: 6,
      label: 'Connecting...',
      eta: '',
      done: false,
    });
    setLogs('Starting Amazon Music download...');

    try {
      const started = await startDownloadJob(trimmed, format);
      if (started.queue) setQueue(started.queue);
      activeJobRef.current = started.job_id;
      if (started.queue_position > 0) {
        setProgressState({
          visible: true,
          progress: 4,
          label: `Waiting in queue (#${started.queue_position})...`,
          eta: '',
          done: false,
        });
      }
      schedulePoll(started.job_id, 0);
    } catch (startErr) {
      stopPolling();
      setBusy(false);
      setProgressState((p) => ({ ...p, visible: false }));
      const msg = startErr?.message || 'Could not reach the server. Check your connection.';
      setError(msg);
      setLogs(`Error: ${msg}`);
    }
  };

  const cloudEnabled = health?.temp_storage?.enabled !== false;

  return (
    <div className="paper-canvas flex min-h-dvh w-full flex-col items-center px-4 py-6 pb-[calc(32px+env(safe-area-inset-bottom))] sm:py-10">
      <div className="flex w-full max-w-[540px] flex-col gap-5">
        <StudioHeader
          status={serverStatus}
          ramPercent={health?.ram_percent ?? 0}
          queue={queue}
        />

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, delay: 0.04, ease: 'easeOut' }}
          className="flex flex-col gap-1.5 pt-1 text-center"
        >
          <h1 className="text-balance text-2xl font-bold text-zinc-100 sm:text-3xl">
            Lossless Amazon Music.
          </h1>
          <p className="mx-auto max-w-md text-pretty text-sm text-zinc-400">
            Clean filenames, embedded artwork, automatic quality fallback, and instant temp cloud links.
          </p>
        </motion.div>

        <motion.main
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.26, delay: 0.07, ease: 'easeOut' }}
          className="studio-card flex flex-col gap-5 rounded-3xl p-5 sm:p-6"
        >
          <LinkInput
            inputRef={inputRef}
            value={url}
            disabled={busy}
            hint={hint}
            onChange={handleUrlChange}
            onPasteEvent={handlePasteEvent}
            onPasteClick={handlePasteClick}
            onClear={handleClear}
            onEnter={handleDownload}
          />

          <TrackPreview loading={previewLoading} track={track} />

          <QualitySelect
            options={QUALITY_OPTIONS}
            value={format}
            disabled={busy}
            onChange={setFormat}
          />

          <motion.button
            type="button"
            whileHover={busy ? undefined : { y: -1 }}
            whileTap={busy ? undefined : { scale: 0.985 }}
            disabled={busy}
            onClick={handleDownload}
            className="inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-zinc-100 text-sm font-semibold text-zinc-950 transition-colors hover:bg-white disabled:cursor-wait disabled:opacity-75"
          >
            {busy ? <ActiveEqBars /> : <Download className="size-4" aria-hidden="true" />}
            <span>{busy ? 'Downloading...' : 'Download Audio'}</span>
          </motion.button>

          <ProgressPanel
            visible={progressState.visible}
            progress={progressState.progress}
            label={progressState.label}
            eta={progressState.eta}
            done={progressState.done}
          />

          <AnimatePresence initial={false}>
            {error && files.length === 0 && (
              <motion.div
                key="error-banner"
                role="alert"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0, transition: { duration: 0.16, ease: 'easeOut' } }}
                exit={{ opacity: 0, y: -2, transition: { duration: 0.12, ease: 'easeOut' } }}
                className="flex items-start gap-2.5 rounded-xl border border-red-400/25 bg-red-400/10 p-3 text-xs leading-relaxed text-red-200"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-400" aria-hidden="true" />
                <span className="text-pretty">{error}</span>
              </motion.div>
            )}
          </AnimatePresence>

          <ReadyFiles
            files={files}
            qualityLabel={qualityLabel}
            fallbackFormat={format}
          />

          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 border-t border-white/[0.06] pt-3.5 text-[11px] text-zinc-500">
            <span className="inline-flex items-center gap-1">
              <Sparkles className="size-3 text-sky-400" aria-hidden="true" />
              Clean filenames
            </span>
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="size-3 text-sky-400" aria-hidden="true" />
              Full cover &amp; tags
            </span>
            {cloudEnabled && (
              <span className="inline-flex items-center gap-1">
                <Cloud className="size-3 text-sky-400" aria-hidden="true" />
                tmpfiles.org links
              </span>
            )}
          </div>
        </motion.main>

        <RecentHistory
          items={history}
          onRemove={(key) => setHistory(removeHistoryItem(key))}
          onClearAll={() => setHistory(clearHistory())}
        />

        <ServerPanel health={health} logs={logs} onExpand={refreshHealth} />

        <footer className="text-center text-[11px] text-zinc-600">
          Assembled by Umang Sattawan &middot; Powered by{' '}
          <a
            href="https://github.com/anandprtp/Antra"
            target="_blank"
            rel="noreferrer"
            className="text-zinc-400 underline-offset-2 transition-colors hover:text-zinc-100 hover:underline"
          >
            Antra
          </a>
        </footer>
      </div>
    </div>
  );
}
