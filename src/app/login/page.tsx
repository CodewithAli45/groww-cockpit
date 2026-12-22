import { Suspense } from "react";
import LoginForm from "./login-form";

export const metadata = {
  title: "Login — Groww Cockpit",
};

export default function LoginPage() {
  return (
    <main className="cockpit min-h-screen flex items-center justify-center px-4 text-slate-800">
      <div className="w-full max-w-[420px]">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-xl bg-emerald-400/10 text-emerald-300">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2" />
            </svg>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.2em] text-emerald-700">Groww Cockpit</p>
            <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-slate-800">Private access</h1>
          </div>
        </div>

        <div className="rounded-2xl border border-black/10 bg-white/70 p-5 shadow-[0_20px_60px_rgba(0,0,0,.08)] backdrop-blur">
          <p className="text-sm text-slate-500 mb-4">Enter the site password to continue.</p>
          <Suspense fallback={<div className="text-sm text-slate-500">Loading…</div>}>
            <LoginForm />
          </Suspense>
        </div>

        <p className="mt-4 text-[11px] text-slate-500 text-center">
          Protected by a server-side password. Set <code className="text-slate-400">SITE_PASSWORD</code> in your environment.
        </p>
      </div>
    </main>
  );
}
