import { Check } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '../lib/utils';

export function QualitySelect({ options, value, disabled, onChange }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-zinc-300">
          Output Quality
        </span>
        <span className="text-[11px] text-zinc-500">
          Auto-fallback enabled
        </span>
      </div>

      <div
        className="grid grid-cols-2 gap-2 sm:grid-cols-3"
        role="radiogroup"
        aria-label="Audio output quality"
      >
        {options.map((opt, idx) => {
          const active = value === opt.id;
          return (
            <motion.button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.18,
                delay: Math.min(idx, 4) * 0.03,
                ease: 'easeOut',
              }}
              whileHover={disabled ? undefined : { y: -1 }}
              whileTap={disabled ? undefined : { scale: 0.975 }}
              disabled={disabled}
              onClick={() => onChange(opt.id)}
              className={cn(
                'relative flex cursor-pointer flex-col items-start gap-0.5 overflow-hidden rounded-xl border p-2.5 text-left transition-colors duration-150',
                active
                  ? 'border-sky-400/50 bg-[#182230]'
                  : 'border-white/[0.07] bg-[#181B23] hover:border-white/[0.15] hover:bg-[#1D212B]',
                'disabled:cursor-not-allowed disabled:opacity-55',
              )}
            >
              {active && (
                <motion.span
                  layoutId="quality-active-highlight"
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-xl bg-sky-400/[0.08]"
                />
              )}

              <div className="relative flex w-full items-center justify-between gap-1">
                <span
                  className={cn(
                    'truncate text-xs font-semibold',
                    active ? 'text-sky-200' : 'text-zinc-100',
                  )}
                >
                  {opt.title}
                </span>
                {active ? (
                  <motion.span
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.15, ease: 'easeOut' }}
                    className="grid size-4 shrink-0 place-items-center rounded-full bg-sky-500 text-zinc-950"
                  >
                    <Check className="size-2.5" strokeWidth={3} aria-hidden="true" />
                  </motion.span>
                ) : (
                  <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[9px] font-semibold text-zinc-400">
                    {opt.tag}
                  </span>
                )}
              </div>

              <span
                className={cn(
                  'relative truncate text-[11px]',
                  active ? 'text-sky-300/80' : 'text-zinc-500',
                )}
              >
                {opt.desc}
              </span>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}
