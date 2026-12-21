import { Download } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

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
          {files.map((file, idx) => (
            <div
              key={`${file.direct_url}-${idx}`}
              className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3"
            >
              <div className="min-w-0 flex-1">
                <p
                  className="truncate text-sm font-semibold text-zinc-100"
                  title={file.name || 'Audio file'}
                >
                  {file.name || 'Audio file'}
                </p>
                <p className="mt-0.5 truncate text-xs text-emerald-300/90 tabular-nums">
                  {qualityLabel || String(fallbackFormat || '').toUpperCase()} &middot; {file.size_mb} MB
                </p>
              </div>

              <motion.a
                whileTap={{ scale: 0.96 }}
                href={file.direct_url}
                download={file.name || ''}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
              >
                <Download className="size-3.5" aria-hidden="true" />
                <span>Save</span>
              </motion.a>
            </div>
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
