from __future__ import annotations

import logging
import sys
from pathlib import Path

LOGGER = logging.getLogger("uvicorn.error")


def _proc_memory_mib() -> tuple[float | None, float | None]:
    try:
        values: dict[str, int] = {}
        for line in Path("/proc/self/status").read_text(encoding="utf-8").splitlines():
            key, separator, raw = line.partition(":")
            if separator and key in {"VmRSS", "VmHWM"}:
                values[key] = int(raw.strip().split()[0])
        return (
            round(values["VmRSS"] / 1024, 2) if "VmRSS" in values else None,
            round(values["VmHWM"] / 1024, 2) if "VmHWM" in values else None,
        )
    except (OSError, ValueError, IndexError):
        return None, None


def _read_bytes_mib(path: str) -> float | None:
    try:
        value = Path(path).read_text(encoding="utf-8").strip()
        if value == "max":
            return None
        return round(int(value) / (1024 * 1024), 2)
    except (OSError, ValueError):
        return None


def _cgroup_memory_mib() -> tuple[float | None, float | None]:
    current = _read_bytes_mib("/sys/fs/cgroup/memory.current")
    peak = _read_bytes_mib("/sys/fs/cgroup/memory.peak")
    if current is None:
        current = _read_bytes_mib("/sys/fs/cgroup/memory/memory.usage_in_bytes")
        peak = _read_bytes_mib("/sys/fs/cgroup/memory/memory.max_usage_in_bytes")
    return current, peak


def log_memory(stage: str, scenario: str | None = None) -> None:
    rss_mib, peak_mib = _proc_memory_mib()
    cgroup_mib, cgroup_peak_mib = _cgroup_memory_mib()
    if peak_mib is None:
        try:
            import resource

            peak_kib = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
            peak_mib = round(peak_kib / (1024 if sys.platform != "darwin" else 1024 * 1024), 2)
        except (ImportError, OSError, ValueError):
            pass
    LOGGER.info(
        "memory stage=%s scenario=%s rss_mib=%s peak_mib=%s cgroup_mib=%s cgroup_peak_mib=%s",
        stage,
        scenario or "none",
        rss_mib if rss_mib is not None else "unavailable",
        peak_mib if peak_mib is not None else "unavailable",
        cgroup_mib if cgroup_mib is not None else "unavailable",
        cgroup_peak_mib if cgroup_peak_mib is not None else "unavailable",
    )
