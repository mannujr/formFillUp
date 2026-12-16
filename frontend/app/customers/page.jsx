"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ClipboardCheck, Eye, Pencil, Plus, Save, Search, Trash2, X } from "lucide-react";
import AppShell from "../../components/AppShell";
import { useConnectivityMode } from "../../components/ConnectivityMode";
import { api } from "../../lib/api";
import { createOfflineId, deleteOfflineCustomer, getOfflineCustomers, getOfflineRecords, saveOfflineCustomers } from "../../lib/offlineStore";

const emptyCustomer = {
  customer_reference: "",
  customer_name: "",
  address: "",
  district: "",
  pin_code: "",
  date_of_birth: "",
  latitude: "",
  longitude: "",
};

function customerForm(item = {}) {
  return {
    customer_reference: item.customer_reference || "",
    customer_name: item.customer_name || "",
    address: item.address || "",
    district: item.district || "",
    pin_code: item.pin_code || "",
    date_of_birth: item.date_of_birth ? String(item.date_of_birth).slice(0, 10) : "",
    latitude: item.latitude === null || item.latitude === undefined ? "" : String(item.latitude),
    longitude: item.longitude === null || item.longitude === undefined ? "" : String(item.longitude),
  };
}

function calculateAge(dateOfBirth) {
  if (!dateOfBirth) return null;
  const birthDate = new Date(`${String(dateOfBirth).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(birthDate.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  if (
    today.getMonth() < birthDate.getMonth()
    || (today.getMonth() === birthDate.getMonth() && today.getDate() < birthDate.getDate())
  ) age -= 1;
  return age >= 0 ? age : null;
}

export default function CustomersPage() {
  const router = useRouter();
  const { isOffline, ready } = useConnectivityMode();
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [associateFilter, setAssociateFilter] = useState("all");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [dialogMode, setDialogMode] = useState("");
  const [form, setForm] = useState(emptyCustomer);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [canDelete, setCanDelete] = useState(false);

  async function load(query = "") {
    if (isOffline) {
      try {
        const normalizedQuery = query.trim().toLowerCase();
        const recordsByCustomer = new Map();
        getOfflineRecords().forEach((record) => {
          if (!recordsByCustomer.has(record.customer_id)) recordsByCustomer.set(record.customer_id, record);
        });
        setItems(getOfflineCustomers()
          .map((item) => ({
            ...item,
            associate_name: recordsByCustomer.get(item.id)?.form_values?.associate_name || "",
          }))
          .filter((item) =>
            `${item.customer_reference} ${item.customer_name} ${item.district || ""} ${item.associate_name}`.toLowerCase().includes(normalizedQuery)
          ));
        setError("");
      } catch (err) { setError(err.message); }
      return;
    }
    try {
      const data = await api(`/api/customers?search=${encodeURIComponent(query)}&limit=50`);
      setItems(data.items);
      setError("");
    } catch (err) { setError(err.message); }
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

  async function createCustomer() {
    const reference = prompt("Customer reference");
    if (!reference) return;
    const name = prompt("Customer name");
    if (!name) return;
    if (isOffline) {
      try {
        const customers = getOfflineCustomers();
        if (customers.some((item) => item.customer_reference.toLowerCase() === reference.trim().toLowerCase())) {
          setError("A customer with this reference already exists in this browser.");
          return;
        }
        customers.unshift({
          id: createOfflineId(),
          customer_reference: reference.trim(),
          customer_name: name.trim(),
          district: "",
          pin_code: "",
          status: "Draft",
          created_at: new Date().toISOString(),
        });
        saveOfflineCustomers(customers);
        await load(search);
        setNotice("Customer added to this browser.");
        setError("");
      } catch (err) { setError(err.message); }
      return;
    }
    try {
      await api("/api/customers", { method: "POST", body: JSON.stringify({ customer_reference: reference.trim(), customer_name: name.trim() }) });
      await load(search);
      setNotice("Customer added.");
      setError("");
    } catch (err) { setError(err.message); }
  }

  function openCustomer(item, mode) {
    setSelectedCustomer(item);
    setForm(customerForm(item));
    setDialogMode(mode);
    setError("");
    setNotice("");
  }

  function closeCustomerDialog() {
    setSelectedCustomer(null);
    setDialogMode("");
    setForm(emptyCustomer);
  }

  async function saveCustomer(event) {
    event.preventDefault();
    if (!selectedCustomer) return;
    const customerReference = form.customer_reference.trim();
    const customerName = form.customer_name.trim();
    if (!customerReference || !customerName) {
      setError("Enter both a customer reference and customer name.");
      return;
    }

    const payload = {
      customer_reference: customerReference,
      customer_name: customerName,
      address: form.address.trim() || null,
      district: form.district.trim() || null,
      pin_code: form.pin_code.trim() || null,
      date_of_birth: form.date_of_birth || null,
      latitude: form.latitude === "" ? null : Number(form.latitude),
      longitude: form.longitude === "" ? null : Number(form.longitude),
    };
    if (
      (payload.latitude !== null && !Number.isFinite(payload.latitude))
      || (payload.longitude !== null && !Number.isFinite(payload.longitude))
    ) {
      setError("Latitude and longitude must be valid numbers.");
      return;
    }

    try {
      let updated;
      if (isOffline) {
        const customers = getOfflineCustomers();
        const duplicate = customers.find((item) =>
          item.id !== selectedCustomer.id
          && item.customer_reference.toLowerCase() === customerReference.toLowerCase()
        );
        if (duplicate) throw new Error("A customer with this reference already exists in this browser.");
        updated = {
          ...selectedCustomer,
          ...payload,
          age: calculateAge(payload.date_of_birth),
          updated_at: new Date().toISOString(),
        };
        saveOfflineCustomers(customers.map((item) => item.id === selectedCustomer.id ? updated : item));
      } else {
        updated = await api(`/api/customers/${encodeURIComponent(selectedCustomer.id)}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      }
      await load(search);
      const updatedCustomer = { ...updated, associate_name: selectedCustomer.associate_name || "" };
      setSelectedCustomer(updatedCustomer);
      setForm(customerForm(updatedCustomer));
      setDialogMode("view");
      setNotice(isOffline ? "Customer details updated locally." : "Customer details updated.");
      setError("");
    } catch (saveError) {
      setError(saveError.message || "Could not update this customer.");
    }
  }

  async function deleteCustomer() {
    if (!deleteTarget || deleting) return;
    if (!isOffline && !canDelete) {
      setError("Only an administrator can permanently delete customers.");
      return;
    }
    setDeleting(true);
    try {
      if (isOffline) {
        await deleteOfflineCustomer(deleteTarget.id);
      } else {
        await api(`/api/customers/${encodeURIComponent(deleteTarget.id)}`, { method: "DELETE" });
      }
      if (selectedCustomer?.id === deleteTarget.id) closeCustomerDialog();
      await load(search);
      setNotice(isOffline ? "Customer and its local records were deleted." : "Customer and its records were deleted.");
      setError("");
      setDeleteTarget(null);
    } catch (deleteError) {
      setError(deleteError.message || "Could not delete this customer.");
    } finally {
      setDeleting(false);
    }
  }

  function openForm(item) {
    router.push(`/scrutiny?customerId=${encodeURIComponent(item.id)}`);
  }

  const visibleItems = items.filter((item) =>
    (statusFilter === "all" || (item.status || "Draft") === statusFilter)
    && (associateFilter === "all" || (item.associate_name || "") === associateFilter)
  );
  const associateOptions = [...new Set(items.map((item) => item.associate_name).filter(Boolean))].sort();
  const statusOptions = [
    "Draft",
    "New Upload",
    "OCR Processing",
    "Review Required",
    "Documents Incomplete",
    "Mismatch Detected",
    "Ready for Approval",
    "Approved",
    "Rejected / Re-upload Required",
  ];

  return (
    <AppShell>
      <header className="flex min-h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-8">
        <div><h1 className="font-semibold">Customer Records</h1><p className="text-xs text-slate-500">{visibleItems.length} visible records</p></div>
        <button onClick={createCustomer} className="flex shrink-0 items-center rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white sm:px-4 sm:text-sm"><Plus size={16} className="mr-2" />New customer</button>
      </header>
      <div className="p-4 sm:p-8">
        {isOffline && <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">These records are stored only in this browser and are not sent to the server.</div>}
        {error && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
        <div className="mb-4 grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1fr)_12rem_14rem_auto]">
          <div className="flex min-w-0 items-center rounded-lg border border-slate-200 bg-white px-3">
            <Search size={17} className="text-slate-400" />
            <input value={search} onChange={(e) => {setSearch(e.target.value); load(e.target.value)}} placeholder="Search customers" aria-label="Search customers" className="w-full px-3 py-3 text-sm outline-none" />
          </div>
          <select aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
            <option value="all">All statuses</option>
            {statusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
          <select aria-label="Filter by associate" value={associateFilter} onChange={(event) => setAssociateFilter(event.target.value)} className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
            <option value="all">All associates</option>
            <option value="">Not assigned</option>
            {associateOptions.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <button type="button" onClick={() => { setSearch(""); setStatusFilter("all"); setAssociateFilter("all"); load(""); }} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 xl:w-auto">Clear filters</button>
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Associate</th><th className="px-5 py-3">Customer</th><th className="px-5 py-3">District</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Actions</th></tr></thead>
            <tbody>{visibleItems.map((item) => (
              <tr key={item.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                <td className="px-5 py-4 font-medium">{item.associate_name || "Not assigned"}</td>
                <td className="px-5 py-4">{item.customer_name}</td>
                <td className="px-5 py-4 text-slate-600">{item.district || "—"}</td>
                <td className="px-5 py-4"><span className="rounded-full bg-slate-100 px-2 py-1 text-xs">{item.status || "Draft"}</span></td>
                <td className="px-5 py-3">
                  <div className="flex justify-end gap-1">
                    <button type="button" aria-label={`Open form for ${item.customer_name}`} title="Open scrutiny form" onClick={() => openForm(item)} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"><ClipboardCheck size={15} /></button>
                    <button type="button" aria-label={`View ${item.customer_name}`} onClick={() => openCustomer(item, "view")} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"><Eye size={15} /></button>
                    <button type="button" aria-label={`Edit ${item.customer_name}`} onClick={() => openCustomer(item, "edit")} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"><Pencil size={15} /></button>
                    <button type="button" aria-label={`Delete ${item.customer_name}`} title={canDelete || isOffline ? "Delete customer" : "Only administrators can delete customers"} disabled={!canDelete && !isOffline} onClick={() => setDeleteTarget(item)} className="rounded-lg border border-red-200 p-2 text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 size={15} /></button>
                  </div>
                </td>
              </tr>
            ))}</tbody>
          </table>
          </div>
          {!visibleItems.length && <div className="p-10 text-center text-sm text-slate-500">{items.length ? "No customers match these filters." : isOffline ? "No local customers yet. Add one to start an offline scrutiny." : "No customer records found."}</div>}
        </div>
      </div>
      {selectedCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="customer-details-title" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-4 shadow-xl sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 id="customer-details-title" className="text-base font-semibold">{dialogMode === "edit" ? "Edit customer" : "Customer details"}</h2>
                <p className="mt-1 text-xs text-slate-500">Associate: {selectedCustomer.associate_name || "Not assigned"}</p>
              </div>
              <button type="button" aria-label="Close customer details" onClick={closeCustomerDialog} className="rounded p-1.5 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
            </div>
            {dialogMode === "view" ? (
              <>
                <dl className="grid gap-4 rounded-lg bg-slate-50 p-4 sm:grid-cols-2">
                  {[
                    ["Associate", selectedCustomer.associate_name || "Not assigned"],
                    ["Customer name", selectedCustomer.customer_name],
                    ["Address", selectedCustomer.address],
                    ["District", selectedCustomer.district],
                    ["PIN", selectedCustomer.pin_code],
                    ["Date of birth", selectedCustomer.date_of_birth ? String(selectedCustomer.date_of_birth).slice(0, 10) : ""],
                    ["Age", selectedCustomer.age],
                    ["Latitude", selectedCustomer.latitude],
                    ["Longitude", selectedCustomer.longitude],
                    ["Status", selectedCustomer.status],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-xs text-slate-500">{label}</dt>
                      <dd className="mt-1 break-words text-sm font-medium">{value === null || value === undefined || value === "" ? "—" : String(value)}</dd>
                    </div>
                  ))}
                </dl>
                {notice && <p role="status" className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
                <div className="mt-5 flex flex-wrap justify-end gap-2">
                  <button type="button" onClick={closeCustomerDialog} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Close</button>
                  <button type="button" onClick={() => openForm(selectedCustomer)} className="flex items-center rounded-lg border border-slate-300 px-4 py-2 text-sm"><ClipboardCheck size={15} className="mr-2" />Open form</button>
                  <button type="button" onClick={() => openCustomer(selectedCustomer, "edit")} className="flex items-center rounded-lg bg-slate-900 px-4 py-2 text-sm text-white"><Pencil size={15} className="mr-2" />Edit details</button>
                </div>
              </>
            ) : (
              <form onSubmit={saveCustomer}>
                <div className="grid gap-4 sm:grid-cols-2">
                  {[
                    ["Customer reference", "customer_reference", "text"],
                    ["Customer name", "customer_name", "text"],
                    ["Address", "address", "text"],
                    ["District", "district", "text"],
                    ["PIN", "pin_code", "text"],
                    ["Date of birth", "date_of_birth", "date"],
                    ["Latitude", "latitude", "number"],
                    ["Longitude", "longitude", "number"],
                  ].map(([label, name, type]) => (
                    <label key={name} className="block">
                      <span className="mb-1 block text-xs font-medium text-slate-600">{label}</span>
                      <input
                        type={type}
                        step={type === "number" ? "any" : undefined}
                        value={form[name]}
                        onChange={(event) => setForm((current) => ({ ...current, [name]: event.target.value }))}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                  ))}
                </div>
                {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
                <div className="mt-5 flex flex-wrap justify-end gap-2">
                  <button type="button" onClick={() => { setDialogMode("view"); setError(""); setForm(customerForm(selectedCustomer)); }} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
                  <button type="submit" className="flex items-center rounded-lg bg-slate-900 px-4 py-2 text-sm text-white"><Save size={15} className="mr-2" />Save changes</button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
      {deleteTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-4">
          <section role="alertdialog" aria-modal="true" aria-labelledby="delete-customer-title" className="w-full max-w-md rounded-xl bg-white p-4 shadow-xl sm:p-6">
            <h2 id="delete-customer-title" className="text-base font-semibold text-slate-900">Delete customer?</h2>
            <p className="mt-2 text-sm text-slate-600">
              This permanently removes <span className="font-semibold">{deleteTarget.customer_name}</span>, its scrutiny records, and uploaded documents.
              {isOffline ? " The deletion applies to this browser only." : ""}
            </p>
            {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" disabled={deleting} onClick={() => { setDeleteTarget(null); setError(""); }} className="rounded-lg border border-slate-300 px-4 py-2 text-sm disabled:opacity-50">Cancel</button>
              <button type="button" disabled={deleting} onClick={deleteCustomer} className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50">{deleting ? "Deleting…" : "Delete permanently"}</button>
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
