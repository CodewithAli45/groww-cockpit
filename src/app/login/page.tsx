import { Suspense } from "react";
import LoginForm from "./login-form";
import ThemeToggle from "../theme-toggle";

export const metadata = {
  title: "Login — Groww Cockpit",
};

export default function LoginPage() {
  return (
    <main className="cockpit relative flex min-h-screen items-center justify-center px-4 py-8 text-slate-900">
      <div className="fixed right-4 top-4">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-[400px]">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-[0_6px_16px_-6px_rgba(5,150,105,0.65)]">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2" />
            </svg>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.22em] text-emerald-700">Groww Cockpit</p>
            <h1 className="mt-0.5 text-xl font-bold tracking-tight text-slate-900">Sign in</h1>
          </div>
        </div>

        <div className="panel-card p-6 sm:p-7">
          <Suspense fallback={<div className="text-sm text-slate-500">Loading…</div>}>
            <LoginForm />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
