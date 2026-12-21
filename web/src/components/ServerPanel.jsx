import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { classifyLogLine, cn } from '../lib/utils';

export function ServerPanel({ health, logs, onExpand }) {
  const [open, setOpen] = useState(false);
  const logBoxRef = useRef(null);

  useEffect(() => {
    if (open && logBoxRef.current) {
      logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
    }
  }, [logs, open]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) onExpand?.();
  };

  const lines = logs ? logs.split('\n') : [];

  return (
    <section className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#13161E]/80">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center justify-between px-4 py-3 text-xs font-medium text-zinc-400 transition-colors hover:text-zinc-200"
      >
        <span>Server status &amp; logs</span>
        <ChevronDown
          className={cn(
            'size-4 transition-transform duration-150',
            open && 'rotate-180',
          )}
          aria-hidden="true"
        />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="server-body"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.16, ease: 'easeOut' } }}
            exit={{ opacity: 0, y: -4, transition: { duration: 0.12, ease: 'easeOut' } }}
            className="flex flex-col gap-2.5 px-3.5 pb-3.5"
          >
            <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#181C26] px-3 py-2 font-mono text-[11px] text-zinc-400 tabular-nums">
              <span>
                CPU {health ? `${health.cpu_percent}%` : '--%'}
              </span>
              <span>
                RAM{' '}
                {health
                  ? `${health.ram_used_mb}/${health.ram_total_mb} MB`
                  : '--/-- MB'}
              </span>
            </div>

            <div
              ref={logBoxRef}
              className="max-h-44 overflow-y-auto rounded-lg border border-white/[0.06] bg-[#0B0D12] p-3 font-mono text-[11px] leading-relaxed"
            >
              {lines.length > 0 ? (
                lines.map((line, i) => (
                  <span key={`${i}-${line.slice(0, 12)}`} className={cn('block break-words', classifyLogLine(line))}>
                    {line}
                  </span>
                ))
              ) : (
                <span className="text-zinc-600">No activity yet.</span>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
