import { Download, Loader2, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '../lib/utils';

export function QualitySelect({
  loading,
  options,
  hasAtmos,
  probed,
  disabled,
  onDownloadFormat,
}) {
  const visible = loading || (options && options.length > 0);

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
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
              <Sparkles className="size-3.5 text-sky-400" aria-hidden="true" />
              <span>Available Qualities</span>
            </span>
            <span className="text-[11px] text-zinc-500">
              {loading
                ? 'Checking Amazon server...'
                : hasAtmos
                  ? 'Tap to download · Atmos track'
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
                  className="flex h-[58px] items-center justify-between rounded-xl border border-white/[0.07] bg-[#181B23] px-3"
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
              {options.map((opt, idx) => (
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
                    'group flex cursor-pointer items-center justify-between gap-2 rounded-xl border p-3 text-left transition-colors duration-150',
                    opt.phone_locked
                      ? 'border-amber-400/25 bg-[#1C1A16] hover:border-amber-400/50 hover:bg-[#23201A]'
                      : 'border-white/[0.08] bg-[#181B23] hover:border-sky-400/50 hover:bg-[#16202C]',
                    'disabled:cursor-not-allowed disabled:opacity-55',
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-zinc-100 group-hover:text-sky-200">
                        {opt.title}
                      </span>
                      <span
                        className={cn(
                          'shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold',
                          opt.phone_locked
                            ? 'bg-amber-400/15 text-amber-300'
                            : opt.id === 'lossless-16'
                              ? 'bg-emerald-400/15 text-emerald-300'
                              : 'bg-sky-400/15 text-sky-300',
                        )}
                      >
                        {opt.tag}
                      </span>
                    </div>
                    <p
                      className={cn(
                        'mt-0.5 truncate text-[10px]',
                        opt.phone_locked ? 'text-amber-300/80' : 'text-zinc-400',
                      )}
                    >
                      {opt.detail}
                    </p>
                  </div>

                  <span
                    className={cn(
                      'inline-flex size-7 shrink-0 items-center justify-center rounded-lg transition-colors',
                      opt.phone_locked
                        ? 'bg-amber-400/15 text-amber-300 group-hover:bg-amber-400 group-hover:text-zinc-950'
                        : 'bg-sky-500/15 text-sky-300 group-hover:bg-sky-500 group-hover:text-zinc-950',
                    )}
                  >
                    <Download className="size-3.5" aria-hidden="true" />
                  </span>
                </motion.button>
              ))}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
