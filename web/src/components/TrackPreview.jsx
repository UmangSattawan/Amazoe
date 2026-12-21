import { useEffect, useState } from 'react';
import { Music2 } from 'lucide-react';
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
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.18, ease: 'easeOut' } }}
          exit={{ opacity: 0, y: -2, transition: { duration: 0.12, ease: 'easeOut' } }}
          className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-[#181C26] p-3"
        >
          {loading ? (
            <>
              <div className="size-14 shrink-0 animate-pulse rounded-lg bg-white/[0.07]" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="h-2.5 w-20 animate-pulse rounded bg-white/[0.07]" />
                <div className="h-3.5 w-3/4 animate-pulse rounded bg-white/[0.07]" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-white/[0.07]" />
              </div>
            </>
          ) : (
            <>
              <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/[0.06] bg-[#0F1219] text-zinc-500">
                {showArt ? (
                  <img
                    src={track.artwork_url}
                    alt={`${track.title || 'Track'} cover artwork`}
                    className="size-full object-cover"
                    onError={() => setImgFailed(true)}
                  />
                ) : (
                  <Music2 className="size-5" aria-hidden="true" />
                )}
              </div>

              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[11px] font-semibold text-emerald-400">
                  {track.platform || 'Track'}
                </span>
                <p className="truncate text-sm font-semibold text-zinc-100">
                  {track.title || 'Ready to download'}
                </p>
                <p className="truncate text-xs text-zinc-400">
                  {track.artist || 'Tap Download Song below'}
                </p>
              </div>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
