"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import AppShell from "../../components/AppShell";
import PrintableScrutinyForm from "../../components/PrintableScrutinyForm";
import { useConnectivityMode } from "../../components/ConnectivityMode";
import { api } from "../../lib/api";
import { getDocumentDisplayName } from "../../lib/documentLabels";
import { deleteOfflineCustomer, getOfflineCustomers, getOfflineDocuments, getOfflineRecords, saveOfflineRecord } from "../../lib/offlineStore";

const statuses = ["New Upload","OCR Processing","Review Required","Documents Incomplete","Mismatch Detected","Ready for Approval","Approved","Rejected / Re-upload Required"];

function displayLabel(key) {
  return key.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function displayValue(value) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return value.file_name || JSON.stringify(value);
  return String(value);
}

function groupFormValues(values = {}) {
  const grouped = new Map([
    ["Form tracking", []],
    ["Applicant and consumer details", []],
    ["Electricity details", []],
    ["Bank details", []],
    ["Location", []],
    ["Occupation and quotation", []],
    ["Co-applicant", []],
    ["Notes and signatures", []],
  ]);
  const flags = [];
  for (const [name, value] of Object.entries(values)) {
    if (name.startsWith("verification_")) {
      flags.push([name, value]);
      continue;
    }
    let title = "Applicant and consumer details";
    if (["serial_no", "page_no", "form_date"].includes(name)) title = "Form tracking";
    else if (name.startsWith("co_applicant")) title = "Co-applicant";
    else if (["address_at", "post_office", "gram_panchayat", "sub_division", "block", "district", "pin_code", "nearest_villages", "latitude", "longitude"].includes(name)) title = "Location";
    else if (["electricity_category", "electricity_bill_name", "consumer_number", "electricity_mobile_number"].includes(name)) title = "Electricity details";
    else if (["passbook_name", "bank_account_holder", "bank_account_number", "ifsc_code", "bank_branch", "bank_name"].includes(name)) title = "Bank details";
    else if (["occupation", "loan_cash", "kwh", "company", "quotation_amount"].includes(name)) title = "Occupation and quotation";
    else if (["note", "login_staff_signature", "assistant_signature"].includes(name)) title = "Notes and signatures";
    grouped.get(title).push([displayLabel(name), name]);
  }
  return {
    groups: Array.from(grouped, ([title, fields]) => ({ title, fields })).filter((group) => group.fields.length),
    rules: flags
      .filter(([name]) => name.startsWith("verification_") && !name.startsWith("verification_note_"))
      .map(([name]) => {
        const id = name.slice("verification_".length);
        return { id, label: displayLabel(id), action: "" };
      }),
  };
}

export default function BoardPage() {
  const router = useRouter();
  const { isOffline, ready } = useConnectivityMode();
  const [cards, setCards] = useState([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [expandedCardId, setExpandedCardId] = useState("");
  const [printCardId, setPrintCardId] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [canDelete, setCanDelete] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [associateFilter, setAssociateFilter] = useState("all");
  async function load() {
    if (isOffline) {
      try {
        const customers = getOfflineCustomers();
        const customerById = new Map(customers.map((customer) => [customer.id, customer]));
        setCards(getOfflineRecords().map((record) => {
          const customer = customerById.get(record.customer_id);
          return {
            ...record,
            id: record.customer_id,
            customer_id: record.customer_id,
            record_id: record.id,
            customer_reference: customer?.customer_reference || "Local record",
            customer_name: customer?.customer_name || record.form_values?.customer_name || "Unknown customer",
            documents: getOfflineDocuments(record.customer_id),
          };
        }));
        setError("");
      } catch (err) { setError(err.message); }
      return;
    }
    try { setCards(await api("/api/board")); } catch (err) { setError(err.message); }
  }
  useEffect(() => {
    if (!ready) return;
    if (!isOffline && !localStorage.getItem("solar_token")) { router.push("/login"); return; }
    setCanDelete(false);
    if (isOffline) {
      setCanDelete(true);
    } else {
      api("/api/auth/me")
        .then((user) => setCanDelete(user.role === "admin"))
        .catch((err) => setError(err.message));
    }
    load();
  }, [isOffline, ready, router]);
  async function changeStatus(id, status) {
    if (isOffline) {
      try {
        const record = getOfflineRecords().find((item) => item.customer_id === id);
        if (!record) throw new Error("Could not find this local scrutiny record.");
        saveOfflineRecord({ ...record, status, updated_at: new Date().toISOString() });
        await load();
      } catch (err) { setError(err.message); }
      return;
    }
    try {
      await api(`/api/board/${id}/status`, {method:"PATCH", body: JSON.stringify({status})});
      await load();
    } catch (err) { setError(err.message); }
  }

  function editForm(card) {
    const params = new URLSearchParams({ customerId: card.customer_id || card.id });
    if (card.record_id) params.set("recordId", card.record_id);
    router.push(`/scrutiny?${params.toString()}`);
  }

  async function deleteCustomer() {
    if (!deleteTarget || deleting) return;
    if (!isOffline && !canDelete) {
      setError("Only an administrator can permanently delete customers.");
      return;
    }
    setDeleting(true);
    const customerId = deleteTarget.customer_id || deleteTarget.id;
    try {
      if (isOffline) {
        await deleteOfflineCustomer(customerId);
      } else {
        await api(`/api/customers/${encodeURIComponent(customerId)}`, { method: "DELETE" });
      }
      setCards((current) => current.filter((card) => (card.customer_id || card.id) !== customerId));
      setNotice(isOffline ? "Customer and its local records were deleted." : "Customer and its records were deleted.");
      setError("");
      setDeleteTarget(null);
    } catch (deleteError) {
      setError(deleteError.message || "Could not delete this customer.");
    } finally {
      setDeleting(false);
    }
  }

  function printCard(cardId) {
    setPrintCardId(cardId);
    window.requestAnimationFrame(() => window.print());
  }

  const associateOptions = [...new Set(cards.map((card) => card.form_values?.associate_name).filter(Boolean))].sort();
  const filteredCards = cards.filter((card) => {
    const associateName = card.form_values?.associate_name || "";
    const query = search.trim().toLowerCase();
    return (statusFilter === "all" || card.status === statusFilter)
      && (associateFilter === "all" || associateName === associateFilter)
      && (!query || `${card.customer_name} ${associateName} ${card.district || ""}`.toLowerCase().includes(query));
  });
  const visibleStatuses = statuses.filter((status) => statusFilter === "all" || status === statusFilter);

  return (
    <AppShell>
      <header className="board-screen flex min-h-16 items-center border-b border-slate-200 bg-white px-4 py-3 sm:px-8"><div><h1 className="font-semibold">Scrutiny Board</h1><p className="text-xs text-slate-500">Saved form details and workflow status</p></div></header>
      <div className="board-screen overflow-x-auto p-3 sm:p-6">
        {isOffline && <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Local workflow records and full form data are stored in this browser only.</div>}
        {error && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
        <div className="mb-4 grid gap-3 md:grid-cols-[minmax(12rem,1fr)_12rem_14rem_auto]">
          <input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search customers and associates" placeholder="Search customer or associate" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" />
          <select aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
            <option value="all">All statuses</option>
            {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
          <select aria-label="Filter by associate" value={associateFilter} onChange={(event) => setAssociateFilter(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
            <option value="all">All associates</option>
            <option value="">Not assigned</option>
            {associateOptions.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <button type="button" onClick={() => { setSearch(""); setStatusFilter("all"); setAssociateFilter("all"); }} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 hover:bg-slate-50">Clear filters</button>
        </div>
        <p className="mb-3 text-xs text-slate-500" aria-live="polite">{filteredCards.length} of {cards.length} customers</p>
        <div className="flex min-w-max gap-4">
          {visibleStatuses.map((status) => (
            <section key={status} className="w-64 shrink-0 rounded-xl border border-slate-200 bg-slate-100/70 p-3">
              <h2 className="mb-3 flex items-center justify-between px-1 text-xs font-semibold uppercase text-slate-600">
                {status}<span className="rounded-full bg-white px-2 py-0.5 text-[10px]">{filteredCards.filter((card) => card.status === status).length}</span>
              </h2>
              {filteredCards.filter((card) => card.status === status).map((card) => {
                const values = card.form_values || {};
                const { groups, rules } = groupFormValues(values);
                const expanded = expandedCardId === card.id;
                return (
                  <article key={card.id} className="mb-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
                    <p className="text-xs text-slate-500">Associate</p>
                    <p className="text-xs font-medium text-amber-700">{values.associate_name || "Not assigned"}</p>
                    <p className="mt-1 text-sm font-semibold">{card.customer_name}</p>
                    <select value={card.status} onChange={(e) => changeStatus(card.id, e.target.value)} className="mt-3 w-full rounded border border-slate-200 px-2 py-1.5 text-xs">
                      {statuses.map((x) => <option key={x} value={x}>{x}</option>)}
                    </select>
                    <div className="mt-2 flex gap-2">
                      <button type="button" onClick={() => editForm(card)} className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-900 px-2 py-2 text-xs font-medium text-white hover:bg-slate-700"><Pencil size={13} />Edit form</button>
                      <button type="button" aria-label={`Delete ${card.customer_name}`} title={canDelete || isOffline ? "Delete customer and records" : "Only administrators can delete customers"} disabled={!canDelete && !isOffline} onClick={() => setDeleteTarget(card)} className="rounded-lg border border-red-200 p-2 text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 size={15} /></button>
                    </div>
                    <button type="button" aria-expanded={expanded} onClick={() => setExpandedCardId(expanded ? "" : card.id)} className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium">
                      {expanded ? "Hide form details" : "View all form data"}
                    </button>
                    {expanded && (
                      <div className="mt-3 border-t border-slate-200 pt-3">
                        {groups.length ? groups.map((group) => (
                          <section key={group.title} className="mb-3">
                            <h3 className="mb-1 text-[10px] font-bold uppercase text-slate-500">{group.title}</h3>
                            <dl className="space-y-1">
                              {group.fields.map(([label, name]) => (
                                <div key={name} className="border-b border-slate-100 pb-1">
                                  <dt className="text-[10px] text-slate-500">{label}</dt>
                                  <dd className="break-words text-xs font-medium">{displayValue(values[name])}</dd>
                                </div>
                              ))}
                            </dl>
                          </section>
                        )) : <p className="text-xs text-slate-500">No saved form fields.</p>}
                        {rules.length > 0 && (
                          <section className="mb-3">
                            <h3 className="mb-1 text-[10px] font-bold uppercase text-slate-500">Scrutiny flags and notes</h3>
                            <dl className="space-y-1">
                              {rules.map((rule) => (
                                <div key={rule.id} className="border-b border-slate-100 pb-1">
                                  <dt className="text-[10px] font-medium">{rule.label}: {displayValue(values[`verification_${rule.id}`])}</dt>
                                  <dd className="break-words text-xs text-slate-600">{displayValue(values[`verification_note_${rule.id}`])}</dd>
                                </div>
                              ))}
                            </dl>
                          </section>
                        )}
                        {card.documents?.length > 0 && (
                          <section className="mb-3">
                            <h3 className="mb-1 text-[10px] font-bold uppercase text-slate-500">Documents</h3>
                            {card.documents.map((document) => <p key={document.id} className="break-words text-xs">{getDocumentDisplayName(document)}</p>)}
                          </section>
                        )}
                        {card.notes?.length > 0 && <p className="mb-3 break-words text-xs text-slate-600">{card.notes.join(" · ")}</p>}
                        <button type="button" onClick={() => printCard(card.id)} className="w-full rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white">Download / Print PDF</button>
                      </div>
                    )}
                  </article>
                );
              })}
            </section>
          ))}
        </div>
      </div>
      {cards.map((card) => {
        if (printCardId !== card.id || !card.form_values) return null;
        const { groups, rules } = groupFormValues(card.form_values);
        return (
          <div key={card.id} className="board-print-only">
            <PrintableScrutinyForm values={card.form_values} groups={groups} rules={rules} documents={card.documents || []} recordNotes={card.notes || []} customerName={card.customer_name} />
          </div>
        );
      })}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <section role="alertdialog" aria-modal="true" aria-labelledby="board-delete-title" className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h2 id="board-delete-title" className="text-base font-semibold text-slate-900">Delete customer?</h2>
            <p className="mt-2 text-sm text-slate-600">
              This permanently removes <span className="font-semibold">{deleteTarget.customer_name}</span>, its scrutiny history, and uploaded documents.
              {isOffline ? " The deletion applies to this browser only." : ""}
            </p>
            {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={deleting} onClick={() => { setDeleteTarget(null); setError(""); }} className="rounded-lg border border-slate-300 px-4 py-2 text-sm disabled:opacity-50">Cancel</button>
              <button type="button" disabled={deleting} onClick={deleteCustomer} className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50">{deleting ? "Deleting…" : "Delete permanently"}</button>
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
