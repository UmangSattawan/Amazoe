import { AudioLines, ChevronDown } from 'lucide-react';
import { cn } from '../lib/utils';

export function QualitySelect({ options, value, disabled, onChange }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor="amazoe-format"
        className="pl-0.5 text-xs font-medium text-zinc-400"
      >
        Audio Quality
      </label>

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
            'h-[48px] w-full cursor-pointer appearance-none rounded-xl border border-white/[0.08] bg-[#181C26] pr-10 pl-10 text-sm font-medium text-zinc-100 outline-none transition-colors duration-150',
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
