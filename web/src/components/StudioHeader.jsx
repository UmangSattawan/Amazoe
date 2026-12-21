import { Users } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '../lib/utils';

export function StudioHeader({ status, ramPercent, queue }) {
  const isOffline = status === 'offline';
  const isHeavy = !isOffline && ramPercent >= 88;
  const isBusy = !isOffline && !isHeavy && (ramPercent >= 70 || (queue?.total ?? 0) > 0);

  const activeCount = queue?.active ?? 0;
  const queuedCount = queue?.queued ?? 0;
  const totalUsers = queue?.total ?? 0;

  const dotClass = isOffline || isHeavy
    ? 'bg-red-400'
    : isBusy
      ? 'bg-amber-400'
      : 'bg-emerald-400';

  const label = isOffline
    ? 'Offline'
    : isHeavy
      ? 'Heavy load'
      : totalUsers > 0
        ? 'Busy'
        : isBusy
          ? 'Busy'
          : 'Ready';

  const queueLabel =
    queuedCount > 0
      ? `${activeCount} active · ${queuedCount} queued`
      : `${totalUsers} downloading`;

  return (
    <motion.header
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      className="flex w-full items-center justify-between gap-3"
    >
      <div className="flex min-w-0 items-center gap-3">
        <motion.div
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.96 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="size-10 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#090A0D]"
        >
          <img
            src="/amazoe-logo.jpg"
            alt="Amazoe logo"
            className="size-full object-cover"
          />
        </motion.div>
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-base font-bold text-zinc-100">Amazoe</span>
          <span className="hidden rounded-full border border-sky-400/25 bg-sky-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300 sm:inline-flex">
            Amazon Music
          </span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <AnimatePresence initial={false}>
          {!isOffline && totalUsers > 0 && (
            <motion.div
              key="queue-pill"
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1, transition: { duration: 0.18, ease: 'easeOut' } }}
              exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.12, ease: 'easeOut' } }}
              className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/25 bg-sky-400/10 px-2.5 py-1 text-[11px] font-semibold text-sky-300 tabular-nums"
              title="Active downloads on server"
              aria-live="polite"
            >
              <Users className="size-3 shrink-0" aria-hidden="true" />
              <span>{queueLabel}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <div
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#12141A] px-3 py-1 text-xs font-medium text-zinc-300"
          aria-live="polite"
        >
          <span className={cn('size-1.5 rounded-full transition-colors duration-200', dotClass)} />
          <span>{label}</span>
        </div>
      </div>
    </motion.header>
  );
}
