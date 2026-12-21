import { ClipboardPaste, Link2, Search, X } from 'lucide-react';
import { motion } from 'motion/react';
import { cn, isAmazonMusicUrl } from '../lib/utils';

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
  const isUrl = isAmazonMusicUrl(value);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <label
          htmlFor="amazoe-url"
          className="text-xs font-semibold text-zinc-300"
        >
          Search Song or Paste Link
        </label>
        <span className="text-[11px] text-zinc-500">
          {isUrl ? 'Amazon link detected' : 'Direct tap-to-download'}
        </span>
      </div>

      <div className="relative flex items-center">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 flex text-zinc-500"
        >
          {isUrl ? <Link2 className="size-4 text-sky-400" /> : <Search className="size-4" />}
        </span>

        <input
          ref={inputRef}
          id="amazoe-url"
          type="text"
          inputMode="search"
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
          placeholder="Search song name or paste Amazon link..."
          className={cn(
            'h-13 w-full rounded-2xl border border-white/[0.08] bg-[#181B23] pr-24 pl-10 text-base text-zinc-100 placeholder:text-zinc-500 outline-none transition-colors duration-150',
            'focus:border-sky-400/60 focus:bg-[#1B1F29]',
            'disabled:cursor-not-allowed disabled:opacity-60',
          )}
        />

        {hasValue ? (
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            disabled={disabled}
            onClick={onClear}
            aria-label="Clear search"
            className="absolute right-2 inline-flex size-9 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-[#222631] text-zinc-300 transition-colors hover:bg-[#2A2F3D] hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="size-4" />
          </motion.button>
        ) : (
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            disabled={disabled}
            onClick={onPasteClick}
            className="absolute right-2 inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#222631] px-3 text-xs font-semibold text-zinc-100 transition-colors hover:bg-[#2A2F3D] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ClipboardPaste className="size-3.5 text-zinc-400" aria-hidden="true" />
            <span>Paste</span>
          </motion.button>
        )}
      </div>

      {hint && (
        <motion.p
          initial={{ opacity: 0, y: -2 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.14, ease: 'easeOut' }}
          className={cn(
            'pl-0.5 text-xs text-pretty',
            hint.warn ? 'font-medium text-amber-400' : 'text-zinc-400',
          )}
        >
          {hint.text}
        </motion.p>
      )}
    </div>
  );
}
