"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Clock3, Database, SearchX, Users } from "lucide-react";
import AppShell from "../../components/AppShell";
import { useConnectivityMode } from "../../components/ConnectivityMode";
import { api } from "../../lib/api";
import { getOfflineCustomers, getOfflineRecords } from "../../lib/offlineStore";

export default function Dashboard() {
  const router = useRouter();
  const { isOffline, ready } = useConnectivityMode();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!ready) return;
    if (!isOffline && !localStorage.getItem("solar_token")) { router.push("/login"); return; }
    if (isOffline) {
      try {
        const records = getOfflineRecords();
        const customers = getOfflineCustomers();
        const distribution = records.reduce((counts, record) => {
          counts[record.status] = (counts[record.status] || 0) + 1;
          return counts;
        }, {});
        const completed = records.filter((record) => ["Approved", "Rejected / Re-upload Required"].includes(record.status)).length;
        setData({
          total_records: records.length,
          pending_scrutiny: records.length - completed,
          completed_scrutiny: completed,
          mismatches: records.filter((record) => record.status === "Mismatch Detected").length,
          co_applicant_required: records.filter((record) => record.form_values?.co_applicant_required === "Yes").length,
          ocr_failures: 0,
          status_distribution: Object.entries(distribution).map(([name, value]) => ({ name, value })),
          local_customers: customers.length,
        });
        setError("");
      } catch (err) { setData(null); setError(err.message); }
      return;
    }
    api("/api/dashboard/summary").then(setData).catch((err) => setError(err.message));
  }, [isOffline, ready, router]);

  const cards = data ? [
    ["Total records", data.total_records, Users],
    ["Pending scrutiny", data.pending_scrutiny, Clock3],
    ["Completed", data.completed_scrutiny, CheckCircle2],
    ["Mismatch records", data.mismatches, AlertTriangle],
    ["Co-applicant required", data.co_applicant_required, Users],
    ["OCR failures", data.ocr_failures, SearchX],
  ] : [];

  return (
    <AppShell>
      <header className="no-print flex min-h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-8">
        <div><h1 className="font-semibold">Dashboard</h1><p className="text-xs text-slate-500">Operational overview</p></div>
        <div className="flex items-center gap-2 text-sm text-slate-500"><Database size={16} />{isOffline ? "Offline preview" : "Live database"}</div>
      </header>
      <div className="p-4 sm:p-8">
        {isOffline && <div className="mb-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Offline summary from this browser only. Saved scrutiny records: {data?.total_records || 0}; local customers: {data?.local_customers || 0}.</div>}
        {error && <div className="mb-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        {!data && !isOffline ? <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">{[1,2,3,4,5,6].map((x) => <div key={x} className="h-28 animate-pulse rounded-lg bg-slate-200" />)}</div> :
          data &&
          <>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {cards.map(([label, value, Icon]) => (
                <div key={label} className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex items-start justify-between"><div><p className="text-sm text-slate-500">{label}</p><p className="mt-2 text-3xl font-semibold">{value}</p></div><div className="rounded-lg bg-amber-50 p-2 text-amber-600"><Icon size={20} /></div></div>
                </div>
              ))}
            </div>
            <div className="mt-6 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
              <h2 className="mb-5 text-sm font-semibold">Scrutiny status distribution</h2>
              <div className="space-y-3">
                {data.status_distribution.map((item) => (
                  <div key={item.name}><div className="mb-1 flex justify-between text-xs"><span className="text-slate-600">{item.name}</span><span className="font-medium">{item.value}</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-amber-500" style={{width: `${Math.min(100, item.value * 20)}%`}} /></div></div>
                ))}
              </div>
            </div>
          </>
        }
      </div>
    </AppShell>
  );
}
