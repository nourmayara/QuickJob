"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

export default function MlRecoveryRefresh({ active }: { active: boolean }) {
  const router = useRouter();
  const refreshing = useRef(false);
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let timer: number | undefined;
    let attempts = 0;
    const check = async () => {
      try {
        const response = await fetch("/api/ml/health", { cache: "no-store" });
        const result = response.ok ? await response.json() as { status?: string } : null;
        if (!cancelled && result?.status === "ready" && !refreshing.current) {
          refreshing.current = true;
          router.refresh();
          return;
        }
      } catch { /* Le prochain contrôle retentera après une interruption réseau. */ }
      if (!cancelled) {
        attempts += 1;
        timer = window.setTimeout(check, attempts < 20 ? 3_000 : 10_000);
      }
    };
    void check();
    return () => { cancelled = true; if (timer) window.clearTimeout(timer); };
  }, [active, router]);
  return null;
}
