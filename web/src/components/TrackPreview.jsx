import { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { isValidHttpUrl } from '../lib/utils';

export function TrackPreview({ loading, track }) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [track?.artwork_url]);

  const showArt = track && isValidHttpUrl(track.artwork_url) && !imgFailed;
  const visible = loading || Boolean(track);

  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.div
          key="track-preview"
          initial={{ opacity: 0, y: 8, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.22, ease: 'easeOut' } }}
          exit={{ opacity: 0, y: -4, scale: 0.985, transition: { duration: 0.14, ease: 'easeOut' } }}
          className="flex items-center gap-4 rounded-2xl border border-white/[0.08] bg-[#181B23] p-3"
        >
          {loading ? (
            <>
              <div className="size-20 shrink-0 animate-pulse rounded-xl bg-white/[0.07]" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="h-3 w-24 animate-pulse rounded bg-white/[0.07]" />
                <div className="h-4 w-3/4 animate-pulse rounded bg-white/[0.07]" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-white/[0.07]" />
              </div>
            </>
          ) : (
            <>
              <motion.div
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-white/[0.08] bg-[#0F1116] text-zinc-500"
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
                <span className="inline-flex w-fit items-center rounded-md border border-sky-400/25 bg-sky-400/10 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                  {track.platform || 'Amazon Music'}
                </span>
                <p className="truncate text-[15px] font-semibold leading-snug text-zinc-100">
                  {track.title || 'Ready to download'}
                </p>
                <p className="truncate text-xs text-zinc-400">
                  {track.artist || 'Amazon Music Track'}
                </p>
              </div>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
