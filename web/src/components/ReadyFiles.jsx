import { useState } from 'react';
import { Check, Cloud, Copy, Download, HardDrive } from 'lucide-react';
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
      whileTap={{ scale: 0.96 }}
      onClick={handleCopy}
      aria-label={copied ? 'Link copied' : 'Copy download link'}
      title={copied ? 'Copied!' : 'Copy direct link'}
      className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-300 transition-colors hover:bg-emerald-500/20"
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
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.18, ease: 'easeOut' } }}
          exit={{ opacity: 0, y: -2, transition: { duration: 0.12, ease: 'easeOut' } }}
          className="flex flex-col gap-2.5"
        >
          {files.map((file, idx) => {
            const isCloud = file.storage === 'tmpfiles';
            const linkHref = file.direct_url;
            const copyUrl = file.full_url || file.direct_url;
            const expireMin = file.expires_in_sec
              ? Math.max(1, Math.round(file.expires_in_sec / 60))
              : isCloud
                ? 60
                : 10;

            return (
              <div
                key={`${file.direct_url}-${idx}`}
                className="flex flex-col gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.08] p-3.5"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate text-sm font-semibold text-zinc-100"
                      title={file.name || 'Audio file'}
                    >
                      {file.name || 'Audio file'}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                      <span className="font-medium text-emerald-300/95">
                        {qualityLabel || String(fallbackFormat || '').toUpperCase()}
                      </span>
                      <span className="text-zinc-500">&middot;</span>
                      <span className="text-emerald-200/80">{file.size_mb} MB</span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                        {isCloud ? (
                          <Cloud className="size-2.5" aria-hidden="true" />
                        ) : (
                          <HardDrive className="size-2.5" aria-hidden="true" />
                        )}
                        <span>
                          {isCloud ? `tmpfiles · ${expireMin}m` : `Direct · ${expireMin}m`}
                        </span>
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <CopyLinkButton url={copyUrl} />
                    <motion.a
                      whileTap={{ scale: 0.96 }}
                      href={linkHref}
                      download={file.name || ''}
                      target={isCloud ? '_blank' : undefined}
                      rel={isCloud ? 'noopener noreferrer' : undefined}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
                    >
                      <Download className="size-3.5" aria-hidden="true" />
                      <span>Save</span>
                    </motion.a>
                  </div>
                </div>
              </div>
            );
          })}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
