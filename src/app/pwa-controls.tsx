"use client";

import { Download, Wifi, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

export default function PwaControls() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [online, setOnline] = useState(true);
  const [installed, setInstalled] = useState(false);
  const [showInstallHelp, setShowInstallHelp] = useState(false);

  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine);
    const onInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => { setInstalled(true); setInstallPrompt(null); };
    setOnline(navigator.onLine);
    setInstalled(window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    window.addEventListener("beforeinstallprompt", onInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);

    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    }
    return () => {
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
      window.removeEventListener("beforeinstallprompt", onInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = async () => {
    if (!installPrompt) { setShowInstallHelp((open) => !open); return; }
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") setInstalled(true);
    setInstallPrompt(null);
  };

  return <div className="flex flex-wrap items-center gap-2">
    <span className={`pwa-control ${online ? "text-emerald-800" : "text-rose-800"}`} title={online ? "Internet connection available" : "Offline: saved app shell only; journal data needs a connection"}>
      {online ? <Wifi size={14} /> : <WifiOff size={14} />}{online ? "ONLINE" : "OFFLINE"}
    </span>
    {!installed && <button type="button" className="pwa-control" onClick={() => void install()}><Download size={14} />{installPrompt ? "Install app" : "Add to Home Screen"}</button>}
    {installed && <span className="pwa-control text-slate-600">Installed app</span>}
    {showInstallHelp && <span role="status" className="basis-full text-right text-[11px] text-slate-600">In Safari, tap Share, then Add to Home Screen.</span>}
  </div>;
}
