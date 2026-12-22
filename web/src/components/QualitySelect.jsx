import { Check, Download, Loader2, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '../lib/utils';

export function QualitySelect({
  loading,
  options,
  selectedId,
  hasAtmos,
  probed,
  disabled,
  onDownloadFormat,
}) {
  const visible = loading || (options && options.length > 0);
  const cachedCount = options.filter((o) => o.cached).length;

  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.div
          key="formats-picker"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: 'easeOut' } }}
          exit={{ opacity: 0, y: -4, transition: { duration: 0.12, ease: 'easeOut' } }}
          className="flex flex-col gap-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
              <Sparkles className="size-3.5 text-sky-400" aria-hidden="true" />
              <span>Available Qualities</span>
            </span>
            <span className="text-[11px] text-zinc-500">
              {loading
                ? 'Checking Amazon server...'
                : cachedCount > 0
                  ? `${cachedCount} ready instantly · Tap to save`
                  : hasAtmos
                    ? 'Tap to download · Atmos available'
                    : probed
                      ? 'Exact server formats · Tap to download'
                      : 'Tap any format to download'}
            </span>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 gap-2">
              {[0, 1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="flex min-h-[58px] items-center justify-between rounded-xl border border-white/[0.07] bg-[#181B23] px-3"
                >
                  <div className="flex flex-col gap-1.5">
                    <div className="h-3 w-20 animate-pulse rounded bg-white/[0.08]" />
                    <div className="h-2.5 w-24 animate-pulse rounded bg-white/[0.06]" />
                  </div>
                  <Loader2 className="size-3.5 animate-spin text-zinc-600" aria-hidden="true" />
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {options.map((opt, idx) => {
                const isSelected = selectedId === opt.id;
                const isCached = Boolean(opt.cached);

                return (
                  <motion.button
                    key={opt.id}
                    type="button"
                    disabled={disabled}
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.16,
                      delay: Math.min(idx, 4) * 0.03,
                      ease: 'easeOut',
                    }}
                    whileHover={disabled ? undefined : { y: -1 }}
                    whileTap={disabled ? undefined : { scale: 0.975 }}
                    onClick={() => onDownloadFormat(opt.id)}
                    className={cn(
                      'group flex min-h-[60px] cursor-pointer items-center justify-between gap-2 rounded-xl border p-2.5 text-left transition-colors duration-150 sm:p-3',
                      isCached
                        ? 'border-emerald-400/35 bg-emerald-500/[0.08] hover:border-emerald-400/60 hover:bg-emerald-500/[0.13]'
                        : opt.phone_locked
                          ? 'border-amber-400/25 bg-[#1C1A16] hover:border-amber-400/50 hover:bg-[#23201A]'
                          : isSelected
                            ? 'border-sky-400/50 bg-[#172230] hover:border-sky-400/70'
                            : 'border-white/[0.08] bg-[#181B23] hover:border-sky-400/45 hover:bg-[#16202C]',
                      'disabled:cursor-not-allowed disabled:opacity-55',
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={cn(
                            'truncate text-xs font-semibold',
                            isCached
                              ? 'text-emerald-200'
                              : isSelected
                                ? 'text-sky-200'
                                : 'text-zinc-100 group-hover:text-sky-200',
                          )}
                        >
                          {opt.title}
                        </span>
                        <span
                          className={cn(
                            'shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold',
                            isCached
                              ? 'bg-emerald-400/20 text-emerald-300'
                              : opt.phone_locked
                                ? 'bg-amber-400/15 text-amber-300'
                                : opt.id === 'lossless-16'
                                  ? 'bg-sky-400/15 text-sky-300'
                                  : 'bg-white/[0.08] text-zinc-300',
                          )}
                        >
                          {isCached ? 'Ready' : opt.tag}
                        </span>
                      </div>
                      <p
                        className={cn(
                          'mt-0.5 truncate text-[10px] tabular-nums',
                          isCached
                            ? 'text-emerald-300/80'
                            : opt.phone_locked
                              ? 'text-amber-300/80'
                              : 'text-zinc-400',
                        )}
                      >
                        {isCached ? 'Already cached · Instant' : opt.detail}
                      </p>
                    </div>

                    <span
                      className={cn(
                        'inline-flex size-7 shrink-0 items-center justify-center rounded-lg transition-colors',
                        isCached
                          ? 'bg-emerald-500 text-zinc-950'
                          : opt.phone_locked
                            ? 'bg-amber-400/15 text-amber-300 group-hover:bg-amber-400 group-hover:text-zinc-950'
                            : 'bg-sky-500/15 text-sky-300 group-hover:bg-sky-500 group-hover:text-zinc-950',
                      )}
                      aria-label={isCached ? 'Instant cached download' : 'Download format'}
                    >
                      {isCached ? (
                        <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
                      ) : (
                        <Download className="size-3.5" aria-hidden="true" />
                      )}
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
