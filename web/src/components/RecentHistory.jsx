import { useState } from 'react';
import { Check, Clock, Copy, Download, Music2, Trash2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { formatRemaining } from '../lib/history';
import { isValidHttpUrl } from '../lib/utils';

function MiniCopyButton({ url }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.92 }}
      onClick={handleCopy}
      aria-label={copied ? 'Link copied' : 'Copy link'}
      title={copied ? 'Copied!' : 'Copy direct link'}
      className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#222631] text-zinc-300 transition-colors hover:bg-[#2A2F3D] hover:text-zinc-100"
    >
      {copied ? (
        <Check className="size-3.5 text-emerald-400" />
      ) : (
        <Copy className="size-3.5" />
      )}
    </motion.button>
  );
}

export function RecentHistory({ items, onRemove, onClearAll }) {
  if (!items || items.length === 0) return null;

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay: 0.08, ease: 'easeOut' }}
      className="studio-card flex flex-col gap-3 rounded-2xl p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock className="size-3.5 text-sky-400" aria-hidden="true" />
          <h2 className="text-xs font-semibold text-zinc-200">
            Recent Downloads
          </h2>
          <span className="rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] text-zinc-400 tabular-nums">
            {items.length}
          </span>
        </div>

        <button
          type="button"
          onClick={onClearAll}
          className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-zinc-500 transition-colors hover:text-red-400"
        >
          <Trash2 className="size-3" aria-hidden="true" />
          <span>Clear</span>
        </button>
      </div>

      <div className="flex flex-col gap-2">
        <AnimatePresence initial={false}>
          {items.map((item) => {
            const file = item.files?.[0];
            if (!file) return null;
            const isCloud = file.storage === 'tmpfiles';
            const cleanName = file.name || item.title || 'Audio file';
            const saveTarget = file.page_url || file.direct_url;
            const saveHref = isCloud
              ? `/api/save?url=${encodeURIComponent(saveTarget)}&name=${encodeURIComponent(cleanName)}`
              : file.direct_url;
            const copyUrl = file.page_url || file.full_url || file.direct_url;
            const showArt = isValidHttpUrl(item.artwork_url);

            return (
              <motion.div
                key={item.key}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0, transition: { duration: 0.18, ease: 'easeOut' } }}
                exit={{ opacity: 0, y: -4, transition: { duration: 0.12, ease: 'easeOut' } }}
                className="flex flex-col gap-2.5 rounded-xl border border-white/[0.07] bg-[#181B23] p-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <div className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/[0.08] bg-[#0F1116] text-zinc-500">
                    {showArt ? (
                      <img
                        src={item.artwork_url}
                        alt=""
                        className="size-full object-cover"
                      />
                    ) : (
                      <Music2 className="size-4" aria-hidden="true" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate text-xs font-semibold text-zinc-100"
                      title={cleanName}
                    >
                      {cleanName}
                    </p>
                    <p className="mt-0.5 truncate text-[10px] text-zinc-400 tabular-nums">
                      <span className="text-sky-300">
                        {file.quality_label || item.quality_label || item.format}
                      </span>
                      {' · '}
                      {file.size_mb} MB
                      {' · '}
                      <span className="text-emerald-400/90">
                        {formatRemaining(item.expiresAt)}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center justify-end gap-1.5">
                  <MiniCopyButton url={copyUrl} />
                  <motion.a
                    whileTap={{ scale: 0.95 }}
                    href={saveHref}
                    download={cleanName}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-500/90 px-2.5 text-[11px] font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
                  >
                    <Download className="size-3" aria-hidden="true" />
                    <span>Save</span>
                  </motion.a>
                  <button
                    type="button"
                    onClick={() => onRemove(item.key)}
                    aria-label={`Remove ${cleanName} from recent downloads`}
                    className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-200"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      <p className="text-center text-[10px] text-zinc-600">
        Saved locally for up to 48 hours &middot; Expired tracks disappear automatically
      </p>
    </motion.section>
  );
}
