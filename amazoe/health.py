"""Lightweight system CPU and RAM health reader (reads /proc, zero extra deps)."""

import os


def get_system_health() -> dict[str, float | int]:
    """Return current CPU load percentage and RAM usage metrics."""
    ram_total_mb = 0
    ram_used_mb = 0
    ram_pct = 0.0

    try:
        meminfo: dict[str, int] = {}
        with open("/proc/meminfo", "r", encoding="utf-8") as fh:
            for line in fh:
                parts = line.split()
                if len(parts) >= 2:
                    meminfo[parts[0].rstrip(":")] = int(parts[1])
        total_kb = meminfo.get("MemTotal", 0)
        avail_kb = meminfo.get("MemAvailable", meminfo.get("MemFree", 0))
        if total_kb > 0:
            ram_total_mb = round(total_kb / 1024)
            ram_used_mb = round((total_kb - avail_kb) / 1024)
            ram_pct = round((ram_used_mb / ram_total_mb) * 100, 1)
    except Exception:
        pass

    cpu_pct = 0.0
    try:
        load1 = os.getloadavg()[0]
        cores = os.cpu_count() or 1
        cpu_pct = min(100.0, round((load1 / cores) * 100, 1))
    except Exception:
        pass

    return {
        "cpu_percent": cpu_pct,
        "ram_used_mb": ram_used_mb,
        "ram_total_mb": ram_total_mb,
        "ram_percent": ram_pct,
    }
