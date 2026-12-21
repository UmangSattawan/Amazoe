import { AudioLines, ChevronDown } from 'lucide-react';
import { motion } from 'motion/react';
import { cn, QUICK_QUALITY_IDS } from '../lib/utils';

export function QualitySelect({ options, value, disabled, onChange }) {
  const quickOptions = options.filter((opt) => QUICK_QUALITY_IDS.includes(opt.id));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between pl-0.5">
        <label
          htmlFor="amazoe-format"
          className="text-xs font-medium text-zinc-400"
        >
          Audio Quality
        </label>
        <span className="text-[11px] text-zinc-500">
          Lossless default
        </span>
      </div>

      <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Quick audio quality presets">
        {quickOptions.map((opt) => {
          const active = value === opt.id;
          return (
            <motion.button
              key={opt.id}
              type="button"
              whileTap={disabled ? undefined : { scale: 0.97 }}
              disabled={disabled}
              onClick={() => onChange(opt.id)}
              className={cn(
                'h-8 cursor-pointer rounded-lg border px-1.5 text-[11px] font-medium transition-colors duration-150',
                active
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-white/[0.07] bg-[#181C26] text-zinc-400 hover:border-white/[0.14] hover:text-zinc-200',
                'disabled:cursor-not-allowed disabled:opacity-55',
              )}
            >
              {opt.short}
            </motion.button>
          );
        })}
      </div>

      <div className="relative flex items-center">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 flex text-zinc-500"
        >
          <AudioLines className="size-4" />
        </span>

        <select
          id="amazoe-format"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className={cn(
            'h-[46px] w-full cursor-pointer appearance-none rounded-xl border border-white/[0.08] bg-[#181C26] pr-10 pl-10 text-sm font-medium text-zinc-100 outline-none transition-colors duration-150',
            'focus:border-emerald-500/60 focus:bg-[#1C212D]',
            'disabled:cursor-not-allowed disabled:opacity-60',
          )}
        >
          {options.map((opt) => (
            <option key={opt.id} value={opt.id} className="bg-[#13161E] text-zinc-100">
              {opt.label}
            </option>
          ))}
        </select>

        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-3.5 flex text-zinc-500"
        >
          <ChevronDown className="size-4" />
        </span>
      </div>
    </div>
  );
}
