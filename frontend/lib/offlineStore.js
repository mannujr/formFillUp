const KEYS = {
  customers: "solar_offline_customers",
  drafts: "solar_offline_drafts",
  records: "solar_offline_records",
  documents: "solar_offline_documents",
  associates: "solar_offline_associates",
};

const DOCUMENT_DB = "solar_scrutiny_offline_files";
const DOCUMENT_STORE = "files";
const ACTIVE_DRAFT_KEY = "solar_offline_active_draft_id";

function readJson(key, fallback) {
  const saved = localStorage.getItem(key);
  if (saved === null) return fallback;
  try {
    return JSON.parse(saved);
  } catch {
    throw new Error(`Local data for "${key}" is unreadable. The browser data may be damaged; do not clear site data if you need to recover it.`);
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    if (error.name === "QuotaExceededError") {
      throw new Error("This browser is out of local storage space. Remove an unused saved document or free browser site storage, then try again.");
    }
    throw error;
  }
}

function openDocumentDb() {
  if (!("indexedDB" in window)) {
    return Promise.reject(new Error("This browser does not support local document storage."));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DOCUMENT_DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(DOCUMENT_STORE)) {
        request.result.createObjectStore(DOCUMENT_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("Could not open local document storage."));
  });
}

function storeFile(id, file) {
  return openDocumentDb().then((db) => new Promise((resolve, reject) => {
    const transaction = db.transaction(DOCUMENT_STORE, "readwrite");
    transaction.objectStore(DOCUMENT_STORE).put({ id, file });
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onerror = () => { db.close(); reject(new Error("Could not save this document in the browser.")); };
    transaction.onabort = () => { db.close(); reject(new Error("Saving this document was cancelled by the browser.")); };
  }));
}

function readFile(id) {
  return openDocumentDb().then((db) => new Promise((resolve, reject) => {
    const transaction = db.transaction(DOCUMENT_STORE, "readonly");
    const request = transaction.objectStore(DOCUMENT_STORE).get(id);
    request.onsuccess = () => {
      db.close();
      resolve(request.result?.file || null);
    };
    request.onerror = () => {
      db.close();
      reject(new Error("Could not load this document from the browser."));
    };
  }));
}

function removeFile(id) {
  return openDocumentDb().then((db) => new Promise((resolve, reject) => {
    const transaction = db.transaction(DOCUMENT_STORE, "readwrite");
    transaction.objectStore(DOCUMENT_STORE).delete(id);
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onerror = () => {
      db.close();
      reject(new Error("Could not remove this document from the browser."));
    };
  }));
}

export function createOfflineId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function getOfflineActiveDraftId() {
  let id = localStorage.getItem(ACTIVE_DRAFT_KEY);
  if (!id) {
    id = createOfflineId();
    localStorage.setItem(ACTIVE_DRAFT_KEY, id);
  }
  return id;
}

export function saveOfflineActiveDraftId(id) {
  localStorage.setItem(ACTIVE_DRAFT_KEY, id);
}

export function getOfflineCustomers() {
  return readJson(KEYS.customers, []);
}

export function saveOfflineCustomers(customers) {
  writeJson(KEYS.customers, customers);
}

export function getOfflineAssociates() {
  return readJson(KEYS.associates, []);
}

export function saveOfflineAssociates(associates) {
  writeJson(KEYS.associates, associates);
}

export function getOfflineDraft(customerId) {
  return readJson(KEYS.drafts, {})[customerId] || null;
}

export function saveOfflineDraft(customerId, values, metadata = {}) {
  const drafts = readJson(KEYS.drafts, {});
  drafts[customerId] = { ...drafts[customerId], ...metadata, values, updated_at: new Date().toISOString() };
  writeJson(KEYS.drafts, drafts);
}

export function deleteOfflineDraft(customerId) {
  const drafts = readJson(KEYS.drafts, {});
  delete drafts[customerId];
  writeJson(KEYS.drafts, drafts);
}

export function getOfflineRecords() {
  return readJson(KEYS.records, []);
}

export function saveOfflineRecord(record) {
  const records = getOfflineRecords();
  const index = records.findIndex((item) => item.id === record.id);
  if (index < 0) records.unshift(record);
  else records[index] = record;
  writeJson(KEYS.records, records);
}

export function getOfflineDocuments(customerId) {
  return readJson(KEYS.documents, []).filter((document) => document.customer_id === customerId);
}

export async function saveOfflineDocument(file, customerId, documentType) {
  const id = createOfflineId();
  const metadata = {
    id,
    customer_id: customerId,
    document_type: documentType,
    file_name: file.name,
    mime_type: file.type || "application/octet-stream",
    size: file.size,
    ocr_status: "manual review",
    created_at: new Date().toISOString(),
  };
  await storeFile(id, file);
  try {
    writeJson(KEYS.documents, [metadata, ...readJson(KEYS.documents, [])]);
  } catch (error) {
    await removeFile(id);
    throw error;
  }
  return metadata;
}

export function getOfflineDocumentFile(id) {
  return readFile(id);
}

export async function deleteOfflineDocument(id) {
  const documents = readJson(KEYS.documents, []);
  writeJson(KEYS.documents, documents.filter((document) => document.id !== id));
  await removeFile(id);
}

export async function deleteOfflineCustomer(customerId) {
  const customers = getOfflineCustomers();
  if (!customers.some((customer) => customer.id === customerId)) {
    throw new Error("Could not find this customer in local storage.");
  }

  const records = getOfflineRecords();
  const documents = readJson(KEYS.documents, []);
  const drafts = readJson(KEYS.drafts, {});
  const documentIds = documents
    .filter((document) => document.customer_id === customerId)
    .map((document) => document.id);

  if (documentIds.length) {
    const db = await openDocumentDb();
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(DOCUMENT_STORE, "readwrite");
      const store = transaction.objectStore(DOCUMENT_STORE);
      documentIds.forEach((id) => store.delete(id));
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onerror = () => { db.close(); reject(new Error("Could not remove this customer's local documents.")); };
      transaction.onabort = () => { db.close(); reject(new Error("Removing this customer's local documents was cancelled.")); };
    });
  }

  saveOfflineCustomers(customers.filter((customer) => customer.id !== customerId));
  writeJson(KEYS.records, records.filter((record) => record.customer_id !== customerId));
  writeJson(KEYS.documents, documents.filter((document) => document.customer_id !== customerId));
  delete drafts[customerId];
  writeJson(KEYS.drafts, drafts);
  if (localStorage.getItem(ACTIVE_DRAFT_KEY) === customerId) {
    localStorage.removeItem(ACTIVE_DRAFT_KEY);
  }
}
