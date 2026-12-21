import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Download, Loader2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  fetchHealth,
  fetchJobStatus,
  fetchPreview,
  startDownloadJob,
} from './lib/api';
import {
  DEFAULT_QUALITY_OPTIONS,
  friendlyStage,
  isValidHttpUrl,
  isValidMusicUrl,
} from './lib/utils';
import { StudioHeader } from './components/StudioHeader';
import { LinkInput } from './components/LinkInput';
import { TrackPreview } from './components/TrackPreview';
import { QualitySelect } from './components/QualitySelect';
import { ProgressPanel } from './components/ProgressPanel';
import { ReadyFiles } from './components/ReadyFiles';
import { ServerPanel } from './components/ServerPanel';

export default function App() {
  const [url, setUrl] = useState('');
  const [format, setFormat] = useState('lossless-16');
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

  const [health, setHealth] = useState(null);
  const [serverStatus, setServerStatus] = useState('online');
  const [logs, setLogs] = useState('');

  const inputRef = useRef(null);
  const urlRef = useRef('');
  const lastPreviewUrlRef = useRef('');
  const previewTimerRef = useRef(null);
  const previewAbortRef = useRef(null);
  const hintTimerRef = useRef(null);
  const pollTimerRef = useRef(null);

  useEffect(() => {
    urlRef.current = url;
  }, [url]);

  const showHint = useCallback((text, warn = false) => {
    clearTimeout(hintTimerRef.current);
    setHint({ text, warn });
    hintTimerRef.current = setTimeout(() => setHint(null), 4000);
  }, []);

  const hideHint = useCallback(() => {
    clearTimeout(hintTimerRef.current);
    setHint(null);
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const data = await fetchHealth();
      setHealth(data);
      setServerStatus('online');
    } catch {
      setServerStatus('offline');
    }
  }, []);

  useEffect(() => {
    refreshHealth();
    const id = setInterval(refreshHealth, 12000);
    return () => {
      clearInterval(id);
      clearInterval(pollTimerRef.current);
      clearTimeout(previewTimerRef.current);
      clearTimeout(hintTimerRef.current);
      previewAbortRef.current?.abort();
    };
  }, [refreshHealth]);

  const runPreview = useCallback(async (rawUrl) => {
    const trimmed = String(rawUrl || '').trim();
    if (!isValidMusicUrl(trimmed)) return;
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
          title: data.title || 'Ready to download',
          artist: data.artist || 'Tap Download Song below',
          artwork_url: data.artwork_url || '',
          platform: data.platform || 'Track',
        });
      } else {
        setTrack({
          title: 'Link detected',
          artist: 'Preview unavailable — tap Download Song',
          artwork_url: '',
          platform: data.platform || 'Music Link',
        });
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      if (trimmed !== urlRef.current.trim()) return;
      setTrack({
        title: 'Link detected',
        artist: 'Tap Download Song to continue',
        artwork_url: '',
        platform: 'Music Link',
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

    if (isValidMusicUrl(trimmed)) {
      setPreviewLoading(true);
      previewTimerRef.current = setTimeout(() => runPreview(trimmed), 400);
    }
  };

  const handlePasteEvent = () => {
    setTimeout(() => {
      const val = inputRef.current?.value || '';
      hideHint();
      setError('');
      runPreview(val);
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
        runPreview(txt);
      } else {
        showHint('Clipboard is empty. Copy a song link first.');
      }
    } catch {
      inputRef.current?.focus();
      showHint('Tap and hold inside the box, then choose Paste.');
    }
  };

  const handleClear = () => {
    if (busy) return;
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

  const handleDownload = async () => {
    const trimmed = url.trim();
    if (!trimmed) {
      showHint('Please paste a song or album link first.', true);
      inputRef.current?.focus();
      return;
    }
    if (!isValidMusicUrl(trimmed)) {
      showHint('That does not look like a valid music link.', true);
      inputRef.current?.focus();
      return;
    }

    if (trimmed !== lastPreviewUrlRef.current) {
      runPreview(trimmed);
    }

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
    setLogs('Starting download request...');

    clearInterval(pollTimerRef.current);

    try {
      const { job_id: jobId } = await startDownloadJob(trimmed, format);

      pollTimerRef.current = setInterval(async () => {
        try {
          const s = await fetchJobStatus(jobId);
          if (s.logs) setLogs(s.logs);
          if (s.health) setHealth(s.health);

          if (s.title || s.artwork_url) {
            setPreviewLoading(false);
            setTrack((prev) => ({
              title: s.title || prev?.title || 'Ready to download',
              artist: s.artist || prev?.artist || '',
              artwork_url: isValidHttpUrl(s.artwork_url)
                ? s.artwork_url
                : prev?.artwork_url || '',
              platform: s.quality_label || s.source || prev?.platform || 'Track',
            }));
          }

          if (s.status === 'done') {
            clearInterval(pollTimerRef.current);
            setBusy(false);
            setProgressState({
              visible: true,
              progress: 100,
              label: 'Ready to save',
              eta: '',
              done: true,
            });
            setQualityLabel(s.quality_label || '');
            setFiles(s.files || []);
          } else if (s.status === 'error') {
            clearInterval(pollTimerRef.current);
            setBusy(false);
            setProgressState((p) => ({ ...p, visible: false }));
            setError(
              'Could not download this link. Try another link or quality, or check logs below.',
            );
            refreshHealth();
          } else {
            setProgressState({
              visible: true,
              progress: s.progress,
              label: friendlyStage(s.stage),
              eta: s.eta,
              done: false,
            });
          }
        } catch (pollErr) {
          clearInterval(pollTimerRef.current);
          setBusy(false);
          setProgressState((p) => ({ ...p, visible: false }));
          setError(pollErr?.message || 'Network error while checking progress.');
        }
      }, 1000);
    } catch (startErr) {
      setBusy(false);
      setProgressState((p) => ({ ...p, visible: false }));
      const msg = startErr?.message || 'Could not reach the server. Check your connection.';
      setError(msg);
      setLogs(`Error: ${msg}`);
    }
  };

  return (
    <div className="studio-grid flex min-h-dvh w-full flex-col items-center justify-center px-4 py-6 pb-[calc(28px+env(safe-area-inset-bottom))] max-sm:justify-start max-sm:px-3">
      <main className="flex w-full max-w-[460px] flex-col gap-3.5">
        <motion.section
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="flex flex-col gap-4 rounded-3xl border border-white/[0.08] bg-[#13161E] p-6 shadow-2xl max-sm:rounded-2xl max-sm:p-4"
        >
          <StudioHeader
            status={serverStatus}
            ramPercent={health?.ram_percent ?? 0}
          />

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
            options={DEFAULT_QUALITY_OPTIONS}
            value={format}
            disabled={busy}
            onChange={setFormat}
          />

          <motion.button
            type="button"
            whileTap={busy ? undefined : { scale: 0.98 }}
            disabled={busy}
            onClick={handleDownload}
            className="inline-flex h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-zinc-100 text-sm font-semibold text-zinc-950 transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-65"
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="size-4" aria-hidden="true" />
            )}
            <span>{busy ? 'Preparing...' : 'Download Song'}</span>
          </motion.button>

          <ProgressPanel
            visible={progressState.visible}
            progress={progressState.progress}
            label={progressState.label}
            eta={progressState.eta}
            done={progressState.done}
          />

          <AnimatePresence initial={false}>
            {error && (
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

          <p className="pt-0.5 text-center text-xs leading-relaxed text-zinc-500 text-pretty">
            Spotify &middot; Apple Music &middot; Amazon &middot; Tidal &middot; Deezer &middot; Qobuz &middot; YouTube
          </p>
        </motion.section>

        <ServerPanel health={health} logs={logs} onExpand={refreshHealth} />

        <footer className="text-center text-[11px] text-zinc-600">
          Assembled by Umang Sattawan &middot; Powered by{' '}
          <a
            href="https://github.com/anandprtp/Antra"
            target="_blank"
            rel="noreferrer"
            className="text-zinc-500 underline-offset-2 transition-colors hover:text-zinc-300 hover:underline"
          >
            Antra
          </a>
        </footer>
      </main>
    </div>
  );
}
