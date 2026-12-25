"use client";

import { Wifi, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";

export default function PwaControls() {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine);
    const id = requestAnimationFrame(updateOnline);
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);

    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    }
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
    };
  }, []);

  return (
    <span
      className={`pwa-control ${online ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-700"}`}
      title={online ? "Internet connection available" : "Offline: saved app shell only; journal data needs a connection"}
    >
      {online ? <Wifi size={13} /> : <WifiOff size={13} />}
      <span>{online ? "ONLINE" : "OFFLINE"}</span>
    </span>
  );
}
