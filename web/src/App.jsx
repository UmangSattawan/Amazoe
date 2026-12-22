import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Cloud, Download, ShieldCheck, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  fetchAvailableFormats,
  fetchHealth,
  fetchJobStatus,
  fetchPreview,
  searchAmazonSongs,
  startDownloadJob,
} from './lib/api';
import {
  friendlyStage,
  isAmazonMusicUrl,
  isValidHttpUrl,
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
import { SearchResults } from './components/SearchResults';
import { TrackPreview } from './components/TrackPreview';
import { QualitySelect } from './components/QualitySelect';
import { ProgressPanel } from './components/ProgressPanel';
import { ReadyFiles } from './components/ReadyFiles';
import { RecentHistory } from './components/RecentHistory';
import { ServerPanel } from './components/ServerPanel';

const MAX_POLL_RETRIES = 4;

function ActiveEqBars({ dark = true }) {
  return (
    <span className="inline-flex h-3.5 items-center gap-[3px]" aria-hidden="true">
      {[0, 0.14, 0.28].map((delay, i) => (
        <motion.span
          key={i}
          className={`h-3.5 w-[2.5px] origin-center rounded-full ${dark ? 'bg-zinc-950' : 'bg-white'}`}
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
  const [selectedUrl, setSelectedUrl] = useState('');
  const [selectedFormat, setSelectedFormat] = useState('');
  const [lastFormat, setLastFormat] = useState('lossless-16');
  const [busy, setBusy] = useState(false);

  const [hint, setHint] = useState(null);
  const [error, setError] = useState('');

  // Search + pagination state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchPage, setSearchPage] = useState(1);
  const [searchHasMore, setSearchHasMore] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchDone, setSearchDone] = useState(false);
  const [searchResults, setSearchResults] = useState([]);

  // Track preview & real probed available formats
  const [previewLoading, setPreviewLoading] = useState(false);
  const [track, setTrack] = useState(null);
  const [formatsLoading, setFormatsLoading] = useState(false);
  const [availableFormats, setAvailableFormats] = useState([]);
  const [formatsProbed, setFormatsProbed] = useState(false);
  const [hasAtmos, setHasAtmos] = useState(false);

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
  const formatsAbortRef = useRef(null);
  const searchTimerRef = useRef(null);
  const searchAbortRef = useRef(null);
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
    const id = setInterval(refreshHealth, 10000);
    const pruneId = setInterval(() => setHistory(loadHistory()), 60000);
    return () => {
      clearInterval(id);
      clearInterval(pruneId);
      stopPolling();
      clearTimeout(previewTimerRef.current);
      clearTimeout(searchTimerRef.current);
      clearTimeout(hintTimerRef.current);
      previewAbortRef.current?.abort();
      formatsAbortRef.current?.abort();
      searchAbortRef.current?.abort();
    };
  }, [refreshHealth, stopPolling]);

  // Merge server-reported cached flags with browser's 48h localStorage cache
  const mergedFormats = useMemo(() => {
    const target = (selectedUrl || url).trim();
    return availableFormats.map((opt) => {
      const localHit = target ? Boolean(findCachedHistory(target, opt.id)) : false;
      return {
        ...opt,
        cached: Boolean(opt.cached || localHit),
      };
    });
  }, [availableFormats, history, selectedUrl, url]);

  // Compute the exact quality badge shown on the big TrackPreview card
  const activeFormatObj = useMemo(() => {
    const selectable = mergedFormats.filter((f) => f.available !== false);
    if (selectable.length === 0) return null;
    if (selectedFormat) {
      const match = selectable.find((f) => f.id === selectedFormat);
      if (match) return match;
    }
    return selectable[0];
  }, [mergedFormats, selectedFormat]);

  const previewBadgeLabel = useMemo(() => {
    if (qualityLabel && files.length > 0) return qualityLabel;
    if (activeFormatObj) {
      const shortDetail = activeFormatObj.detail?.split(' · ')[0] || '';
      return shortDetail && !shortDetail.includes('(')
        ? `${activeFormatObj.title} · ${shortDetail}`
        : activeFormatObj.title;
    }
    return 'Amazon Music';
  }, [activeFormatObj, files.length, qualityLabel]);

  const loadFormatsForUrl = useCallback(async (targetUrl) => {
    const cleanUrl = String(targetUrl || '').trim();
    if (!isAmazonMusicUrl(cleanUrl)) return;

    formatsAbortRef.current?.abort();
    const controller = new AbortController();
    formatsAbortRef.current = controller;

    setFormatsLoading(true);
    setAvailableFormats([]);
    setSelectedFormat('');
    setFormatsProbed(false);
    setHasAtmos(false);

    try {
      const data = await fetchAvailableFormats(cleanUrl, controller.signal);
      if (cleanUrl !== urlRef.current.trim()) return;
      const fmts = data.formats || [];
      setAvailableFormats(fmts);
      setFormatsProbed(Boolean(data.probed));
      setHasAtmos(Boolean(data.has_atmos));
      if (fmts.length > 0) {
        setSelectedFormat(data.best_format_id || fmts[0].id);
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      if (cleanUrl !== urlRef.current.trim()) return;
      const fallback = [
        { id: 'lossless-16', title: 'FLAC 16-bit', detail: '16-bit / 44.1kHz · Phone-safe', tag: 'CD', phone_locked: false, cached: false },
        { id: 'mp3', title: 'MP3 320k', detail: 'Universal · Small file', tag: '320k', phone_locked: false, cached: false },
      ];
      setAvailableFormats(fallback);
      setSelectedFormat('lossless-16');
      setFormatsProbed(false);
    } finally {
      if (cleanUrl === urlRef.current.trim()) {
        setFormatsLoading(false);
      }
    }
  }, []);

  const runSearch = useCallback(async (rawQuery) => {
    const q = String(rawQuery || '').trim();
    if (q.length < 2 || isAmazonMusicUrl(q)) return;

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setSearchQuery(q);
    setSearchPage(1);
    setSearchHasMore(false);
    setSearchLoading(true);
    setSearchDone(false);
    setError('');

    try {
      const { results: hits, hasMore } = await searchAmazonSongs(q, 1, controller.signal);
      if (q !== urlRef.current.trim()) return;
      setSearchResults(hits);
      setSearchHasMore(hasMore);
      setSearchDone(true);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      if (q !== urlRef.current.trim()) return;
      setSearchResults([]);
      setSearchHasMore(false);
      setSearchDone(true);
    } finally {
      if (q === urlRef.current.trim()) {
        setSearchLoading(false);
      }
    }
  }, []);

  const handleLoadMore = useCallback(async () => {
    if (loadingMore || !searchHasMore || !searchQuery) return;
    const nextPage = searchPage + 1;
    setLoadingMore(true);
    try {
      const { results: moreHits, hasMore } = await searchAmazonSongs(searchQuery, nextPage);
      setSearchResults((prev) => {
        const seen = new Set(prev.map((item) => item.asin));
        const unique = moreHits.filter((item) => !seen.has(item.asin));
        return [...prev, ...unique];
      });
      setSearchPage(nextPage);
      setSearchHasMore(hasMore);
    } catch {
      setSearchHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, searchHasMore, searchPage, searchQuery]);

  const runPreviewAndProbe = useCallback(async (rawUrl) => {
    const trimmed = String(rawUrl || '').trim();
    if (!isAmazonMusicUrl(trimmed)) return;
    if (trimmed === lastPreviewUrlRef.current) return;

    lastPreviewUrlRef.current = trimmed;
    setSelectedUrl(trimmed);
    setQualityLabel('');
    setFiles([]);
    previewAbortRef.current?.abort();
    const controller = new AbortController();
    previewAbortRef.current = controller;

    setPreviewLoading(true);
    loadFormatsForUrl(trimmed);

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
          artist: 'Choose an available format below',
          artwork_url: '',
          platform: 'Amazon Music',
        });
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      if (trimmed !== urlRef.current.trim()) return;
      setTrack({
        title: 'Amazon Music link ready',
        artist: 'Choose an available format below',
        artwork_url: '',
        platform: 'Amazon Music',
      });
    } finally {
      if (trimmed === urlRef.current.trim()) {
        setPreviewLoading(false);
      }
    }
  }, [loadFormatsForUrl]);

  const handleSelectSearchResult = useCallback((item) => {
    const targetUrl = String(item.url || '').trim();
    if (!isAmazonMusicUrl(targetUrl)) return;

    clearTimeout(searchTimerRef.current);
    searchAbortRef.current?.abort();
    setSearchResults([]);
    setSearchDone(false);
    setSearchHasMore(false);
    setSearchLoading(false);
    setError('');
    setFiles([]);
    setQualityLabel('');
    setProgressState({ visible: false, progress: 0, label: '', eta: '', done: false });

    urlRef.current = targetUrl;
    lastPreviewUrlRef.current = targetUrl;
    setUrl(targetUrl);
    setSelectedUrl(targetUrl);
    setPreviewLoading(false);
    setTrack({
      title: item.title,
      artist: item.artist,
      artwork_url: item.artwork_url || '',
      platform: 'Amazon Music',
    });

    loadFormatsForUrl(targetUrl);
  }, [loadFormatsForUrl]);

  const handleUrlChange = (nextVal) => {
    setUrl(nextVal);
    hideHint();
    setError('');
    clearTimeout(previewTimerRef.current);
    clearTimeout(searchTimerRef.current);

    const trimmed = nextVal.trim();
    if (!trimmed) {
      lastPreviewUrlRef.current = '';
      setSelectedUrl('');
      setSelectedFormat('');
      setQualityLabel('');
      setFiles([]);
      setProgressState({ visible: false, progress: 0, label: '', eta: '', done: false });
      previewAbortRef.current?.abort();
      formatsAbortRef.current?.abort();
      searchAbortRef.current?.abort();
      setPreviewLoading(false);
      setFormatsLoading(false);
      setAvailableFormats([]);
      setSearchLoading(false);
      setSearchDone(false);
      setSearchHasMore(false);
      setSearchResults([]);
      setTrack(null);
      return;
    }

    if (isAmazonMusicUrl(trimmed)) {
      searchAbortRef.current?.abort();
      setSearchLoading(false);
      setSearchDone(false);
      setSearchHasMore(false);
      setSearchResults([]);
      setPreviewLoading(true);
      previewTimerRef.current = setTimeout(() => runPreviewAndProbe(trimmed), 350);
    } else if (/^https?:\/\//i.test(trimmed)) {
      setPreviewLoading(false);
      setFormatsLoading(false);
      setAvailableFormats([]);
      setSearchLoading(false);
      setSearchDone(false);
      setSearchHasMore(false);
      setSearchResults([]);
      setTrack(null);
      showHint('Amazon Music links only — or type a song name to search!', true);
    } else if (trimmed.length >= 2) {
      setTrack(null);
      setQualityLabel('');
      setFiles([]);
      setPreviewLoading(false);
      setFormatsLoading(false);
      setAvailableFormats([]);
      setSelectedUrl('');
      searchTimerRef.current = setTimeout(() => runSearch(trimmed), 500);
    } else {
      setSearchResults([]);
      setSearchDone(false);
      setSearchHasMore(false);
      setSearchLoading(false);
    }
  };

  const handlePasteEvent = () => {
    setTimeout(() => {
      const val = (inputRef.current?.value || '').trim();
      hideHint();
      setError('');
      if (isAmazonMusicUrl(val)) {
        setSearchResults([]);
        setSearchDone(false);
        runPreviewAndProbe(val);
      } else if (/^https?:\/\//i.test(val)) {
        showHint('Amazon Music links only — or type a song name to search!', true);
      } else if (val.length >= 2) {
        runSearch(val);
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
          setSearchResults([]);
          setSearchDone(false);
          runPreviewAndProbe(txt);
        } else if (/^https?:\/\//i.test(txt)) {
          setTrack(null);
          showHint('Amazon Music links only — or type a song name to search!', true);
        } else {
          runSearch(txt);
        }
      } else {
        showHint('Clipboard is empty. Type a song name or copy an Amazon Music link.');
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
    clearTimeout(searchTimerRef.current);
    previewAbortRef.current?.abort();
    formatsAbortRef.current?.abort();
    searchAbortRef.current?.abort();
    lastPreviewUrlRef.current = '';
    setUrl('');
    setSelectedUrl('');
    setSelectedFormat('');
    setPreviewLoading(false);
    setFormatsLoading(false);
    setAvailableFormats([]);
    setFormatsProbed(false);
    setHasAtmos(false);
    setSearchQuery('');
    setSearchPage(1);
    setSearchHasMore(false);
    setSearchLoading(false);
    setSearchDone(false);
    setSearchResults([]);
    setTrack(null);
    setError('');
    hideHint();
    setProgressState({ visible: false, progress: 0, label: '', eta: '', done: false });
    setFiles([]);
    setQualityLabel('');
    inputRef.current?.focus();
  };

  const markFormatCachedLocally = useCallback((fmtId) => {
    setAvailableFormats((prev) =>
      prev.map((opt) => (opt.id === fmtId ? { ...opt, cached: true, available: true } : opt)),
    );
  }, []);

  const markFormatUnavailable = useCallback((fmtId) => {
    setAvailableFormats((prev) =>
      prev.map((opt) =>
        opt.id === fmtId
          ? { ...opt, available: false, cached: false, detail: 'Not available on track', tag: 'N/A' }
          : opt,
      ),
    );
  }, []);

  const schedulePoll = useCallback(
    (jobId, targetUrl, chosenFmt, attempt = 0) => {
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
            if (doneFiles.length > 0) {
              // If the requested quality wasn't actually available, mark it with ✗ Unavailable
              if (s.quality_mismatch) {
                markFormatUnavailable(chosenFmt);
                const deliveredLower = String(s.quality_label || '').toLowerCase();
                if (deliveredLower.includes('16-bit') || deliveredLower.includes('16bit')) {
                  setSelectedFormat('lossless-16');
                  if (doneFiles[0]?.storage === 'tmpfiles') {
                    markFormatCachedLocally('lossless-16');
                  }
                } else if (deliveredLower.includes('mp3')) {
                  setSelectedFormat('mp3');
                } else if (deliveredLower.includes('aac')) {
                  setSelectedFormat('aac');
                }
              } else if (doneFiles[0]?.storage === 'tmpfiles') {
                markFormatCachedLocally(chosenFmt);
              }
            }
            if (doneFiles.length > 0 && doneFiles[0]?.storage === 'tmpfiles') {
              const expireSec = Number(doneFiles[0].expires_in_sec) || 172800;
              const expiresAt = s.expires_at
                ? s.expires_at * 1000
                : Date.now() + expireSec * 1000;
              const nextHistory = upsertHistoryItem({
                url: targetUrl,
                format: chosenFmt,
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
              'Could not download this Amazon Music track. Try another format or check logs below.',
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
            schedulePoll(jobId, targetUrl, chosenFmt, 0);
          }
        } catch (pollErr) {
          if (pollErr?.name === 'AbortError' || activeJobRef.current !== jobId) return;

          if (attempt < MAX_POLL_RETRIES) {
            schedulePoll(jobId, targetUrl, chosenFmt, attempt + 1);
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
    [markFormatCachedLocally, markFormatUnavailable, refreshHealth, stopPolling],
  );

  const handleDownloadFormat = useCallback(
    async (chosenFmt) => {
      const targetUrl = (selectedUrl || url).trim();
      if (!isAmazonMusicUrl(targetUrl)) return;

      setSelectedFormat(chosenFmt);
      setLastFormat(chosenFmt);

      // Instant local 48h cache hit — zero server load!
      const localCached = findCachedHistory(targetUrl, chosenFmt);
      if (localCached) {
        stopPolling();
        hideHint();
        setError('');
        setBusy(false);
        if (localCached.title || localCached.artwork_url) {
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
      setLogs(`Starting Amazon Music download (${chosenFmt})...`);

      try {
        const started = await startDownloadJob(targetUrl, chosenFmt);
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
        schedulePoll(started.job_id, targetUrl, chosenFmt, 0);
      } catch (startErr) {
        stopPolling();
        setBusy(false);
        setProgressState((p) => ({ ...p, visible: false }));
        const msg = startErr?.message || 'Could not reach the server. Check your connection.';
        setError(msg);
        setLogs(`Error: ${msg}`);
      }
    },
    [hideHint, schedulePoll, selectedUrl, stopPolling, url],
  );

  const handleEnter = () => {
    const trimmed = url.trim();
    if (!trimmed) {
      showHint('Type a song name to search or paste an Amazon Music link.', true);
      inputRef.current?.focus();
      return;
    }
    if (isAmazonMusicUrl(trimmed)) {
      runPreviewAndProbe(trimmed);
      return;
    }
    if (/^https?:\/\//i.test(trimmed)) {
      showHint('Amazon Music links only — or type a song name to search!', true);
      inputRef.current?.focus();
      return;
    }
    clearTimeout(searchTimerRef.current);
    runSearch(trimmed);
  };

  const cloudEnabled = health?.temp_storage?.enabled !== false;

  return (
    <div className="paper-canvas flex min-h-dvh w-full flex-col items-center px-3 py-5 pb-[calc(28px+env(safe-area-inset-bottom))] sm:px-4 sm:py-10">
      <div className="flex w-full max-w-[540px] flex-col gap-4 sm:gap-5">
        <StudioHeader
          status={serverStatus}
          ramPercent={health?.ram_percent ?? 0}
          queue={queue}
        />

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, delay: 0.04, ease: 'easeOut' }}
          className="flex flex-col gap-1 pt-0.5 text-center"
        >
          <h1 className="text-balance text-2xl font-bold text-zinc-100 sm:text-3xl">
            Lossless Amazon Music.
          </h1>
          <p className="mx-auto max-w-md text-pretty text-xs text-zinc-400 sm:text-sm">
            Search any song, check real server qualities, and save cached tracks instantly.
          </p>
        </motion.div>

        <motion.main
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.26, delay: 0.07, ease: 'easeOut' }}
          className="studio-card flex flex-col gap-4 rounded-3xl p-4 sm:gap-5 sm:p-6"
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
            onEnter={handleEnter}
          />

          <SearchResults
            loading={searchLoading}
            loadingMore={loadingMore}
            searched={searchDone}
            hasMore={searchHasMore}
            results={searchResults}
            disabled={busy}
            onSelect={handleSelectSearchResult}
            onLoadMore={handleLoadMore}
          />

          <TrackPreview
            loading={previewLoading}
            track={track}
            qualityBadge={previewBadgeLabel}
            isCached={Boolean(activeFormatObj?.cached)}
          />

          <QualitySelect
            loading={formatsLoading}
            options={mergedFormats}
            selectedId={activeFormatObj?.id || selectedFormat}
            hasAtmos={hasAtmos}
            probed={formatsProbed}
            disabled={busy}
            onSelectFormat={(fmtId) => {
              if (busy) return;
              setSelectedFormat(fmtId);
              setError('');
              setFiles([]);
              setQualityLabel('');
              setProgressState({ visible: false, progress: 0, label: '', eta: '', done: false });
            }}
          />

          <AnimatePresence initial={false}>
            {activeFormatObj && !formatsLoading && (
              <motion.button
                key="confirm-download-btn"
                type="button"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0, transition: { duration: 0.18, ease: 'easeOut' } }}
                exit={{ opacity: 0, y: -4, transition: { duration: 0.12, ease: 'easeOut' } }}
                whileHover={busy ? undefined : { y: -1 }}
                whileTap={busy ? undefined : { scale: 0.985 }}
                disabled={busy}
                onClick={() => handleDownloadFormat(activeFormatObj.id)}
                className={
                  activeFormatObj.cached && !busy
                    ? 'inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-emerald-500 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-wait disabled:opacity-75'
                    : 'inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-zinc-100 text-sm font-semibold text-zinc-950 transition-colors hover:bg-white disabled:cursor-wait disabled:opacity-75'
                }
              >
                {busy ? (
                  <ActiveEqBars />
                ) : (
                  <Download className="size-4" aria-hidden="true" />
                )}
                <span>
                  {busy
                    ? 'Downloading...'
                    : activeFormatObj.cached
                      ? `Download ${activeFormatObj.title} (Instant)`
                      : `Download ${activeFormatObj.title}`}
                </span>
              </motion.button>
            )}
          </AnimatePresence>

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
            fallbackFormat={lastFormat}
          />

          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 border-t border-white/[0.06] pt-3 text-[11px] text-zinc-500">
            <span className="inline-flex items-center gap-1">
              <Sparkles className="size-3 text-sky-400" aria-hidden="true" />
              Real server formats
            </span>
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="size-3 text-sky-400" aria-hidden="true" />
              Clean filenames
            </span>
            {cloudEnabled && (
              <span className="inline-flex items-center gap-1">
                <Cloud className="size-3 text-sky-400" aria-hidden="true" />
                48h instant cache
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
