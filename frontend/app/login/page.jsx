"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sun, Wifi, WifiOff } from "lucide-react";
import { useConnectivityMode } from "../../components/ConnectivityMode";

export default function LoginPage() {
  const router = useRouter();
  const { isOffline, setMode } = useConnectivityMode();
  const [email, setEmail] = useState("reviewer@example.com");
  const [password, setPassword] = useState("reviewer123");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (isOffline) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Login failed");
      localStorage.setItem("solar_token", data.access_token);
      router.push("/dashboard");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function continueOffline() {
    setMode("offline");
    router.push("/dashboard");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4 sm:p-6">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
        <div className="mb-6 flex items-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-amber-500 text-white"><Sun size={24} /></div>
          <div className="ml-3"><h1 className="text-xl font-semibold">Solar Scrutiny</h1><p className="text-sm text-slate-500">Secure reviewer login</p></div>
        </div>
        <button
          type="button"
          onClick={() => setMode(isOffline ? "online" : "offline")}
          aria-pressed={isOffline}
          className={`mb-5 flex w-full items-center justify-between rounded-lg border px-3 py-2 text-sm font-medium ${isOffline ? "border-amber-200 bg-amber-50 text-amber-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}
        >
          <span className="flex items-center">{isOffline ? <WifiOff size={16} className="mr-2" /> : <Wifi size={16} className="mr-2" />}{isOffline ? "Offline mode" : "Online mode"}</span>
          <span className="text-xs underline">Switch mode</span>
        </button>
        {isOffline ? (
          <div>
            <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Use local customers, save drafts, preview uploaded files, and copy form data without Docker. OCR and server sync need Online mode.</p>
            <button type="button" onClick={continueOffline} className="w-full rounded-lg bg-slate-900 px-4 py-2.5 font-medium text-white hover:bg-slate-800">Open offline preview</button>
          </div>
        ) : <form onSubmit={submit} className="space-y-4">
          <div><label className="mb-1 block text-sm font-medium">Email</label><input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required className="w-full rounded-lg border border-slate-300 px-3 py-2.5" /></div>
          <div><label className="mb-1 block text-sm font-medium">Password</label><input value={password} onChange={(e) => setPassword(e.target.value)} type="password" required className="w-full rounded-lg border border-slate-300 px-3 py-2.5" /></div>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <button disabled={loading} className="w-full rounded-lg bg-slate-900 px-4 py-2.5 font-medium text-white hover:bg-slate-800">{loading ? "Signing in..." : "Sign in"}</button>
        </form>}
        {!isOffline && <p className="mt-5 text-xs text-slate-500">Demo: reviewer@example.com / reviewer123</p>}
      </div>
    </main>
  );
}
