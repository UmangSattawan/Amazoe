import { Disc3, Download, Loader2, SearchX } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { isValidHttpUrl } from '../lib/utils';

export function SearchResults({ loading, searched, results, disabled, onSelect }) {
  const showEmpty = !loading && searched && results.length === 0;
  const visible = loading || results.length > 0 || showEmpty;

  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.div
          key="search-results"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: 'easeOut' } }}
          exit={{ opacity: 0, y: -4, transition: { duration: 0.12, ease: 'easeOut' } }}
          className="flex flex-col gap-2 rounded-2xl border border-white/[0.08] bg-[#181B23] p-2.5"
        >
          {loading ? (
            <div className="flex flex-col gap-2 p-1">
              <div className="flex items-center gap-2 px-1 pb-0.5 text-[11px] font-medium text-sky-300">
                <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                <span>Searching Amazon Music...</span>
              </div>
              {[0, 1, 2].map((n) => (
                <div key={n} className="flex items-center gap-3 rounded-xl bg-white/[0.03] p-2">
                  <div className="size-11 shrink-0 animate-pulse rounded-lg bg-white/[0.07]" />
                  <div className="flex flex-1 flex-col gap-1.5">
                    <div className="h-3 w-2/3 animate-pulse rounded bg-white/[0.07]" />
                    <div className="h-2.5 w-1/3 animate-pulse rounded bg-white/[0.07]" />
                  </div>
                </div>
              ))}
            </div>
          ) : showEmpty ? (
            <div className="flex flex-col items-center gap-1.5 py-5 text-center">
              <SearchX className="size-5 text-zinc-500" aria-hidden="true" />
              <p className="text-xs font-medium text-zinc-300">No Amazon Music matches found</p>
              <p className="text-[11px] text-zinc-500">
                Try another song name or paste a music.amazon.* link directly.
              </p>
            </div>
          ) : (
            <div className="flex max-h-72 flex-col gap-1.5 overflow-y-auto pr-0.5">
              <p className="px-1.5 pt-0.5 text-[10px] font-semibold text-zinc-500">
                Tap any song to download immediately
              </p>
              {results.map((item, idx) => {
                const showArt = isValidHttpUrl(item.artwork_url);
                return (
                  <motion.button
                    key={item.asin || item.url}
                    type="button"
                    disabled={disabled}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.16,
                      delay: Math.min(idx, 5) * 0.025,
                      ease: 'easeOut',
                    }}
                    whileTap={disabled ? undefined : { scale: 0.985 }}
                    onClick={() => onSelect(item)}
                    className="group flex w-full cursor-pointer items-center gap-3 rounded-xl border border-transparent bg-[#12141A] p-2 text-left transition-colors hover:border-sky-400/35 hover:bg-[#17202C] disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <div className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/[0.08] bg-[#0B0D12] text-zinc-600">
                      {showArt ? (
                        <img
                          src={item.artwork_url}
                          alt=""
                          className="size-full object-cover"
                        />
                      ) : (
                        <Disc3 className="size-4" aria-hidden="true" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-zinc-100 group-hover:text-sky-200">
                        {item.title}
                      </p>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-400">
                        <span className="truncate">{item.artist}</span>
                        <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.2 text-[9px] font-semibold text-zinc-400">
                          {item.type}
                        </span>
                      </div>
                    </div>

                    <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-sky-500/15 text-sky-300 transition-colors group-hover:bg-sky-500 group-hover:text-zinc-950">
                      <Download className="size-3.5" aria-hidden="true" />
                    </span>
                  </motion.button>
                );
              })}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
