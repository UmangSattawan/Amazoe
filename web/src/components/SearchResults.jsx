import { Check, ChevronDown, Disc3, Download, Loader2, SearchX } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { isValidHttpUrl } from '../lib/utils';

export function SearchResults({
  loading,
  loadingMore,
  searched,
  hasMore,
  results,
  disabled,
  onSelect,
  onLoadMore,
}) {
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
              {[0, 1, 2, 3].map((n) => (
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
            <>
              <div className="flex items-center justify-between px-1.5 pt-0.5">
                <p className="text-[10px] font-semibold text-zinc-500">
                  {results.length} results &middot; Popular &amp; latest first
                </p>
                <p className="text-[10px] text-zinc-600">
                  Tap song to check formats
                </p>
              </div>

              <div className="flex max-h-[320px] flex-col gap-1.5 overflow-y-auto overscroll-contain pr-0.5 sm:max-h-[380px]">
                {results.map((item, idx) => {
                  const showArt = isValidHttpUrl(item.artwork_url);
                  const isCached = Boolean(item.has_cached);

                  return (
                    <motion.button
                      key={item.asin || item.url}
                      type="button"
                      disabled={disabled}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.14,
                        delay: Math.min(idx, 5) * 0.02,
                        ease: 'easeOut',
                      }}
                      whileTap={disabled ? undefined : { scale: 0.985 }}
                      onClick={() => onSelect(item)}
                      className="group flex w-full cursor-pointer items-center gap-3 rounded-xl border border-transparent bg-[#12141A] p-2 text-left transition-colors hover:border-sky-400/35 hover:bg-[#17202C] disabled:cursor-not-allowed disabled:opacity-55"
                    >
                      <div className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/[0.08] bg-[#0B0D12] text-zinc-600">
                        {showArt ? (
                          <img
                            src={item.artwork_url}
                            alt=""
                            loading="lazy"
                            className="size-full object-cover"
                          />
                        ) : (
                          <Disc3 className="size-4" aria-hidden="true" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-semibold text-zinc-100 group-hover:text-sky-200">
                          {item.title}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                          <span className="truncate">{item.artist}</span>
                          {item.year && (
                            <span className="shrink-0 text-[10px] text-zinc-500 tabular-nums">
                              {item.year}
                            </span>
                          )}
                          {isCached && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-400/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">
                              <Check className="size-2.5" strokeWidth={3} aria-hidden="true" />
                              Ready
                            </span>
                          )}
                          {!isCached && (
                            <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-[9px] font-semibold text-zinc-500">
                              {item.type}
                            </span>
                          )}
                        </div>
                      </div>

                      <span
                        className={
                          isCached
                            ? 'inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-300 transition-colors group-hover:bg-emerald-500 group-hover:text-zinc-950'
                            : 'inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-sky-500/15 text-sky-300 transition-colors group-hover:bg-sky-500 group-hover:text-zinc-950'
                        }
                      >
                        {isCached ? (
                          <Check className="size-3.5" strokeWidth={2.5} aria-hidden="true" />
                        ) : (
                          <Download className="size-3.5" aria-hidden="true" />
                        )}
                      </span>
                    </motion.button>
                  );
                })}
              </div>

              {hasMore && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.985 }}
                  disabled={loadingMore || disabled}
                  onClick={onLoadMore}
                  className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#12141A] text-xs font-semibold text-zinc-300 transition-colors hover:border-white/20 hover:text-zinc-100 disabled:cursor-wait disabled:opacity-60"
                >
                  {loadingMore ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin text-sky-400" aria-hidden="true" />
                      <span>Loading more...</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="size-3.5 text-zinc-400" aria-hidden="true" />
                      <span>Load more songs</span>
                    </>
                  )}
                </motion.button>
              )}
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
