"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { IDLE_TIMEOUT_SECONDS } from "@/lib/auth-constants";

const IDLE_MS = IDLE_TIMEOUT_SECONDS * 1000;
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "input", "touchstart", "wheel", "scroll"] as const;

export default function IdleLock({ enabled }: { enabled: boolean }) {
  const pathname = usePathname();
  const locking = useRef(false);

  useEffect(() => {
    if (!enabled || pathname === "/login") return;

    let lastActivity = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    let disposed = false;

    const lock = async () => {
      if (locking.current || disposed) return;
      locking.current = true;
      try {
        await fetch("/api/auth/logout", { method: "POST" });
      } catch {
        // Even if the network fails, send the user to the login page.
      }
      const next = window.location.pathname + window.location.search;
      window.location.replace(`/login?reason=idle&next=${encodeURIComponent(next || "/")}`);
    };

    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void lock(), IDLE_MS);
    };

    const onActivity = () => {
      if (document.visibilityState !== "visible") return;
      lastActivity = Date.now();
      schedule();
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        if (Date.now() - lastActivity >= IDLE_MS) {
          void lock();
          return;
        }
        // Tab may have been suspended: revalidate with the server (also refreshes the sliding cookie).
        lastActivity = Date.now();
        schedule();
        void fetch("/api/auth/ping", { method: "POST", cache: "no-store" }).then((res) => {
          if (res.status === 401 || res.status === 503) void lock();
        }).catch(() => undefined);
      }
    };

    for (const event of ACTIVITY_EVENTS) window.addEventListener(event, onActivity, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    schedule();

    return () => {
      disposed = true;
      clearTimeout(timer);
      for (const event of ACTIVITY_EVENTS) window.removeEventListener(event, onActivity);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, pathname]);

  return null;
}
