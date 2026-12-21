"""Container-aware CPU, RAM, storage, and GPU telemetry reader."""

import os
import shutil
import subprocess
import threading
import time
from pathlib import Path
from typing import Any

from amazoe.config import BASE_DIR, CACHE_DIR

_LOCK = threading.Lock()
_CPU_PREV: tuple[float, int] | None = None  # (monotonic_sec, usage_usec)
_PROC_PREV: tuple[float, float] | None = None  # (monotonic_sec, cpu_sec)
_DISK_CACHE: tuple[float, dict[str, Any]] | None = None
_GPU_CACHE: tuple[float, dict[str, Any] | None] | None = None
_HAS_NVIDIA_SMI: bool | None = None

UNLIMITED_CGROUP_THRESHOLD = 1 << 50


def _read_text(path: str) -> str | None:
    try:
        return Path(path).read_text(encoding="utf-8").strip()
    except OSError:
        return None


def _read_int(path: str) -> int | None:
    raw = _read_text(path)
    if raw is None or raw == "max":
        return None
    try:
        return int(raw)
    except ValueError:
        return None


def _host_ram_bytes() -> tuple[int, int]:
    """Return (used_bytes, total_bytes) from /proc/meminfo."""
    try:
        meminfo: dict[str, int] = {}
        with open("/proc/meminfo", "r", encoding="utf-8") as fh:
            for line in fh:
                parts = line.split()
                if len(parts) >= 2:
                    meminfo[parts[0].rstrip(":")] = int(parts[1])
        total_kb = meminfo.get("MemTotal", 0)
        avail_kb = meminfo.get("MemAvailable", meminfo.get("MemFree", 0))
        return max(0, (total_kb - avail_kb) * 1024), total_kb * 1024
    except Exception:
        return 0, 0


def _process_rss_bytes() -> int:
    """Return current Python process RSS in bytes from /proc/self/status."""
    raw = _read_text("/proc/self/status")
    if not raw:
        return 0
    for line in raw.splitlines():
        if line.startswith("VmRSS:"):
            parts = line.split()
            if len(parts) >= 2:
                try:
                    return int(parts[1]) * 1024
                except ValueError:
                    return 0
    return 0


def _env_int_mb(name: str) -> int | None:
    val = os.environ.get(name, "").strip()
    if not val:
        return None
    try:
        parsed = int(float(val))
        return parsed if parsed > 0 else None
    except ValueError:
        return None


def _read_ram_metrics() -> dict[str, Any]:
    """Prefer container cgroup memory limits, then SERVER_MEMORY env, then host."""
    _, host_total = _host_ram_bytes()

    # cgroup v2
    v2_max = _read_int("/sys/fs/cgroup/memory.max")
    v2_cur = _read_int("/sys/fs/cgroup/memory.current")
    if v2_max is not None and v2_cur is not None and 0 < v2_max < UNLIMITED_CGROUP_THRESHOLD:
        if not host_total or v2_max <= host_total:
            total_mb = round(v2_max / (1024 * 1024))
            used_mb = round(v2_cur / (1024 * 1024), 1)
            pct = round(min(100.0, (v2_cur / v2_max) * 100), 1)
            return {
                "ram_used_mb": used_mb,
                "ram_total_mb": total_mb,
                "ram_percent": pct,
                "ram_scope": "container",
            }

    # cgroup v1
    v1_max = _read_int("/sys/fs/cgroup/memory/memory.limit_in_bytes")
    v1_cur = _read_int("/sys/fs/cgroup/memory/memory.usage_in_bytes")
    if v1_max is not None and v1_cur is not None and 0 < v1_max < UNLIMITED_CGROUP_THRESHOLD:
        if not host_total or v1_max <= host_total:
            total_mb = round(v1_max / (1024 * 1024))
            used_mb = round(v1_cur / (1024 * 1024), 1)
            pct = round(min(100.0, (v1_cur / v1_max) * 100), 1)
            return {
                "ram_used_mb": used_mb,
                "ram_total_mb": total_mb,
                "ram_percent": pct,
                "ram_scope": "container",
            }

    # Fallback: host-provided container limit env (e.g. Pterodactyl SERVER_MEMORY)
    env_limit_mb = _env_int_mb("SERVER_MEMORY") or _env_int_mb("MEMORY_LIMIT_MB")
    if env_limit_mb:
        used_bytes = v2_cur if v2_cur is not None else (v1_cur if v1_cur is not None else _process_rss_bytes())
        used_mb = round(used_bytes / (1024 * 1024), 1)
        pct = round(min(100.0, (used_mb / env_limit_mb) * 100), 1)
        return {
            "ram_used_mb": used_mb,
            "ram_total_mb": env_limit_mb,
            "ram_percent": pct,
            "ram_scope": "container",
        }

    # Last resort: host memory stats
    host_used, host_total = _host_ram_bytes()
    total_mb = round(host_total / (1024 * 1024)) if host_total else 0
    used_mb = round(host_used / (1024 * 1024), 1) if host_used else 0.0
    pct = round(min(100.0, (host_used / host_total) * 100), 1) if host_total else 0.0
    return {
        "ram_used_mb": used_mb,
        "ram_total_mb": total_mb,
        "ram_percent": pct,
        "ram_scope": "host",
    }


def _read_cpu_limit_cores() -> tuple[float, str]:
    """Return (effective_cores, scope) from cgroup quota or host cores."""
    # cgroup v2: "<quota> <period>"
    v2_max = _read_text("/sys/fs/cgroup/cpu.max")
    if v2_max:
        parts = v2_max.split()
        if len(parts) == 2 and parts[0] != "max":
            try:
                quota = int(parts[0])
                period = int(parts[1])
                if quota > 0 and period > 0:
                    return quota / period, "container"
            except ValueError:
                pass

    # cgroup v1
    v1_quota = _read_int("/sys/fs/cgroup/cpu/cpu.cfs_quota_us")
    v1_period = _read_int("/sys/fs/cgroup/cpu/cpu.cfs_period_us")
    if v1_quota is not None and v1_period is not None and v1_quota > 0 and v1_period > 0:
        return v1_quota / v1_period, "container"

    # Env hint (e.g. Pterodactyl SERVER_CPU=25 means 0.25 cores)
    env_cpu = _env_int_mb("SERVER_CPU")
    if env_cpu:
        return max(0.05, env_cpu / 100.0), "container"

    return float(os.cpu_count() or 1), "host"


def _read_cgroup_cpu_usec() -> int | None:
    """Return cumulative container CPU usage in microseconds, if available."""
    stat_text = _read_text("/sys/fs/cgroup/cpu.stat")
    if stat_text:
        for line in stat_text.splitlines():
            if line.startswith("usage_usec"):
                parts = line.split()
                if len(parts) == 2:
                    try:
                        return int(parts[1])
                    except ValueError:
                        return None

    v1_ns = _read_int("/sys/fs/cgroup/cpuacct/cpuacct.usage")
    if v1_ns is not None:
        return v1_ns // 1000

    return None


def _read_cpu_metrics() -> dict[str, Any]:
    """Compute real CPU usage % relative to the container's allocated CPU quota."""
    global _CPU_PREV, _PROC_PREV
    limit_cores, scope = _read_cpu_limit_cores()
    now = time.monotonic()
    usage_usec = _read_cgroup_cpu_usec()

    if usage_usec is not None:
        with _LOCK:
            prev = _CPU_PREV
            _CPU_PREV = (now, usage_usec)

        if prev is None:
            # Brief second sample so the very first /api/health call isn't stuck at 0
            time.sleep(0.06)
            now2 = time.monotonic()
            usage2 = _read_cgroup_cpu_usec()
            if usage2 is not None and now2 > now:
                with _LOCK:
                    _CPU_PREV = (now2, usage2)
                delta_sec = max(0.001, (usage2 - usage_usec) / 1_000_000.0)
                wall_sec = now2 - now
                pct = min(100.0, max(0.0, (delta_sec / (wall_sec * limit_cores)) * 100.0))
                return {
                    "cpu_percent": round(pct, 1),
                    "cpu_limit_cores": round(limit_cores, 2),
                    "cpu_scope": scope,
                }
            return {
                "cpu_percent": 0.0,
                "cpu_limit_cores": round(limit_cores, 2),
                "cpu_scope": scope,
            }

        wall_sec = now - prev[0]
        if wall_sec >= 0.05:
            delta_sec = max(0.0, (usage_usec - prev[1]) / 1_000_000.0)
            pct = min(100.0, max(0.0, (delta_sec / (wall_sec * limit_cores)) * 100.0))
            return {
                "cpu_percent": round(pct, 1),
                "cpu_limit_cores": round(limit_cores, 2),
                "cpu_scope": scope,
            }

    # Fallback: current process CPU time delta
    proc_cpu = time.process_time()
    with _LOCK:
        prev_proc = _PROC_PREV
        _PROC_PREV = (now, proc_cpu)

    if prev_proc is not None and (now - prev_proc[0]) >= 0.05:
        pct = min(
            100.0,
            max(0.0, ((proc_cpu - prev_proc[1]) / ((now - prev_proc[0]) * limit_cores)) * 100.0),
        )
        return {
            "cpu_percent": round(pct, 1),
            "cpu_limit_cores": round(limit_cores, 2),
            "cpu_scope": "process",
        }

    return {
        "cpu_percent": 0.0,
        "cpu_limit_cores": round(limit_cores, 2),
        "cpu_scope": scope,
    }


def _dir_size_bytes(root: Path, max_entries: int = 8000) -> int:
    total = 0
    seen = 0
    if not root.exists():
        return 0
    stack = [root]
    while stack and seen < max_entries:
        current = stack.pop()
        try:
            with os.scandir(current) as entries:
                for entry in entries:
                    seen += 1
                    try:
                        if entry.is_symlink():
                            continue
                        if entry.is_dir(follow_symlinks=False):
                            stack.append(Path(entry.path))
                        elif entry.is_file(follow_symlinks=False):
                            total += entry.stat(follow_symlinks=False).st_size
                    except OSError:
                        continue
        except OSError:
            continue
    return total


def _read_storage_metrics() -> dict[str, Any]:
    """Return container storage metrics (cached 15s to avoid disk scans on every poll)."""
    global _DISK_CACHE
    now = time.monotonic()
    with _LOCK:
        if _DISK_CACHE is not None and (now - _DISK_CACHE[0]) < 15.0:
            return dict(_DISK_CACHE[1])

    cache_mb = round(_dir_size_bytes(CACHE_DIR, max_entries=500) / (1024 * 1024), 1)
    env_disk_mb = _env_int_mb("SERVER_DISK") or _env_int_mb("DISK_LIMIT_MB")
    in_container_dir = str(BASE_DIR).startswith("/home/container")
    container_limit_mb = env_disk_mb or (
        _env_int_mb("AMAZOE_STORAGE_LIMIT_MB") or (512 if in_container_dir else None)
    )

    if container_limit_mb:
        app_used_mb = round(_dir_size_bytes(BASE_DIR, max_entries=20000) / (1024 * 1024), 1)
        pct = round(min(100.0, (app_used_mb / container_limit_mb) * 100.0), 1)
        result = {
            "storage_used_mb": app_used_mb,
            "storage_total_mb": container_limit_mb,
            "storage_percent": pct,
            "cache_used_mb": cache_mb,
            "storage_scope": "container",
        }
    else:
        try:
            du = shutil.disk_usage(BASE_DIR)
            total_mb = round(du.total / (1024 * 1024))
            used_mb = round(du.used / (1024 * 1024), 1)
            pct = round(min(100.0, (du.used / du.total) * 100.0), 1) if du.total else 0.0
        except OSError:
            total_mb, used_mb, pct = 0, 0.0, 0.0
        result = {
            "storage_used_mb": used_mb,
            "storage_total_mb": total_mb,
            "storage_percent": pct,
            "cache_used_mb": cache_mb,
            "storage_scope": "host",
        }

    with _LOCK:
        _DISK_CACHE = (now, result)
    return dict(result)


def _read_gpu_metrics() -> dict[str, Any] | None:
    """Detect real NVIDIA GPU telemetry if nvidia-smi is present; otherwise None."""
    global _GPU_CACHE, _HAS_NVIDIA_SMI
    now = time.monotonic()
    with _LOCK:
        if _HAS_NVIDIA_SMI is False:
            return None
        if _GPU_CACHE is not None and (now - _GPU_CACHE[0]) < 15.0:
            return _GPU_CACHE[1]
        if _HAS_NVIDIA_SMI is None:
            _HAS_NVIDIA_SMI = shutil.which("nvidia-smi") is not None
            if not _HAS_NVIDIA_SMI:
                return None

    gpu_info: dict[str, Any] | None = None
    try:
        out = subprocess.check_output(
            [
                "nvidia-smi",
                "--query-gpu=name,utilization.gpu,memory.used,memory.total",
                "--format=csv,noheader,nounits",
            ],
            stderr=subprocess.DEVNULL,
            timeout=2.0,
            text=True,
        ).strip()
        if out:
            first_line = out.splitlines()[0]
            parts = [p.strip() for p in first_line.split(",")]
            if len(parts) >= 4:
                gpu_info = {
                    "name": parts[0],
                    "util_percent": float(parts[1]),
                    "mem_used_mb": round(float(parts[2]), 1),
                    "mem_total_mb": round(float(parts[3])),
                }
    except Exception:
        gpu_info = None

    with _LOCK:
        _GPU_CACHE = (now, gpu_info)
    return gpu_info


def get_system_health() -> dict[str, Any]:
    """Return real container-aware CPU, RAM, storage, and GPU telemetry."""
    cpu = _read_cpu_metrics()
    ram = _read_ram_metrics()
    storage = _read_storage_metrics()
    gpu = _read_gpu_metrics()

    return {
        **cpu,
        **ram,
        **storage,
        "gpu": gpu,
    }
