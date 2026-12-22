"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";

export default function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next") || "/";
  const lockedByIdle = searchParams.get("reason") === "idle";
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (!res.ok || !data.ok) {
        setError(data.message || "Login failed.");
        return;
      }
      // Full navigation so the cookie is applied cleanly.
      const dest = next.startsWith("/") && !next.startsWith("//") ? next : "/";
      router.replace(dest);
      router.refresh();
    } catch {
      setError("Could not reach the server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="grid gap-3">
      {lockedByIdle && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-900">
          Locked after 20 minutes of inactivity. Enter your password to continue.
        </div>
      )}
      <label className="grid gap-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-[.12em] text-slate-500">Password</span>
        <input
          type="password"
          autoFocus
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Enter site password"
          className="h-10 min-w-0 rounded-lg border border-black/10 bg-white px-3 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-emerald-500/60"
        />
      </label>

      {error && (
        <div className="rounded-lg border border-rose-400/20 bg-rose-400/10 px-3 py-2 text-xs text-rose-800">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        className="mt-1 flex h-10 items-center justify-center rounded-lg bg-emerald-400 px-3 text-sm font-bold text-[#06241b] transition hover:bg-emerald-300 disabled:opacity-60"
      >
        {loading ? "Checking…" : "Unlock"}
      </button>
    </form>
  );
}
