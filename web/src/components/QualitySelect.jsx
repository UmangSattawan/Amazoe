import { Check, Loader2, Sparkles, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '../lib/utils';

export function QualitySelect({
  loading,
  options,
  selectedId,
  hasAtmos,
  probed,
  disabled,
  onSelectFormat,
}) {
  const visible = loading || (options && options.length > 0);
  const cachedCount = options.filter((o) => o.cached && o.available !== false).length;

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
              <span>Select Quality</span>
            </span>
            <span className="text-[11px] text-zinc-500">
              {loading
                ? 'Checking available formats...'
                : cachedCount > 0
                  ? `${cachedCount} ready instantly`
                  : hasAtmos
                    ? 'Atmos available'
                    : probed
                      ? 'Verified server formats'
                      : 'Choose a quality'}
            </span>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 gap-2">
              {[0, 1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="flex min-h-[60px] items-center justify-between rounded-xl border border-white/[0.07] bg-[#181B23] px-3"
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
            <div
              className="grid grid-cols-2 gap-2"
              role="radiogroup"
              aria-label="Select audio quality"
            >
              {options.map((opt, idx) => {
                const isUnavailable = opt.available === false;
                const isSelected = !isUnavailable && selectedId === opt.id;
                const isCached = !isUnavailable && Boolean(opt.cached);

                return (
                  <motion.button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    aria-disabled={isUnavailable || disabled}
                    disabled={disabled || isUnavailable}
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: isUnavailable ? 0.65 : 1, y: 0 }}
                    transition={{
                      duration: 0.16,
                      delay: Math.min(idx, 4) * 0.03,
                      ease: 'easeOut',
                    }}
                    whileHover={disabled || isUnavailable ? undefined : { y: -1 }}
                    whileTap={disabled || isUnavailable ? undefined : { scale: 0.975 }}
                    onClick={() => {
                      if (!isUnavailable) onSelectFormat(opt.id);
                    }}
                    className={cn(
                      'relative flex min-h-[62px] flex-col items-start justify-center gap-1 overflow-hidden rounded-xl border p-2.5 text-left transition-colors duration-150 sm:p-3',
                      isUnavailable
                        ? 'cursor-not-allowed border-red-400/20 bg-red-500/[0.05]'
                        : isSelected && isCached
                          ? 'cursor-pointer border-emerald-400/70 bg-emerald-500/[0.14] ring-1 ring-emerald-400/30'
                          : isSelected
                            ? 'cursor-pointer border-sky-400/70 bg-[#182433] ring-1 ring-sky-400/25'
                            : isCached
                              ? 'cursor-pointer border-emerald-400/30 bg-emerald-500/[0.06] hover:border-emerald-400/55'
                              : opt.phone_locked
                                ? 'cursor-pointer border-amber-400/25 bg-[#1C1A16] hover:border-amber-400/50'
                                : 'cursor-pointer border-white/[0.08] bg-[#181B23] hover:border-white/20 hover:bg-[#1D212B]',
                      disabled && !isUnavailable && 'cursor-not-allowed opacity-55',
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-1.5">
                      <span
                        className={cn(
                          'truncate text-xs font-semibold',
                          isUnavailable
                            ? 'text-zinc-500 line-through'
                            : isSelected && isCached
                              ? 'text-emerald-200'
                              : isSelected
                                ? 'text-sky-200'
                                : isCached
                                  ? 'text-emerald-300'
                                  : 'text-zinc-100',
                        )}
                      >
                        {opt.title}
                      </span>

                      {isUnavailable ? (
                        <span
                          className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-red-500/20 text-red-400"
                          title="Not available for this track"
                        >
                          <X className="size-2.5" strokeWidth={3} aria-hidden="true" />
                        </span>
                      ) : isCached ? (
                        <span
                          className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-zinc-950"
                          title="Already cached (instant)"
                        >
                          <Check className="size-2.5" strokeWidth={3} aria-hidden="true" />
                        </span>
                      ) : isSelected ? (
                        <span className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-sky-500 text-zinc-950">
                          <Check className="size-2.5" strokeWidth={3} aria-hidden="true" />
                        </span>
                      ) : (
                        <span
                          className={cn(
                            'shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold',
                            opt.phone_locked
                              ? 'bg-amber-400/15 text-amber-300'
                              : 'bg-white/[0.07] text-zinc-400',
                          )}
                        >
                          {opt.tag}
                        </span>
                      )}
                    </div>

                    <p
                      className={cn(
                        'w-full truncate text-[10px] tabular-nums',
                        isUnavailable
                          ? 'font-medium text-red-400/90'
                          : isCached
                            ? 'text-emerald-300/85'
                            : opt.phone_locked
                              ? 'text-amber-300/80'
                              : isSelected
                                ? 'text-sky-300/85'
                                : 'text-zinc-400',
                      )}
                    >
                      {isUnavailable
                        ? 'Unavailable'
                        : isCached
                          ? 'Already cached · Instant'
                          : opt.detail}
                    </p>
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
