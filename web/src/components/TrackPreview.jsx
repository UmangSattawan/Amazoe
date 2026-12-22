import { useEffect, useState } from 'react';
import { Check, Disc3 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { cn, isValidHttpUrl } from '../lib/utils';

export function TrackPreview({ loading, track, qualityBadge, isCached }) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [track?.artwork_url]);

  const showArt = track && isValidHttpUrl(track.artwork_url) && !imgFailed;
  const visible = loading || Boolean(track);
  const badgeText = qualityBadge || track?.platform || 'Amazon Music';

  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.div
          key="track-preview"
          initial={{ opacity: 0, y: 8, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.2, ease: 'easeOut' } }}
          exit={{ opacity: 0, y: -4, scale: 0.985, transition: { duration: 0.14, ease: 'easeOut' } }}
          className="flex items-center gap-3.5 rounded-2xl border border-white/[0.08] bg-[#181B23] p-3 sm:gap-4 sm:p-3.5"
        >
          {loading ? (
            <>
              <div className="size-[76px] shrink-0 animate-pulse rounded-xl bg-white/[0.07] sm:size-20" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="h-3.5 w-28 animate-pulse rounded bg-white/[0.07]" />
                <div className="h-4 w-3/4 animate-pulse rounded bg-white/[0.07]" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-white/[0.07]" />
              </div>
            </>
          ) : (
            <>
              <motion.div
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                className="grid size-[76px] shrink-0 place-items-center overflow-hidden rounded-xl border border-white/[0.08] bg-[#0F1116] text-zinc-500 sm:size-20"
              >
                {showArt ? (
                  <img
                    src={track.artwork_url}
                    alt={`${track.title || 'Track'} artwork`}
                    className="size-full object-cover"
                    onError={() => setImgFailed(true)}
                  />
                ) : (
                  <Disc3 className="size-7 text-zinc-600" aria-hidden="true" />
                )}
              </motion.div>

              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={cn(
                      'inline-flex w-fit items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold tabular-nums',
                      isCached
                        ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
                        : 'border-sky-400/25 bg-sky-400/10 text-sky-300',
                    )}
                  >
                    {badgeText}
                  </span>
                  {isCached && (
                    <span className="inline-flex items-center gap-0.5 rounded-md border border-emerald-400/25 bg-emerald-400/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                      <Check className="size-2.5" strokeWidth={3} aria-hidden="true" />
                      Instant
                    </span>
                  )}
                </div>

                <p className="line-clamp-2 text-[15px] font-semibold leading-snug text-zinc-100">
                  {track.title || 'Ready to download'}
                </p>
                <p className="truncate text-xs text-zinc-400">
                  {track.artist || 'Amazon Music'}
                </p>
              </div>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
