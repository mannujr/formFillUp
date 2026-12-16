"use client";

import { useEffect, useState } from "react";
import { ContactRound, Eye, Pencil, Plus, Trash2, X } from "lucide-react";
import AppShell from "../../components/AppShell";
import { createOfflineId, getOfflineAssociates, saveOfflineAssociates } from "../../lib/offlineStore";

const emptyAssociate = { name: "", mobile_number: "" };

export default function AssociatesPage() {
  const [associates, setAssociates] = useState([]);
  const [form, setForm] = useState(emptyAssociate);
  const [editingId, setEditingId] = useState("");
  const [viewingAssociate, setViewingAssociate] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    try {
      setAssociates(getOfflineAssociates());
    } catch (loadError) {
      setError(loadError.message);
    }
  }, []);

  function resetForm() {
    setForm(emptyAssociate);
    setEditingId("");
  }

  function saveAssociate(event) {
    event.preventDefault();
    const name = form.name.trim();
    const mobileNumber = form.mobile_number.trim();
    if (!name || !mobileNumber) {
      setError("Enter both the associate name and mobile number.");
      return;
    }

    const updated = editingId
      ? associates.map((associate) => associate.id === editingId ? { ...associate, name, mobile_number: mobileNumber } : associate)
      : [{ id: createOfflineId(), name, mobile_number: mobileNumber }, ...associates];
    try {
      saveOfflineAssociates(updated);
      setAssociates(updated);
      setNotice(editingId ? "Associate details updated." : "Associate added.");
      setError("");
      resetForm();
    } catch (saveError) {
      setError(saveError.message);
    }
  }

  function editAssociate(associate) {
    setForm({ name: associate.name, mobile_number: associate.mobile_number });
    setEditingId(associate.id);
    setViewingAssociate(null);
    setNotice("");
    setError("");
  }

  function deleteAssociate(associate) {
    const updated = associates.filter((item) => item.id !== associate.id);
    try {
      saveOfflineAssociates(updated);
      setAssociates(updated);
      if (editingId === associate.id) resetForm();
      setNotice(`${associate.name} removed from this browser.`);
      setError("");
    } catch (saveError) {
      setError(saveError.message);
    }
  }

  return (
    <AppShell>
      <header className="flex min-h-16 items-center border-b border-slate-200 bg-white px-4 py-3 sm:px-8">
        <div>
          <h1 className="font-semibold">Field Associates</h1>
          <p className="text-xs text-slate-500">Manage names and mobile numbers used on scrutiny forms</p>
        </div>
      </header>
      <div className="mx-auto grid max-w-5xl gap-4 p-4 sm:gap-6 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:p-8">
        <form onSubmit={saveAssociate} className="h-fit rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
          <h2 className="mb-4 text-sm font-semibold">{editingId ? "Edit associate" : "Add associate"}</h2>
          <label className="mb-4 block">
            <span className="mb-1 block text-xs font-medium text-slate-600">Associate name</span>
            <input autoComplete="name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Ranjit Patel" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <label className="mb-5 block">
            <span className="mb-1 block text-xs font-medium text-slate-600">Mobile number</span>
            <input autoComplete="tel" type="tel" value={form.mobile_number} onChange={(event) => setForm({ ...form, mobile_number: event.target.value })} placeholder="e.g. 1234567890" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </label>
          {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-2 text-xs text-red-700">{error}</p>}
          {notice && <p role="status" className="mb-3 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-700">{notice}</p>}
          <div className="flex gap-2">
            <button type="submit" className="flex items-center rounded-lg bg-slate-900 px-4 py-2 text-sm text-white"><Plus size={16} className="mr-2" />{editingId ? "Save changes" : "Add associate"}</button>
            {editingId && <button type="button" onClick={resetForm} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>}
          </div>
        </form>

        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
          <h2 className="mb-4 text-sm font-semibold">Saved associates</h2>
          {associates.length ? (
            <ul className="divide-y divide-slate-100">
              {associates.map((associate) => (
                <li key={associate.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                  <div className="flex min-w-0 items-center">
                    <ContactRound size={18} className="mr-3 shrink-0 text-slate-400" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{associate.name}</p>
                      <p className="text-xs text-slate-500">{associate.mobile_number}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-0.5 sm:gap-1">
                    <button type="button" aria-label={`View ${associate.name}`} onClick={() => setViewingAssociate(associate)} className="rounded p-2 text-slate-600 hover:bg-slate-100"><Eye size={15} /></button>
                    <button type="button" aria-label={`Edit ${associate.name}`} onClick={() => editAssociate(associate)} className="rounded p-2 text-slate-600 hover:bg-slate-100"><Pencil size={15} /></button>
                    <button type="button" aria-label={`Delete ${associate.name}`} onClick={() => deleteAssociate(associate)} className="rounded p-2 text-red-700 hover:bg-red-50"><Trash2 size={15} /></button>
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="rounded-lg bg-slate-50 p-5 text-center text-sm text-slate-500">No associates saved yet.</p>}
          <p className="mt-5 text-xs text-slate-500">Associate details are stored in this browser profile and are available in the scrutiny form.</p>
        </section>
      </div>
      {viewingAssociate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="associate-details-title" className="w-full max-w-md rounded-xl bg-white p-4 shadow-xl sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 id="associate-details-title" className="text-base font-semibold">Associate details</h2>
                <p className="mt-1 text-xs text-slate-500">Saved in this browser profile</p>
              </div>
              <button type="button" aria-label="Close associate details" onClick={() => setViewingAssociate(null)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
            </div>
            <dl className="space-y-3 rounded-lg bg-slate-50 p-4 text-sm">
              <div><dt className="text-xs text-slate-500">Name</dt><dd className="mt-1 font-medium">{viewingAssociate.name}</dd></div>
              <div><dt className="text-xs text-slate-500">Mobile number</dt><dd className="mt-1 font-medium">{viewingAssociate.mobile_number}</dd></div>
            </dl>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setViewingAssociate(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Close</button>
              <button type="button" onClick={() => editAssociate(viewingAssociate)} className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">Edit details</button>
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
