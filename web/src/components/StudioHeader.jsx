import { cn } from '../lib/utils';

export function StudioHeader({ status, ramPercent }) {
  const isOffline = status === 'offline';
  const isHeavy = !isOffline && ramPercent >= 88;
  const isBusy = !isOffline && !isHeavy && ramPercent >= 70;

  const dotClass = isOffline || isHeavy
    ? 'bg-red-400'
    : isBusy
      ? 'bg-amber-400'
      : 'bg-emerald-500';

  const label = isOffline
    ? 'Offline'
    : isHeavy
      ? 'Heavy load'
      : isBusy
        ? 'Busy'
        : 'Online';

  return (
    <header className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <div className="size-10 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#0B0D12]">
          <img
            src="/amazoe-logo.jpg"
            alt="Amazoe logo"
            className="size-full object-cover"
          />
        </div>
        <div className="min-w-0">
          <h1 className="text-balance text-[1.0625rem] font-semibold leading-tight text-zinc-100">
            Amazoe
          </h1>
          <p className="truncate text-xs text-zinc-500">
            Hi-Res Lossless Studio
          </p>
        </div>
      </div>

      <div
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#181C26] px-2.5 py-1 text-xs font-medium text-zinc-300"
        title="Server status"
        aria-live="polite"
      >
        <span className={cn('size-1.5 rounded-full transition-colors duration-200', dotClass)} />
        <span>{label}</span>
      </div>
    </header>
  );
}
