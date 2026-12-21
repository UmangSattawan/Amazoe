import { useState } from 'react';
import { Check, Cloud, Copy, Download, HardDrive, Info, Music2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

function CopyLinkButton({ url }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.94 }}
      onClick={handleCopy}
      aria-label={copied ? 'Link copied' : 'Copy download link'}
      title={copied ? 'Copied!' : 'Copy direct link'}
      className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-400/10 text-emerald-300 transition-colors hover:bg-emerald-400/20"
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
    </motion.button>
  );
}

export function ReadyFiles({ files, qualityLabel, fallbackFormat }) {
  return (
    <AnimatePresence initial={false}>
      {files.length > 0 && (
        <motion.div
          key="ready-files"
          initial={{ opacity: 0, y: 8, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.22, ease: 'easeOut' } }}
          exit={{ opacity: 0, y: -4, scale: 0.985, transition: { duration: 0.14, ease: 'easeOut' } }}
          className="flex flex-col gap-2.5"
        >
          {files.map((file, idx) => {
            const isCloud = file.storage === 'tmpfiles';
            const cleanName = file.name || 'Audio file';
            // Always pass page_url first so /api/save fetches a fresh signed token
            // with matching cookies and streams the real binary (never a 2KB HTML page).
            const saveTarget = file.page_url || file.direct_url;
            const linkHref = isCloud
              ? `/api/save?url=${encodeURIComponent(saveTarget)}&name=${encodeURIComponent(cleanName)}`
              : file.direct_url;
            const copyUrl = file.page_url || file.full_url || file.direct_url;
            const displayQuality =
              file.quality_label || qualityLabel || String(fallbackFormat || '').toUpperCase();
            const expireMin = file.expires_in_sec
              ? Math.max(1, Math.round(file.expires_in_sec / 60))
              : isCloud
                ? 60
                : 10;

            return (
              <motion.div
                key={`${file.direct_url}-${idx}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, delay: Math.min(idx, 4) * 0.03, ease: 'easeOut' }}
                className="flex flex-col gap-2"
              >
                <div className="flex flex-col gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.08] p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="grid size-10 shrink-0 place-items-center rounded-xl border border-emerald-500/25 bg-emerald-500/15 text-emerald-300">
                      <Music2 className="size-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p
                        className="break-words text-sm font-semibold leading-snug text-zinc-100 sm:truncate"
                        title={cleanName}
                      >
                        {cleanName}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                        <span className="font-semibold text-emerald-300">
                          {displayQuality}
                        </span>
                        <span className="text-zinc-500">&middot;</span>
                        <span className="text-zinc-300">{file.size_mb} MB</span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#12141A] px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                          {isCloud ? (
                            <Cloud className="size-2.5 text-sky-400" aria-hidden="true" />
                          ) : (
                            <HardDrive className="size-2.5 text-zinc-400" aria-hidden="true" />
                          )}
                          <span>
                            {isCloud ? `tmpfiles · ${expireMin}m` : `Server · ${expireMin}m`}
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-end gap-2">
                    <CopyLinkButton url={copyUrl} />
                    <motion.a
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.96 }}
                      href={linkHref}
                      download={cleanName}
                      className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 sm:flex-none"
                    >
                      <Download className="size-3.5" aria-hidden="true" />
                      <span>Save</span>
                    </motion.a>
                  </div>
                </div>

                {file.quality_mismatch && file.quality_note && (
                  <motion.div
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                    role="status"
                    className="flex items-start gap-2 rounded-xl border border-amber-400/25 bg-amber-400/[0.08] px-3 py-2.5 text-xs leading-relaxed text-amber-200"
                  >
                    <Info className="mt-0.5 size-3.5 shrink-0 text-amber-400" aria-hidden="true" />
                    <span className="text-pretty">{file.quality_note}</span>
                  </motion.div>
                )}
              </motion.div>
            );
          })}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
