import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Cpu,
  HardDrive,
  MemoryStick,
  MonitorCog,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { classifyLogLine, cn } from '../lib/utils';

function meterColor(pct) {
  if (pct >= 88) return 'bg-red-400';
  if (pct >= 70) return 'bg-amber-400';
  return 'bg-sky-500';
}

function MetricTile({ icon: Icon, label, value, sub, percent, index }) {
  const showBar = typeof percent === 'number' && Number.isFinite(percent);
  const clamped = showBar ? Math.max(0, Math.min(100, percent)) : 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, delay: index * 0.03, ease: 'easeOut' }}
      className="flex flex-col gap-1.5 rounded-xl border border-white/[0.06] bg-[#181B23] p-3"
    >
      <div className="flex items-center justify-between gap-1 text-[11px] text-zinc-400">
        <span className="inline-flex items-center gap-1 font-medium">
          <Icon className="size-3 text-zinc-500" aria-hidden="true" />
          {label}
        </span>
        {showBar && (
          <span className="font-mono text-[10px] text-zinc-500 tabular-nums">
            {Math.round(clamped)}%
          </span>
        )}
      </div>

      <p className="truncate font-mono text-xs font-semibold text-zinc-100 tabular-nums">
        {value}
      </p>

      {showBar && (
        <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
          <motion.div
            initial={false}
            animate={{ scaleX: clamped / 100 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            className={cn('h-full w-full origin-left rounded-full', meterColor(clamped))}
          />
        </div>
      )}

      <p className="truncate text-[10px] text-zinc-500">{sub}</p>
    </motion.div>
  );
}

export function ServerPanel({ health, logs, onExpand }) {
  const [open, setOpen] = useState(false);
  const [copiedLogs, setCopiedLogs] = useState(false);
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

  const copyLogs = async () => {
    if (!logs) return;
    try {
      await navigator.clipboard.writeText(logs);
      setCopiedLogs(true);
      setTimeout(() => setCopiedLogs(false), 1800);
    } catch {
      setCopiedLogs(false);
    }
  };

  const lines = logs ? logs.split('\n') : [];
  const cpuVal = health ? `${health.cpu_percent}%` : '--%';
  const cpuSub = health
    ? health.cpu_scope === 'container'
      ? `Quota: ${health.cpu_limit_cores} vCPU`
      : `${health.cpu_limit_cores} cores`
    : 'Measuring...';

  const ramVal = health
    ? `${health.ram_used_mb} / ${health.ram_total_mb} MB`
    : '-- / -- MB';
  const ramSub = health
    ? health.ram_scope === 'container'
      ? 'Container RAM'
      : 'Runtime RAM'
    : 'Measuring...';

  const storageVal = health
    ? `${health.storage_used_mb} / ${health.storage_total_mb} MB`
    : '-- / -- MB';
  const storageSub = health
    ? `cache ${health.cache_used_mb ?? 0} MB · tmpfiles`
    : 'tmpfiles.org offload';

  const gpu = health?.gpu;
  const gpuVal = gpu ? `${gpu.util_percent}%` : 'None';
  const gpuSub = gpu
    ? `${gpu.name} · ${gpu.mem_used_mb}/${gpu.mem_total_mb} MB`
    : 'CPU-only runtime';

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay: 0.1, ease: 'easeOut' }}
      className="studio-card overflow-hidden rounded-2xl"
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center justify-between px-4 py-3 text-xs font-medium text-zinc-400 transition-colors hover:text-zinc-100"
      >
        <span>Server telemetry &amp; logs</span>
        <div className="flex items-center gap-2">
          {health && (
            <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
              {health.ram_used_mb}/{health.ram_total_mb} MB
            </span>
          )}
          <ChevronDown
            className={cn(
              'size-4 text-zinc-500 transition-transform duration-150',
              open && 'rotate-180',
            )}
            aria-hidden="true"
          />
        </div>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="server-body"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.18, ease: 'easeOut' } }}
            exit={{ opacity: 0, y: -4, transition: { duration: 0.12, ease: 'easeOut' } }}
            className="flex flex-col gap-2.5 border-t border-white/[0.06] p-3.5"
          >
            <div className="grid grid-cols-2 gap-2">
              <MetricTile
                index={0}
                icon={Cpu}
                label="CPU"
                value={cpuVal}
                sub={cpuSub}
                percent={health?.cpu_percent}
              />
              <MetricTile
                index={1}
                icon={MemoryStick}
                label="RAM"
                value={ramVal}
                sub={ramSub}
                percent={health?.ram_percent}
              />
              <MetricTile
                index={2}
                icon={HardDrive}
                label="Storage"
                value={storageVal}
                sub={storageSub}
                percent={health?.storage_percent}
              />
              <MetricTile
                index={3}
                icon={MonitorCog}
                label="GPU"
                value={gpuVal}
                sub={gpuSub}
                percent={gpu ? gpu.util_percent : undefined}
              />
            </div>

            <div className="overflow-hidden rounded-xl border border-white/[0.06] bg-[#090A0D]">
              <div className="flex items-center justify-between border-b border-white/[0.06] bg-[#12141A] px-3 py-1.5">
                <span className="font-mono text-[10px] font-medium text-zinc-500">
                  Console Output
                </span>
                {logs && (
                  <button
                    type="button"
                    onClick={copyLogs}
                    className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-medium text-zinc-500 transition-colors hover:text-zinc-200"
                  >
                    {copiedLogs ? (
                      <>
                        <Check className="size-3 text-emerald-400" />
                        <span className="text-emerald-400">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="size-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <div
                ref={logBoxRef}
                className="max-h-44 overflow-y-auto p-3 font-mono text-[11px] leading-relaxed"
              >
                {lines.length > 0 ? (
                  lines.map((line, i) => (
                    <span
                      key={`${i}-${line.slice(0, 12)}`}
                      className={cn('block break-words', classifyLogLine(line))}
                    >
                      {line}
                    </span>
                  ))
                ) : (
                  <span className="text-zinc-600">No activity yet.</span>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}
