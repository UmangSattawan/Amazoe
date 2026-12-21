import { AnimatePresence, motion } from 'motion/react';
import { cn } from '../lib/utils';

export function ProgressPanel({ visible, progress, label, eta, done }) {
  const pct = Math.max(0, Math.min(100, Math.round(progress || 0)));

  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.div
          key="progress-panel"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.18, ease: 'easeOut' } }}
          exit={{ opacity: 0, y: -2, transition: { duration: 0.12, ease: 'easeOut' } }}
          className="flex flex-col gap-2.5 rounded-xl border border-white/[0.08] bg-[#181C26] p-3.5"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate font-medium text-zinc-200">
              {label || 'Working...'}
            </span>
            <div className="flex shrink-0 items-center gap-2 tabular-nums">
              {eta && eta !== '--' && !done && (
                <span className="text-zinc-500">{eta} left</span>
              )}
              <span className={cn('font-semibold', done ? 'text-emerald-400' : 'text-zinc-100')}>
                {pct}%
              </span>
            </div>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
            <motion.div
              className={cn(
                'h-full origin-left rounded-full transition-colors duration-200',
                done ? 'bg-emerald-500' : 'bg-zinc-100',
              )}
              initial={false}
              animate={{ scaleX: pct / 100 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
