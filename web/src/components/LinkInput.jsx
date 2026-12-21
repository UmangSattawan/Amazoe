import { Link2, X } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '../lib/utils';

export function LinkInput({
  inputRef,
  value,
  disabled,
  hint,
  onChange,
  onPasteEvent,
  onPasteClick,
  onClear,
  onEnter,
}) {
  const hasValue = value.trim().length > 0;

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor="amazoe-url"
        className="pl-0.5 text-xs font-medium text-zinc-400"
      >
        Song or Album Link
      </label>

      <div className="relative flex items-center">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 flex text-zinc-500"
        >
          <Link2 className="size-4" />
        </span>

        <input
          ref={inputRef}
          id="amazoe-url"
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onPaste={onPasteEvent}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !disabled) {
              e.preventDefault();
              onEnter();
            }
          }}
          placeholder="Paste song or album link..."
          className={cn(
            'h-[50px] w-full rounded-xl border border-white/[0.08] bg-[#181C26] pr-[76px] pl-10 text-base text-zinc-100 placeholder:text-zinc-500 outline-none transition-colors duration-150',
            'focus:border-emerald-500/60 focus:bg-[#1C212D]',
            'disabled:cursor-not-allowed disabled:opacity-60',
          )}
        />

        {hasValue ? (
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            disabled={disabled}
            onClick={onClear}
            aria-label="Clear link"
            className="absolute right-2 inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-zinc-300 transition-colors hover:bg-white/[0.1] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="size-4" />
          </motion.button>
        ) : (
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            disabled={disabled}
            onClick={onPasteClick}
            className="absolute right-2 inline-flex h-9 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] px-3 text-xs font-medium text-zinc-100 transition-colors hover:bg-white/[0.12] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Paste
          </motion.button>
        )}
      </div>

      {hint && (
        <p
          className={cn(
            'pl-0.5 text-xs text-pretty',
            hint.warn ? 'text-amber-400' : 'text-zinc-400',
          )}
        >
          {hint.text}
        </p>
      )}
    </div>
  );
}
