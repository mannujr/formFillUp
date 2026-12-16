"use client";

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, CheckCircle2, ChevronLeft, ChevronRight, Copy, Flag, Printer, Trash2, Upload, Plus, X, ZoomIn, ZoomOut, RotateCcw } from "lucide-react";
import AppShell from "../../components/AppShell";
import PrintableScrutinyForm from "../../components/PrintableScrutinyForm";
import { useConnectivityMode } from "../../components/ConnectivityMode";
import { api, apiBlob } from "../../lib/api";
import { documentTypes, getDocumentDisplayName, getDocumentTypeLabel } from "../../lib/documentLabels";
import { getAutomaticVerificationFlags, getMismatchedNameFields, normalizePersonName } from "../../lib/automaticVerification.mjs";
import { isManualFormComplete, wasManualFormStatusSet } from "../../lib/manualFormStatus.mjs";
import { getAdjacentImage, getImageDocuments } from "../../lib/documentNavigation.mjs";
import {
  extractAddressArea,
  getElectricityCategoryOption,
  normalizeGmailAddress,
  preserveEnteredAddress,
} from "../../lib/formInputNormalization.mjs";
import {
  createOfflineId,
  deleteOfflineDocument,
  getOfflineActiveDraftId,
  getOfflineDocumentFile,
  getOfflineDocuments,
  getOfflineDraft,
  getOfflineCustomers,
  getOfflineAssociates,
  getOfflineRecords,
  deleteOfflineDraft,
  saveOfflineDocument,
  saveOfflineActiveDraftId,
  saveOfflineCustomers,
  saveOfflineDraft,
  saveOfflineRecord,
} from "../../lib/offlineStore";

const fieldGroups = [
  {
    title: "Form tracking",
    fields: [
      ["Serial No.", "serial_no"],
      ["Page No.", "page_no"],
      ["Date", "form_date", "date"],
    ],
  },
  {
    title: "Application and consumer details",
    fields: [
      ["Associate Name", "associate_name", "associate"],
      ["Associate Mobile", "associate_mobile_number", "tel"],
      ["Consumer Name (from Aadhaar)", "customer_name", "readonly"],
      ["Consumer Mobile No.", "mobile_number", "tel"],
      ["Aadhaar Name", "aadhaar_name"],
      ["Aadhaar Number", "aadhaar_number", "password"],
      ["Aadhaar Mobile", "aadhaar_mobile_number", "tel"],
      ["Date of Birth", "date_of_birth", "date"],
      ["Age", "age", "readonly"],
      ["Mail ID", "email", "email"],
      ["PAN", "pan_number"],
    ],
  },
  {
    title: "Electricity details",
    fields: [
      ["Electricity Category", "electricity_category", "select", ["Domestic", "Commercial"]],
      ["Electricity Bill Name", "electricity_bill_name"],
      ["Consumer Number", "consumer_number"],
      ["Electricity Bill Mobile", "electricity_mobile_number", "tel"],
    ],
  },
  {
    title: "Bank details",
    fields: [
      ["Passbook Name", "passbook_name"],
      ["A/C No.", "bank_account_number"],
      ["IFSC Code", "ifsc_code", "ifsc"],
      ["Branch", "bank_branch"],
      ["Bank Name", "bank_name"],
    ],
  },
  {
    title: "Land record details",
    fields: [
      ["Land Owner Name", "land_owner_name"],
      ["Khata / Khatian Number", "khata_number"],
      ["Plot / Survey Number", "plot_number"],
      ["Land Record Number", "land_record_number"],
      ["Village", "village"],
    ],
  },
  {
    title: "GPS location and address",
    fields: [
      ["GPS Latitude", "latitude", "number"],
      ["GPS Longitude", "longitude", "number"],
      ["Address At", "address_at"],
      ["PO", "post_office"],
      ["Gram Panchayat", "gram_panchayat"],
      ["Sub Division / Postal Region", "sub_division"],
      ["Block", "block"],
      ["District", "district"],
      ["PIN", "pin_code", "pin"],
      ["Nearest Village (up to 4)", "nearest_villages", "textarea"],
    ],
  },
  {
    title: "Occupation and quotation",
    fields: [
      ["Occupation", "occupation", "select", ["Self-employed", "Salaried", "Farmer", "Business", "Other"]],
      ["Loan / Cash", "loan_cash", "select", ["Loan", "Cash", "Other"]],
      ["KWH (default 3)", "kwh", "number"],
      ["Company", "company"],
      ["Quotation Amount", "quotation_amount", "number"],
    ],
  },
  {
    title: "Co-applicant",
    fields: [
      ["Aadhaar Name", "co_applicant_aadhaar_name"],
      ["Aadhaar Number", "co_applicant_aadhaar_number"],
      ["Mobile", "co_applicant_mobile_number", "tel"],
      ["Date of Birth", "co_applicant_date_of_birth", "date"],
      ["Relation", "co_applicant_relation"],
      ["Aadhaar Received", "co_applicant_aadhaar_received", "select", ["Yes", "No", "Pending"]],
      ["PAN Received", "co_applicant_pan_received", "select", ["Yes", "No", "Pending"]],
      ["Passbook Received", "co_applicant_passbook_received", "select", ["Yes", "No", "Pending"]],
      ["Electricity Bill Received", "co_applicant_bill_received", "select", ["Yes", "No", "Pending"]],
    ],
  },
  {
    title: "Notes and signatures",
    fields: [
      ["Note", "note", "textarea"],
      ["Login Staff Signature", "login_staff_signature", "signature"],
      ["Signature of Assistant", "assistant_signature", "signature"],
    ],
  },
  {
    title: "Document availability",
    fields: [
      ["Aadhaar", "aadhaar_document_status", "documentStatus"],
      ["PAN", "pan_document_status", "documentStatus"],
      ["Electricity bill", "electricity_bill_document_status", "documentStatus"],
      ["Passbook", "passbook_document_status", "documentStatus"],
      ["Land records", "land_records_document_status", "documentStatus"],
      ["GPS coordinates", "gps_coordinates_document_status", "documentStatus"],
    ],
  },
];

const fields = [...fieldGroups.flatMap((group) => group.fields), ["Co-applicant Required", "co_applicant_required"]];
const ignoredOCRFormFields = new Set(["pan_name", "bank_account_holder"]);

const ocrDocumentTypes = [
  ["aadhaar", "Aadhaar"],
  ["pan", "PAN"],
  ["electricity_bill", "Electricity bill"],
  ["bank_passbook", "Bank passbook"],
  ["land_record", "Land record"],
  ["unknown", "Unknown"],
];

function maskAadhaarNumbers(text) {
  return String(text || "").replace(
    /(?<!\d)\d{4}[\s-]?\d{4}[\s-]?(\d{4})(?!\d)/g,
    "XXXX XXXX $1",
  );
}

const verificationRules = [
  {
    id: "master_source",
    label: "Master Source Rule",
    action: "Use Aadhaar as the single source of truth for name, address, and date of birth.",
    noteTemplate: "Verified against Aadhaar",
    defaultStatus: "verified",
  },
  {
    id: "name_spelling",
    label: "Minor Name Spelling / Prefix Difference",
    action: "Write the exact document spelling in pencil on the form and log a note.",
    noteTemplate: "Name mismatch on [Doc Name]",
    defaultStatus: "flagged",
  },
  {
    id: "bill_name",
    label: "Completely Different Name on Bill",
    action: "Write the bill name in pencil and flag for owner change.",
    noteTemplate: "Owner change required on Electricity Bill",
    defaultStatus: "flagged",
  },
  {
    id: "mobile_number",
    label: "Missing / Unverified Mobile Number",
    action: "Check UIDAI or the bill and flag if the number is incomplete.",
    noteTemplate: "Customer number is missing",
    defaultStatus: "flagged",
  },
  {
    id: "electricity_category",
    label: "Electricity Category Check",
    action: "Confirm the domestic / eligible tariff category (for example, LT-DOM).",
    noteTemplate: (values) => `Elect category verified: ${values.electricity_category || "[Category]"}`,
    defaultStatus: "verified",
  },
  {
    id: "senior_citizen",
    label: "Senior Citizen Rule (Age > 65)",
    action: "Require co-applicant Aadhaar, PAN, passbook, and electricity bill.",
    noteTemplate: "Consumer age above 65 - Co-applicant details and documents required",
    defaultStatus: "flagged",
  },
  {
    id: "gps_location",
    label: "GPS Location Stamp",
    action: "Record the exact latitude and longitude from the field associate's GPS Map Camera photo.",
    noteTemplate: "GPS coordinates verified",
    defaultStatus: "verified",
  },
];

function customerFormValues(customer, savedValues = {}) {
  const today = new Date();
  const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const age = calculateAge(savedValues.date_of_birth);
  const statusWasManuallySet = wasManualFormStatusSet(savedValues);
  const values = {
    ...Object.fromEntries(fields.map(([, name]) => [name, ""])),
    ...Object.fromEntries(verificationRules.flatMap((rule) => [
      [`verification_${rule.id}`, ""],
      [`verification_note_${rule.id}`, ""],
    ])),
    manual_status_go_to_login: "No",
    manual_status_user_set: false,
    district: customer?.district || "",
    pin_code: customer?.pin_code || "",
    form_date: localDate,
    occupation: "Self-employed",
    loan_cash: "Loan",
    kwh: "3",
    ...savedValues,
    aadhaar_document_status: savedValues.aadhaar_document_status === "received" ? "received" : "missing",
    pan_document_status: savedValues.pan_document_status === "received" ? "received" : "missing",
    electricity_bill_document_status: savedValues.electricity_bill_document_status === "received" ? "received" : "missing",
    passbook_document_status: savedValues.passbook_document_status === "received" ? "received" : "missing",
    land_records_document_status: savedValues.land_records_document_status === "received" ? "received" : "missing",
    gps_coordinates_document_status: savedValues.gps_coordinates_document_status === "received" ? "received" : "missing",
    customer_name: savedValues.aadhaar_name || savedValues.customer_name || customer?.customer_name || "",
    kwh: savedValues.kwh || "3",
    age: age === null ? "" : String(age),
    co_applicant_required: age !== null && age > 65 ? "Yes" : "No",
    verification_senior_citizen: age !== null && age > 65 ? savedValues.verification_senior_citizen || "flagged" : savedValues.verification_senior_citizen || "",
    verification_note_senior_citizen: age !== null && age > 65
      ? savedValues.verification_note_senior_citizen || "Consumer age above 65 - Co-applicant details and documents required"
      : savedValues.verification_note_senior_citizen || "",
    address_at: savedValues.address_at || savedValues.installation_address || "",
  };
  delete values.manual_status_docs_missing;
  values.manual_status_user_set = statusWasManuallySet;
  if (statusWasManuallySet) {
    values.manual_status_go_to_login = savedValues.manual_status_go_to_login === "Yes" ? "Yes" : "No";
  } else {
    values.manual_status_go_to_login = isManualFormComplete(values, fieldGroups) ? "Yes" : "No";
  }
  return values;
}

function calculateAge(dateOfBirth) {
  if (!dateOfBirth) return null;
  const birthDate = new Date(`${dateOfBirth}T00:00:00`);
  if (Number.isNaN(birthDate.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  if (
    today.getMonth() < birthDate.getMonth()
    || (today.getMonth() === birthDate.getMonth() && today.getDate() < birthDate.getDate())
  ) age -= 1;
  return age >= 0 ? age : null;
}

export default function ScrutinyPage() {
  const router = useRouter();
  const { isOffline, ready } = useConnectivityMode();
  const [customerId, setCustomerId] = useState("");
  const [localDraftId, setLocalDraftId] = useState("");
  const [recordId, setRecordId] = useState("");
  const [customer, setCustomer] = useState({ customer_name: "" });
  const [documents, setDocuments] = useState([]);
  const [signaturePreviewUrls, setSignaturePreviewUrls] = useState({});
  const [signaturePreviewError, setSignaturePreviewError] = useState("");
  const [associates, setAssociates] = useState([]);
  const [associateSelection, setAssociateSelection] = useState("manual");
  const [postalOffices, setPostalOffices] = useState([]);
  const [ifscLoading, setIfscLoading] = useState(false);
  const [postalLoading, setPostalLoading] = useState(false);
  const [geocodeLoading, setGeocodeLoading] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [lookupNotice, setLookupNotice] = useState("");
  const [geocodeError, setGeocodeError] = useState("");
  const [geocodeNotice, setGeocodeNotice] = useState("");
  const [selectedDocument, setSelectedDocument] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewZoom, setPreviewZoom] = useState(100);
  const [documentType, setDocumentType] = useState("aadhaar");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState([]);
  const [manualOCRType, setManualOCRType] = useState("auto");
  const [ocrReviewValues, setOcrReviewValues] = useState({});
  const [acceptedOCRFields, setAcceptedOCRFields] = useState({});
  const [rejectedOCRFields, setRejectedOCRFields] = useState({});
  const [showAadhaarNumber, setShowAadhaarNumber] = useState(false);
  const [formValues, setFormValues] = useState(customerFormValues(null));
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saveConfirmation, setSaveConfirmation] = useState("");
  const [needsRecordSave, setNeedsRecordSave] = useState(false);
  const [draftSavedLocally, setDraftSavedLocally] = useState(false);
  const [showNewFormConfirmation, setShowNewFormConfirmation] = useState(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState("");
  const [pdfGenerating, setPdfGenerating] = useState(false);
  const [workspaceMode, setWorkspaceMode] = useState(null);
  const loginStaffSignatureId = formValues.login_staff_signature?.id || "";
  const assistantSignatureId = formValues.assistant_signature?.id || "";

  useEffect(() => {
    if (!ready) return;
    if (!isOffline && !localStorage.getItem("solar_token")) { router.push("/login"); return; }
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const requestedCustomerId = params.get("customerId") || "";
    const requestedRecordId = params.get("recordId") || "";
    setWorkspaceMode(null);
    setDocuments([]);
    setSelectedDocument(null);
    setPreviewUrl("");
    setError("");
    setNotice("");
    setLookupError("");
    setLookupNotice("");
    setGeocodeError("");
    setGeocodeNotice("");

    let savedAssociates = [];
    try {
      savedAssociates = getOfflineAssociates();
      setAssociates(savedAssociates);
    } catch (err) {
      setError(err.message);
      setAssociates([]);
    }

    if (isOffline) {
      try {
        const targetId = requestedCustomerId || getOfflineActiveDraftId();
        const selectedCustomer = getOfflineCustomers().find((item) => item.id === targetId);
        if (requestedCustomerId && !selectedCustomer) throw new Error("Could not find this customer in local storage.");
        const records = getOfflineRecords();
        const record = records.find((item) =>
          item.customer_id === targetId && (!requestedRecordId || item.id === requestedRecordId)
        );
        if (requestedRecordId && !record) throw new Error("Could not find this saved scrutiny record in local storage.");
        const draft = getOfflineDraft(targetId);
        const draftIsNewer = Boolean(draft && (!record?.updated_at || Date.parse(draft.updated_at) > Date.parse(record.updated_at)));
        const values = customerFormValues(selectedCustomer, draftIsNewer ? draft.values : record?.form_values || draft?.values);
        setCustomerId(targetId);
        setLocalDraftId(targetId);
        setRecordId(record?.id || "");
        setNeedsRecordSave(draftIsNewer);
        setDraftSavedLocally(Boolean(draft));
        setCustomer({ id: targetId, ...selectedCustomer, ...values });
        setFormValues(values);
        const selectedAssociate = savedAssociates.find((associate) =>
          associate.name === values.associate_name && associate.mobile_number === values.associate_mobile_number
        );
        setAssociateSelection(selectedAssociate?.id || "manual");
        setDocuments(getOfflineDocuments(targetId));
        setWorkspaceMode("offline");
      } catch (err) {
        if (!cancelled) {
          setError(err.message);
          setWorkspaceMode("offline");
        }
      }
      return;
    }

    async function initializeOnlineForm() {
      try {
        if (requestedCustomerId) {
          const selectedCustomer = await api(`/api/customers/${encodeURIComponent(requestedCustomerId)}`);
          const record = requestedRecordId
            ? await api(`/api/scrutiny/${encodeURIComponent(requestedRecordId)}`)
            : await api(`/api/customers/${encodeURIComponent(requestedCustomerId)}/scrutiny`);
          if (record && record.customer_id !== selectedCustomer.id) {
            throw new Error("This scrutiny record does not belong to the selected customer.");
          }
          const documentsForCustomer = await api(`/api/customers/${encodeURIComponent(requestedCustomerId)}/documents`);
          if (cancelled) return;
          const draft = getOfflineDraft(selectedCustomer.id);
          const draftIsNewer = Boolean(draft && (!record?.updated_at || Date.parse(draft.updated_at) > Date.parse(record.updated_at)));
          const values = customerFormValues(selectedCustomer, draftIsNewer ? draft.values : record?.form_values || {});
          setCustomerId(selectedCustomer.id);
          setLocalDraftId(selectedCustomer.id);
          setRecordId(record?.id || "");
          setNeedsRecordSave(draftIsNewer);
          setDraftSavedLocally(Boolean(draft));
          setCustomer(selectedCustomer);
          setFormValues(values);
          setAssociateSelection("manual");
          setDocuments(documentsForCustomer);
        } else {
          const draftId = getOfflineActiveDraftId();
          const draft = getOfflineDraft(draftId);
          const draftCustomer = draft?.customer_id
            ? await api(`/api/customers/${encodeURIComponent(draft.customer_id)}`)
            : null;
          const record = draftCustomer
            ? await api(`/api/customers/${encodeURIComponent(draftCustomer.id)}/scrutiny`)
            : null;
          const documentsForCustomer = draftCustomer
            ? await api(`/api/customers/${encodeURIComponent(draftCustomer.id)}/documents`)
            : [];
          if (cancelled) return;
          const draftIsNewer = Boolean(draft && (!record?.updated_at || Date.parse(draft.updated_at) > Date.parse(record.updated_at)));
          const values = customerFormValues(draftCustomer, draftIsNewer ? draft.values : record?.form_values || draft?.values);
          setCustomerId(draftCustomer?.id || "");
          setLocalDraftId(draftId);
          setRecordId(record?.id || "");
          setNeedsRecordSave(draftIsNewer);
          setDraftSavedLocally(Boolean(draft));
          setCustomer(draftCustomer || { id: draftId, customer_name: "" });
          setFormValues(values);
          setDocuments(documentsForCustomer);
          setAssociateSelection("manual");
        }
        if (!cancelled) setWorkspaceMode("online");
      } catch (err) {
        if (!cancelled) {
          setError(err.message);
          setWorkspaceMode("online");
        }
      }
    }

    initializeOnlineForm();
    return () => { cancelled = true; };
  }, [isOffline, ready, router]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  useEffect(() => () => {
    if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
  }, [pdfPreviewUrl]);

  useEffect(() => {
    let cancelled = false;
    const objectUrls = [];
    const signatures = [
      ["login_staff_signature", "Login Staff Signature", loginStaffSignatureId],
      ["assistant_signature", "Signature of Assistant", assistantSignatureId],
    ].filter(([, , id]) => id);
    setSignaturePreviewUrls({});
    setSignaturePreviewError("");

    async function loadSignaturePreviews() {
      const results = await Promise.all(signatures.map(async ([fieldName, label, id]) => {
        try {
          const file = isOffline
            ? await getOfflineDocumentFile(id)
            : await apiBlob(`/api/documents/${encodeURIComponent(id)}/download`);
          if (!file) throw new Error("The stored file is unavailable.");
          if (!file.type?.startsWith("image/")) throw new Error("The stored file is not an image.");
          const url = URL.createObjectURL(file);
          objectUrls.push(url);
          return { fieldName, label, url };
        } catch (error) {
          return { fieldName, label, error: error.message || "Could not load the saved signature." };
        }
      }));

      if (cancelled) {
        objectUrls.forEach((url) => URL.revokeObjectURL(url));
        return;
      }

      setSignaturePreviewUrls(Object.fromEntries(
        results.filter((result) => result.url).map(({ fieldName, url }) => [fieldName, url]),
      ));
      setSignaturePreviewError(results
        .filter((result) => result.error)
        .map(({ label, error }) => `Could not load ${label}: ${error}`)
        .join(" "));
    }

    void loadSignaturePreviews();
    return () => {
      cancelled = true;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [isOffline, loginStaffSignatureId, assistantSignatureId]);

  useEffect(() => {
    const extracted = selectedDocument?.extracted_data?.fields || {};
    setOcrReviewValues(Object.fromEntries(
      Object.entries(extracted).map(([name, field]) => [name, field.value || ""]),
    ));
    setAcceptedOCRFields({});
    setRejectedOCRFields({});
    setManualOCRType("auto");
  }, [selectedDocument?.id, selectedDocument?.extracted_data]);

  async function ensureOnlineCustomer() {
    const name = formValues.aadhaar_name.trim();
    if (!name) {
      throw new Error("Enter the name exactly as shown on Aadhaar before uploading or saving online.");
    }
    if (customerId) return customerId;

    try {
      const reference = `FORM-${Date.now()}`;
      const result = await api(`/api/customers?search=${encodeURIComponent(reference)}&limit=50`);
      const existing = result.items.find((item) => item.customer_reference.trim().toLowerCase() === reference.toLowerCase());
      const selected = existing || await api("/api/customers", {
        method: "POST",
        body: JSON.stringify({
          customer_reference: reference,
          customer_name: name,
          address: formValues.address_at || null,
          district: formValues.district || null,
          pin_code: formValues.pin_code || null,
        }),
      });
      if (localDraftId) saveOfflineDraft(localDraftId, formValues, { customer_id: selected.id });
      setCustomerId(selected.id);
      setCustomer(selected);
      return selected.id;
    } catch (err) {
      throw new Error(err.message || "Could not create or load the customer.");
    }
  }

  function updateFields(changes) {
    setSaveConfirmation("");
    const updatedValues = { ...formValues, ...changes };
    if (updatedValues.manual_status_user_set !== true) {
      updatedValues.manual_status_go_to_login = isManualFormComplete(updatedValues, fieldGroups) ? "Yes" : "No";
    }
    const customerChanges = { ...changes };
    if (Object.prototype.hasOwnProperty.call(changes, "aadhaar_name")) {
      updatedValues.customer_name = changes.aadhaar_name;
      customerChanges.customer_name = changes.aadhaar_name;
    }
    setFormValues(updatedValues);
    setCustomer((current) => ({ ...current, ...customerChanges }));
    setNeedsRecordSave(true);
    if (localDraftId) {
      try {
        saveOfflineDraft(localDraftId, updatedValues);
        setDraftSavedLocally(true);
        setError("");
      } catch (err) {
        setDraftSavedLocally(false);
        setError(err.message);
      }
    }
  }

  function updateField(name, value) {
    const source = formValues._ocr_sources?.[name];
    const manualChanges = { [name]: value };
    if (source) {
      manualChanges._ocr_sources = {
        ...formValues._ocr_sources,
        [name]: { ...source, approved_value: value, manually_edited: true },
      };
    }
    if (name === "ifsc_code") {
      updateFields({ ...manualChanges, bank_name: "", bank_branch: "" });
      setLookupError("");
      setLookupNotice("");
      return;
    }
    if (name === "date_of_birth") {
      const age = calculateAge(value);
      updateFields({
        ...manualChanges,
        age: age === null ? "" : String(age),
        co_applicant_required: age !== null && age > 65 ? "Yes" : "No",
        verification_senior_citizen: age !== null && age > 65 ? "flagged" : "",
        verification_note_senior_citizen: age !== null && age > 65
          ? "Consumer age above 65 - Co-applicant details and documents required"
          : "",
      });
      return;
    }
    updateFields({ [name]: value });
  }

  function selectAssociate(value) {
    setAssociateSelection(value);
    const selected = associates.find((associate) => associate.id === value);
    if (selected) {
      updateFields({ associate_name: selected.name, associate_mobile_number: selected.mobile_number });
    } else if (value === "manual") {
      updateFields({ associate_name: "", associate_mobile_number: "" });
    }
  }

  async function lookupIFSC() {
    const code = formValues.ifsc_code.trim().toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(code)) {
      setLookupError("Enter a valid 11-character IFSC code first.");
      return;
    }
    setIfscLoading(true);
    setLookupError("");
    setLookupNotice("");
    try {
      const response = await fetch(`https://ifsc.razorpay.com/${encodeURIComponent(code)}`);
      if (!response.ok) throw new Error("No bank branch was found for this IFSC code.");
      const branch = await response.json();
      const branchName = String(branch.BRANCH || branch.BRANCH_NAME || "").trim();
      const bankName = [branch.BANK, branch.BANK_NAME, branch.BANKNAME]
        .map((value) => String(value || "").trim())
        .find((value) => value && value.toLowerCase() !== branchName.toLowerCase());
      if (!bankName || !branchName) {
        throw new Error("The IFSC directory did not return distinct bank and branch names. Verify the IFSC code before entering the bank name.");
      }
      updateFields({ bank_name: bankName, bank_branch: branchName });
      setLookupNotice("Bank and branch filled from the IFSC directory.");
    } catch (err) {
      setLookupError(err.message || "Could not look up this IFSC code.");
    } finally {
      setIfscLoading(false);
    }
  }

  async function lookupPostalDetails() {
    const pin = formValues.pin_code.trim();
    if (!/^\d{6}$/.test(pin)) {
      setLookupError("Enter a valid 6-digit PIN code first.");
      return;
    }
    setPostalLoading(true);
    setLookupError("");
    setLookupNotice("");
    try {
      const response = await fetch(`https://api.postalpincode.in/pincode/${encodeURIComponent(pin)}`);
      if (!response.ok) throw new Error("Could not reach the postal PIN directory.");
      const result = await response.json();
      const offices = result[0]?.Status === "Success" ? result[0].PostOffice || [] : [];
      if (!offices.length) throw new Error("No post offices were found for this PIN code.");
      setPostalOffices(offices);
      if (offices.length === 1) {
        const office = offices[0];
        updateFields({
          post_office: office.Name || "",
          block: office.Block || "",
          district: office.District || "",
          sub_division: office.Region || "",
          pin_code: office.Pincode || pin,
        });
        setLookupNotice("Postal details filled. The directory's Region is shown as postal region, not a verified administrative subdivision. Gram Panchayat and nearby villages must be entered manually.");
      } else {
        setLookupNotice("Select the matching post office below to fill available block, district, and postal region. Gram Panchayat and nearby villages must be entered manually.");
      }
    } catch (err) {
      setLookupError(err.message || "Could not look up this PIN code.");
    } finally {
      setPostalLoading(false);
    }
  }

  function selectPostalOffice(name) {
    const office = postalOffices.find((item) => item.Name === name);
    if (!office) {
      updateField("post_office", name);
      return;
    }
    updateFields({
      post_office: office.Name || "",
      block: office.Block || "",
      district: office.District || "",
      sub_division: office.Region || "",
      pin_code: office.Pincode || formValues.pin_code,
    });
  }

  async function lookupAddressFromCoordinates() {
    const rawLatitude = String(formValues.latitude ?? "").trim();
    const rawLongitude = String(formValues.longitude ?? "").trim();
    const latitude = Number(rawLatitude);
    const longitude = Number(rawLongitude);
    if (
      !rawLatitude
      || !rawLongitude
      || !Number.isFinite(latitude)
      || !Number.isFinite(longitude)
      || latitude < -90
      || latitude > 90
      || longitude < -180
      || longitude > 180
    ) {
      setGeocodeError("Enter valid GPS latitude and longitude before fetching address details.");
      return;
    }

    setGeocodeLoading(true);
    setGeocodeError("");
    setGeocodeNotice("");
    setPostalOffices([]);
    try {
      const params = new URLSearchParams({ lat: String(latitude), lon: String(longitude) });
      const response = await fetch(`/api/location/reverse-geocode?${params.toString()}`);
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.detail || "Could not look up this location.");
      const fields = { ...(result.fields || {}) };
      if (!Object.keys(fields).length) {
        throw new Error("Bhuvan returned no address details for these coordinates.");
      }
      const addressAt = preserveEnteredAddress(formValues.address_at, fields.address_at);
      if (addressAt) fields.address_at = addressAt;
      else delete fields.address_at;
      const nearestVillages = Array.isArray(result.nearest_villages)
        ? result.nearest_villages.filter((village) => typeof village === "string" && village.trim()).slice(0, 4)
        : result.village ? [result.village] : [];
      if (!String(formValues.nearest_villages || "").trim() && nearestVillages.length) {
        fields.nearest_villages = nearestVillages.join("\n");
      }

      let postalSelectionRequired = false;
      let postalLookupError = "";
      if (/^\d{6}$/.test(fields.pin_code || "")) {
        try {
          const postalResponse = await fetch(`https://api.postalpincode.in/pincode/${encodeURIComponent(fields.pin_code)}`);
          if (!postalResponse.ok) throw new Error("The postal directory could not be reached.");
          const postalResult = await postalResponse.json();
          const offices = postalResult[0]?.Status === "Success" ? postalResult[0].PostOffice || [] : [];
          setPostalOffices(offices);
          if (offices.length === 1) {
            const office = offices[0];
            const postalFields = {
              post_office: office.Name || "",
              block: office.Block || "",
              sub_division: office.Region || "",
              district: office.District || "",
              pin_code: office.Pincode || fields.pin_code,
            };
            Object.entries(postalFields).forEach(([name, value]) => {
              if (!fields[name] && value) fields[name] = value;
            });
          } else if (offices.length > 1) {
            postalSelectionRequired = true;
          }
        } catch (err) {
          postalLookupError = err.message || "Postal details could not be looked up.";
        }
      }

      updateFields(fields);
      const missingFields = (result.missing_fields || []).filter((label) => {
        const fieldByLabel = {
          "Address At": "address_at",
          PO: "post_office",
          "Gram Panchayat": "gram_panchayat",
          "Sub Division / Postal Region": "sub_division",
          Block: "block",
          District: "district",
          PIN: "pin_code",
        };
        return !fields[fieldByLabel[label]];
      });
      const notices = [];
      if (postalSelectionRequired) notices.push("Select the matching post office to fill PO and postal details.");
      if (missingFields.length) notices.push(`Not available: ${missingFields.join(", ")}.`);
      if (postalLookupError) notices.push(postalLookupError);
      notices.push("Verify the returned values against the source documents before saving.");
      const villageMessage = result.village ? `Bhuvan matched village ${result.village}.` : "Bhuvan returned a village match.";
      if (nearestVillages.length) {
        notices.push(`Village suggestions: ${nearestVillages.length} of up to 4 returned; verify and enter any remaining villages manually.`);
      }
      const headquarters = [
        result.taluk_headquarters && `Taluk HQ: ${result.taluk_headquarters}`,
        result.district_headquarters && `District HQ: ${result.district_headquarters}`,
      ].filter(Boolean);
      setGeocodeNotice(`${villageMessage} ${headquarters.join(" · ")} ${notices.join(" ")}`.trim());
    } catch (err) {
      setGeocodeError(err.message || "Could not fetch address details for these coordinates.");
    } finally {
      setGeocodeLoading(false);
    }
  }

  function updateVerificationStatus(rule, status) {
    const noteField = `verification_note_${rule.id}`;
    const statusField = `verification_${rule.id}`;
    const template = typeof rule.noteTemplate === "function"
      ? rule.noteTemplate(formValues)
      : rule.noteTemplate;
    updateFields({
      [statusField]: status,
      [noteField]: status
        ? formValues[noteField] || (status === rule.defaultStatus ? template : "")
        : "",
    });
  }

  function getVerificationNotes(values = formValues) {
    const automaticNotes = getAutomaticVerificationFlags(values)
      .map((flag) => `${flag.label} (Flagged): ${flag.note}`);
    const manualNotes = verificationRules
      .filter((rule) => values[`verification_${rule.id}`])
      .map((rule) => {
        const status = values[`verification_${rule.id}`] === "flagged" ? "Flagged" : "Verified";
        const note = values[`verification_note_${rule.id}`] || rule.action;
        return `${rule.label} (${status}): ${note}`;
      });
    return [...automaticNotes, ...manualNotes];
  }

  async function upload(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const files = Array.from(formElement.elements.file?.files || []);
    if (!files.length) { setError("Choose one or more JPG, PNG, or PDF documents."); return; }
    const invalidFile = files.find((file) =>
      file.size > 20 * 1024 * 1024 || !/\.(jpe?g|png|pdf)$/i.test(file.name)
    );
    if (invalidFile) {
      setError(invalidFile.size > 20 * 1024 * 1024
        ? `${invalidFile.name} exceeds the 20 MB per-file limit.`
        : `${invalidFile.name} is not a supported JPG, PNG, or PDF file.`);
      return;
    }
    if (isOffline && !customerId) { setError("The local form is still starting. Try again in a moment."); return; }

    setUploading(true);
    setError("");
    setNotice("");
    setUploadProgress(files.map((file) => ({ name: file.name, status: "Queued" })));
    const completed = [];
    const failures = [];
    let onlineCustomerId = "";
    if (!isOffline) {
      try {
        onlineCustomerId = await ensureOnlineCustomer();
      } catch (err) {
        setError(err.message || "Could not prepare the customer record for uploads.");
        setUploading(false);
        return;
      }
    }

    for (const [index, file] of files.entries()) {
      let uploadedDocument = null;
      setUploadProgress((items) => items.map((item, itemIndex) =>
        itemIndex === index ? { ...item, status: isOffline ? "Saving locally" : "Uploading" } : item
      ));
      try {
        if (isOffline) {
          uploadedDocument = await saveOfflineDocument(file, customerId, documentType);
          completed.push(uploadedDocument);
          setDocuments((items) => [uploadedDocument, ...items]);
          setUploadProgress((items) => items.map((item, itemIndex) =>
            itemIndex === index ? { ...item, status: "Saved locally" } : item
          ));
          continue;
        }

        const form = new FormData();
        form.append("file", file);
        uploadedDocument = await api(
          `/api/documents/upload?customer_id=${encodeURIComponent(onlineCustomerId)}&document_type=${encodeURIComponent(documentType)}`,
          { method: "POST", body: form },
        );
        setDocuments((items) => [uploadedDocument, ...items]);
        setUploadProgress((items) => items.map((item, itemIndex) =>
          itemIndex === index ? { ...item, status: "Running OCR" } : item
        ));
        const processedDocument = await api(
          `/api/documents/${encodeURIComponent(uploadedDocument.id)}/ocr`,
          { method: "POST", body: JSON.stringify({}) },
        );
        completed.push(processedDocument);
        setDocuments((items) => items.map((item) =>
          item.id === processedDocument.id ? processedDocument : item
        ));
        setUploadProgress((items) => items.map((item, itemIndex) =>
          itemIndex === index ? { ...item, status: "OCR complete" } : item
        ));
      } catch (err) {
        failures.push(`${file.name}: ${err.message || "processing failed"}`);
        if (uploadedDocument) {
          setDocuments((items) => items.map((item) => item.id === uploadedDocument.id
            ? {
              ...item,
              ocr_status: "failed",
              extracted_data: { extraction_error: err.message || "OCR processing failed." },
            }
            : item
          ));
        }
        setUploadProgress((items) => items.map((item, itemIndex) =>
          itemIndex === index ? { ...item, status: "Failed", error: err.message || "Processing failed" } : item
        ));
      }
    }

    if (completed.length) {
      await openDocument(completed[0]);
      setNotice(isOffline
        ? `${completed.length} document${completed.length === 1 ? "" : "s"} saved locally. OCR requires the local FastAPI service and Tesseract.`
        : `${completed.length} document${completed.length === 1 ? "" : "s"} uploaded and processed independently.`);
    }
    if (failures.length) setError(failures.join(" | "));
    formElement.reset();
    setUploading(false);
  }

  async function runOCR(document, overrideType = manualOCRType) {
    setNotice("Processing with local Tesseract OCR and document rules...");
    setError("");
    setDocuments((items) => items.map((item) =>
      item.id === document.id ? { ...item, ocr_status: "processing" } : item
    ));
    try {
      const request = overrideType === "auto" ? {} : { document_type: overrideType };
      const updated = await api(
        `/api/documents/${encodeURIComponent(document.id)}/ocr`,
        { method: "POST", body: JSON.stringify(request) },
      );
      setDocuments((items) => items.map((item) => item.id === updated.id ? updated : item));
      setSelectedDocument(updated);
      setNotice("Tesseract OCR and rule-based classification completed. Review fields before applying.");
    } catch (err) {
      setDocuments((items) => items.map((item) => item.id === document.id
        ? {
          ...item,
          ocr_status: "failed",
          extracted_data: { extraction_error: err.message || "OCR processing failed." },
        }
        : item
      ));
      setSelectedDocument((current) => current?.id === document.id
        ? { ...current, ocr_status: "failed", extracted_data: { extraction_error: err.message } }
        : current
      );
      setError(err.message || "OCR processing failed.");
      setNotice("");
    }
  }

  async function uploadSignature(name, event) {
    const formElement = event.currentTarget.form;
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file for the signature.");
      event.target.value = "";
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError("Choose a signature image smaller than 20 MB.");
      event.target.value = "";
      return;
    }
    try {
      let document;
      const signatureType = name === "login_staff_signature" ? "login_staff_signature" : "assistant_signature";
      if (isOffline) {
        if (!customerId) throw new Error("The local form is still starting. Try again in a moment.");
        document = await saveOfflineDocument(file, customerId, signatureType);
      } else {
        const onlineCustomerId = await ensureOnlineCustomer();
        const body = new FormData();
        body.append("file", file);
        document = await api(`/api/documents/upload?customer_id=${encodeURIComponent(onlineCustomerId)}&document_type=${encodeURIComponent(signatureType)}`, { method: "POST", body });
      }
      setDocuments((items) => [document, ...items]);
      updateField(name, {
        id: document.id,
        file_name: document.file_name,
        mime_type: document.mime_type || file.type,
        document_type: signatureType,
      });
      setNotice("Signature image attached to the form.");
      setError("");
      if (formElement) formElement.reset();
    } catch (err) {
      setError(err.message || "Could not upload this signature.");
    }
  }

  async function openDocument(document) {
    setSelectedDocument(document);
    setPreviewUrl("");
    setPreviewZoom(100);
    try {
      const file = isOffline
        ? await getOfflineDocumentFile(document.id)
        : await apiBlob(`/api/documents/${document.id}/download`);
      if (!file) throw new Error("This file is missing from browser storage. It may have been cleared by the browser.");
      setSelectedDocument({ ...document, mime_type: document.mime_type || file.type });
      setPreviewUrl(URL.createObjectURL(file));
      setError("");
    } catch (err) { setError(err.message); }
  }

  function navigateImage(direction) {
    const nextImage = getAdjacentImage(imageDocuments, selectedDocument?.id, direction);
    if (nextImage) void openDocument(nextImage);
  }

  async function removeDocument(document) {
    try {
      await deleteOfflineDocument(document.id);
      setDocuments((items) => items.filter((item) => item.id !== document.id));
      const signatureField = document.document_type === "login_staff_signature"
        ? "login_staff_signature"
        : document.document_type === "assistant_signature" ? "assistant_signature" : "";
      if (signatureField && formValues[signatureField]?.id === document.id) updateField(signatureField, "");
      if (selectedDocument?.id === document.id) {
        setSelectedDocument(null);
        setPreviewUrl("");
      }
      setNotice("Document removed from this browser.");
      setError("");
    } catch (err) { setError(err.message); }
  }

  async function createScrutiny() {
    setSaveConfirmation("");
    if (isOffline) {
      try {
        if (!customerId) throw new Error("The local form is still starting. Try again in a moment.");
        const now = new Date().toISOString();
        const customers = getOfflineCustomers();
        const existingCustomer = customers.find((item) => item.id === customerId);
        const reference = existingCustomer?.customer_reference || `FORM-${now.replace(/[-:.TZ]/g, "").slice(0, 14)}`;
        const customerName = formValues.customer_name.trim();
        const savedValues = { ...formValues };
        const duplicate = customers.find((item) =>
          item.id !== customerId && item.customer_reference.toLowerCase() === reference.toLowerCase()
        );
        if (duplicate) throw new Error("That customer reference is already used by another local record.");
        const savedCustomer = {
          ...existingCustomer,
          id: customerId,
          customer_reference: reference,
          customer_name: customerName || "Unnamed draft",
          district: savedValues.district,
          pin_code: savedValues.pin_code,
          address: savedValues.address_at,
          date_of_birth: savedValues.date_of_birth || null,
          age: calculateAge(savedValues.date_of_birth),
          latitude: savedValues.latitude === "" ? null : Number(savedValues.latitude),
          longitude: savedValues.longitude === "" ? null : Number(savedValues.longitude),
          status: existingCustomer?.status || "Draft",
          created_at: existingCustomer?.created_at || now,
        };
        const customerIndex = customers.findIndex((item) => item.id === customerId);
        if (customerIndex < 0) customers.unshift(savedCustomer);
        else customers[customerIndex] = { ...customers[customerIndex], ...savedCustomer };
        saveOfflineCustomers(customers);
        const previous = getOfflineRecords().find((item) => item.customer_id === customerId);
        const record = {
          id: previous?.id || createOfflineId(),
          customer_id: customerId,
          customer_reference: reference,
          form_values: savedValues,
          status: previous?.status || "Review Required",
          notes: getVerificationNotes(savedValues),
          created_at: previous?.created_at || now,
          updated_at: now,
        };
        saveOfflineRecord(record);
        deleteOfflineDraft(localDraftId);
        setDraftSavedLocally(false);
        setNeedsRecordSave(false);
        setFormValues(savedValues);
        setCustomer(savedCustomer);
        setRecordId(record.id);
        const message = recordId
          ? "Updated locally on this device. Use Copy form data to transfer the details to the government portal."
          : "Saved locally on this device. Use Copy form data to transfer the details to the government portal.";
        setNotice(message);
        setSaveConfirmation(message);
        setError("");
        return true;
      } catch (err) { setError(err.message); }
      return false;
    }
    try {
      const onlineCustomerId = await ensureOnlineCustomer();
      const updatedCustomer = await api(`/api/customers/${encodeURIComponent(onlineCustomerId)}`, {
        method: "PATCH",
        body: JSON.stringify({
          customer_name: formValues.aadhaar_name.trim() || formValues.customer_name.trim() || customer.customer_name,
          address: formValues.address_at || null,
          district: formValues.district || null,
          pin_code: formValues.pin_code || null,
          date_of_birth: formValues.date_of_birth || null,
          latitude: formValues.latitude === "" ? null : Number(formValues.latitude),
          longitude: formValues.longitude === "" ? null : Number(formValues.longitude),
        }),
      });
      const record = await api(
        recordId ? `/api/scrutiny/${encodeURIComponent(recordId)}` : "/api/scrutiny",
        {
          method: recordId ? "PATCH" : "POST",
          body: JSON.stringify({
            customer_id: onlineCustomerId,
            electricity_category: formValues.electricity_category || null,
            consumer_number: formValues.consumer_number || null,
            co_applicant_required: formValues.co_applicant_required === "Yes" ? true : formValues.co_applicant_required === "No" ? false : null,
            notes: getVerificationNotes(),
            form_values: formValues,
          }),
        },
      );
      setCustomer(updatedCustomer);
      setRecordId(record.id);
      const message = `Scrutiny record ${record.id.slice(0,8)} ${recordId ? "updated" : "created"}.`;
      setNotice(message);
      setSaveConfirmation(message);
      try {
        deleteOfflineDraft(localDraftId);
        saveOfflineActiveDraftId(onlineCustomerId);
        setLocalDraftId(onlineCustomerId);
        setNeedsRecordSave(false);
        setDraftSavedLocally(false);
        router.replace(`/scrutiny?customerId=${encodeURIComponent(onlineCustomerId)}&recordId=${encodeURIComponent(record.id)}`);
      } catch (localError) {
        setNeedsRecordSave(false);
        setDraftSavedLocally(true);
        setError(`Record saved, but its local draft could not be cleared: ${localError.message}`);
        return false;
      }
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  }

  function beginNewForm() {
    const newId = createOfflineId();
    try { saveOfflineActiveDraftId(newId); }
    catch (err) { setError(err.message); return; }
    setShowNewFormConfirmation(false);
    setCustomerId(isOffline ? newId : "");
    setLocalDraftId(newId);
    setRecordId("");
    const values = customerFormValues(null);
    setCustomer({ id: newId, customer_name: "" });
    setFormValues(values);
    setNeedsRecordSave(false);
    setDraftSavedLocally(false);
    setAssociateSelection("manual");
    setPostalOffices([]);
    setGeocodeError("");
    setGeocodeNotice("");
    setDocuments([]);
    setSelectedDocument(null);
    setPreviewUrl("");
    setError("");
    setNotice("");
    router.replace("/scrutiny");
  }

  function startNewForm() {
    if (needsRecordSave) {
      setShowNewFormConfirmation(true);
      return;
    }
    beginNewForm();
  }

  async function saveAndStartNewForm() {
    const saved = await createScrutiny();
    if (saved) beginNewForm();
  }

  function discardDraftAndStartNewForm() {
    try {
      if (localDraftId) deleteOfflineDraft(localDraftId);
      beginNewForm();
    } catch (err) {
      setError(err.message);
    }
  }

  async function generatePdf() {
    setPdfGenerating(true);
    setError("");
    try {
      const requestData = new FormData();
      requestData.set("payload", JSON.stringify({
        values: formValues,
        groups: fieldGroups,
        rules: verificationRules,
        documents: documents.map((document) => ({ document_type: document.document_type })),
        recordNotes: getVerificationNotes(),
        customerName: formValues.customer_name,
      }));

      for (const [fieldName, url] of Object.entries(signaturePreviewUrls)) {
        if (!url || !["login_staff_signature", "assistant_signature"].includes(fieldName)) continue;
        const imageResponse = await fetch(url);
        if (!imageResponse.ok) throw new Error(`Could not load the ${fieldName.replaceAll("_", " ")} image.`);
        const image = await imageResponse.blob();
        requestData.append(fieldName, image, `${fieldName}.image`);
      }

      const response = await fetch("/api/scrutiny/pdf", { method: "POST", body: requestData });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error || `PDF generation failed (HTTP ${response.status}).`);
      }
      const pdf = await response.blob();
      if (pdf.type !== "application/pdf") throw new Error("The PDF service returned an invalid file.");
      setPdfPreviewUrl(URL.createObjectURL(pdf));
    } catch (err) {
      setError(err.message || "Could not generate the searchable PDF.");
    } finally {
      setPdfGenerating(false);
    }
  }

  async function copyFormData() {
    if (!customer) return;
    const payload = {
      customer_name: customer.customer_name,
      fields: Object.fromEntries(fields.map(([label, name]) => [name, { label, value: formValues[name] || "" }])),
      verification_flags: [
        ...getAutomaticVerificationFlags(formValues).map((flag) => ({
          rule: flag.label,
          status: "flagged",
          action: flag.action,
          note: flag.note,
          automatic: true,
        })),
        ...verificationRules
          .filter((rule) => formValues[`verification_${rule.id}`])
          .map((rule) => ({
            rule: rule.label,
            status: formValues[`verification_${rule.id}`],
            action: rule.action,
            note: formValues[`verification_note_${rule.id}`] || "",
            automatic: false,
          })),
      ],
      documents: documents.map((document) => ({ file_name: document.file_name, document_type: document.document_type })),
      form_values: formValues,
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      setNotice("Form values copied as JSON. Your draft is also saved automatically in this browser when offline.");
      setError("");
    } catch {
      setError("Could not access the clipboard. Allow clipboard access for this site and try again.");
    }
  }

  const extraction = selectedDocument?.extracted_data;
  const imageDocuments = getImageDocuments(documents);
  const selectedImageIndex = imageDocuments.findIndex((document) => document.id === selectedDocument?.id);
  const extractedFields = Object.fromEntries(Object.entries(extraction?.fields || {}).filter(([name, field]) => (
    !ignoredOCRFormFields.has(name)
    && !(field.form_fields?.length && field.form_fields.every((target) => ignoredOCRFormFields.has(target)))
  )));
  const classification = extraction?.classification || {};
  const ocrSources = formValues._ocr_sources || {};
  const isSeniorCitizen = Number(formValues.age) > 65;
  const automaticFlags = getAutomaticVerificationFlags(formValues);
  const mismatchedNameFields = new Set(getMismatchedNameFields(formValues));
  const manualStatusGoToLogin = formValues.manual_status_go_to_login === "Yes";

  function applyReviewedExtraction() {
    if (!selectedDocument || !Object.keys(extractedFields).length) return;
    const changes = {};
    const sources = { ...ocrSources };
    const conflicts = [];
    let applied = 0;

    for (const [fieldName, field] of Object.entries(extractedFields)) {
      if (!acceptedOCRFields[fieldName] || rejectedOCRFields[fieldName]) continue;
      const value = String(ocrReviewValues[fieldName] ?? field.value ?? "").trim();
      if (!value || !field.form_fields?.length) continue;

      for (const formField of field.form_fields) {
        const currentValue = formValues[formField];
        const hasExistingValue = typeof currentValue === "string" && currentValue.trim();
        const pendingValue = changes[formField];
        if (hasExistingValue && currentValue.trim() !== value) {
          conflicts.push(formField);
          continue;
        }
        if (pendingValue !== undefined && pendingValue !== value) {
          conflicts.push(formField);
          continue;
        }
        if (!hasExistingValue) changes[formField] = value;
        sources[formField] = {
          source_document_id: selectedDocument.id,
          document_type: selectedDocument.document_type,
          raw_value: field.raw_value || value,
          value,
          approved_value: value,
          confidence: field.confidence,
          manually_edited: false,
        };
        applied += 1;
      }
    }

    if (!applied) {
      setNotice("Approve at least one extracted field with a form mapping. Existing form values are never overwritten.");
      return;
    }
    updateFields({ ...changes, _ocr_sources: sources });
    const kept = [...new Set(conflicts)].length;
    setNotice(`Applied ${applied} approved value${applied === 1 ? "" : "s"}.${kept ? ` Kept ${kept} existing or conflicting form value${kept === 1 ? "" : "s"} unchanged.` : ""}`);
    setError("");
  }

  return (
    <AppShell>
      {workspaceMode !== (isOffline ? "offline" : "online") ? (
        <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Preparing scrutiny workspace…</div>
      ) : (
      <>
      <header className="no-print flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:flex-nowrap sm:px-8">
        <div><h1 className="font-semibold">OCR Review Workspace</h1><p className="text-xs text-slate-500">{isOffline ? "Local form workspace" : "Document scrutiny and validation"}</p></div>
        <div className="flex flex-wrap gap-2">
        {needsRecordSave && <span role="status" className={`self-center text-xs ${draftSavedLocally ? "text-emerald-700" : "text-amber-700"}`}>{draftSavedLocally ? "Draft saved on this device" : "Draft not saved locally"}</span>}
        <Link href="/associates" className="flex items-center rounded-lg border border-slate-300 px-2.5 py-2 text-xs sm:px-3 sm:text-sm">Manage associates</Link>
        <button onClick={startNewForm} className="flex items-center rounded-lg border border-slate-300 px-2.5 py-2 text-xs sm:px-3 sm:text-sm"><Plus size={16} className="mr-1.5 sm:mr-2" />New form</button>
        <button type="button" onClick={generatePdf} disabled={!customer || pdfGenerating} title="Preview and download a searchable A4 PDF" className="flex items-center rounded-lg border border-slate-300 px-2.5 py-2 text-xs sm:px-3 sm:text-sm disabled:cursor-not-allowed disabled:opacity-50"><Printer size={16} className="mr-1.5 sm:mr-2" />{pdfGenerating ? "Generating PDF…" : "Preview / Download PDF"}</button>
        </div>
      </header>
      {showNewFormConfirmation && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/40 p-4">
          <section role="alertdialog" aria-modal="true" aria-labelledby="new-form-confirmation-title" className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h2 id="new-form-confirmation-title" className="text-base font-semibold">Start a new form?</h2>
            <p className="mt-2 text-sm text-slate-600">
              {recordId && !needsRecordSave
                ? "This form has already been saved as a scrutiny record. Its local draft copy could not be cleared."
                : draftSavedLocally
                ? "This form is saved as a draft on this device, but not as a scrutiny record. Save it before starting a new form?"
                : "This form has changes that are not saved locally. Save it before starting a new form?"}
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setShowNewFormConfirmation(false)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">Keep editing</button>
              <button type="button" onClick={discardDraftAndStartNewForm} className="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-700">Discard draft</button>
              <button type="button" onClick={saveAndStartNewForm} className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white">Save form &amp; start new</button>
            </div>
          </section>
        </div>
      )}
      {pdfPreviewUrl && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-3 sm:p-6">
          <section role="dialog" aria-modal="true" aria-labelledby="pdf-preview-title" className="flex h-full w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
            <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <h2 id="pdf-preview-title" className="text-sm font-semibold">Searchable PDF Preview</h2>
              <div className="flex shrink-0 gap-2">
                <a href={pdfPreviewUrl} download="5S-Energy-Scrutiny.pdf" className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white">Download PDF</a>
                <button type="button" onClick={() => setPdfPreviewUrl("")} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">Close</button>
              </div>
            </header>
            <iframe title="Searchable A4 PDF preview" src={pdfPreviewUrl} className="min-h-0 flex-1 border-0" />
          </section>
        </div>
      )}
      <div className="scrutiny-layout grid grid-cols-1 xl:h-[calc(100vh-64px)] xl:grid-cols-2 xl:overflow-hidden">
        <aside className="no-print flex h-auto min-h-0 min-w-0 flex-col overflow-visible border-b border-slate-200 bg-white p-3 xl:h-full xl:overflow-y-auto xl:border-b-0 xl:border-r">
          <div className="scrutiny-doc-tools shrink-0">
            {isOffline && <div className="scrutiny-offline-warning mb-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">Drafts and files stay in this browser only. Avoid shared profiles for sensitive documents.</div>}
            <p className="scrutiny-doc-help mb-2 text-xs text-slate-600">Upload a document or signature image, then choose it below to preview.</p>
            <form onSubmit={upload} className="mb-2 rounded-lg border border-dashed border-slate-300 p-2">
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">Document type</label>
              <select value={documentType} onChange={(e) => setDocumentType(e.target.value)} className="mb-2 w-full rounded border border-slate-300 px-2 py-1.5 text-sm">
                {documentTypes.map(([type, label]) => <option key={type} value={type}>{label}</option>)}
              </select>
              <div className="flex items-center gap-2">
                <input name="file" type="file" multiple accept=".jpg,.jpeg,.png,.pdf" disabled={uploading} className="min-w-0 flex-1 text-xs disabled:opacity-50" />
                <button disabled={uploading} className="flex shrink-0 items-center rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white disabled:opacity-50"><Upload size={14} className="mr-1" />{uploading ? "Processing…" : isOffline ? "Save" : "Upload & OCR"}</button>
              </div>
            </form>
            {uploadProgress.length > 0 && (
              <div aria-live="polite" className="mb-2 max-h-24 space-y-1 overflow-y-auto rounded-lg bg-slate-50 p-2 text-[11px]">
                {uploadProgress.map((item, index) => (
                  <p key={`${item.name}-${index}`} className={item.status === "Failed" ? "text-red-700" : "text-slate-600"}>
                    <span className="font-medium">{item.name}</span> · {item.status}
                  </p>
                ))}
              </div>
            )}
            {error && <p role="alert" className="mb-2 line-clamp-2 rounded-lg bg-red-50 p-2 text-xs text-red-700">{error}</p>}
            {notice && <p role="status" className="mb-2 line-clamp-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">{notice}</p>}
            {saveConfirmation && <p role="status" className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{saveConfirmation}</p>}
            <div className="mb-1 flex items-center gap-2">
              <label htmlFor="document-selection" className="shrink-0 text-xs font-semibold uppercase text-slate-500">Documents</label>
              <select
                id="document-selection"
                aria-label="Select document to preview"
                value={selectedDocument?.id || ""}
                onChange={(event) => {
                  const document = documents.find((item) => item.id === event.target.value);
                  if (document) openDocument(document);
                  else { setSelectedDocument(null); setPreviewUrl(""); }
                }}
                className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1.5 text-xs"
              >
                <option value="">{documents.length ? "Select a document" : "No documents uploaded"}</option>
                {documents.map((document) => <option key={document.id} value={document.id}>{getDocumentDisplayName(document)}</option>)}
              </select>
              {selectedDocument && isOffline && <button type="button" onClick={() => removeDocument(selectedDocument)} aria-label="Remove selected document" title="Remove selected document" className="rounded p-1.5 text-red-700 hover:bg-red-50"><Trash2 size={15} /></button>}
              {selectedDocument && !isOffline && !["login_staff_signature", "assistant_signature"].includes(selectedDocument.document_type) && <button type="button" onClick={() => runOCR(selectedDocument, "auto")} className="shrink-0 text-xs font-medium text-amber-700">Run OCR</button>}
            </div>
            {selectedDocument && <p className="truncate text-[11px] text-slate-500">{getDocumentTypeLabel(selectedDocument.document_type)} · {selectedDocument.ocr_status || "manual review"}</p>}
          </div>
          <section className="mt-2 flex h-[50vh] min-h-64 shrink-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white p-2 xl:h-[90vh]">
            <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold">Document preview</h3>
                <p className="truncate text-xs text-slate-500">{selectedDocument ? `Viewing: ${getDocumentDisplayName(selectedDocument)}` : "No document selected"}</p>
              </div>
              <div className="flex items-center gap-1">
               {selectedImageIndex >= 0 && (
                 <>
                   <button
                     type="button"
                     disabled={selectedImageIndex === 0}
                     onClick={() => navigateImage(-1)}
                     aria-label="Previous image"
                     title="Previous image"
                     className="rounded p-1.5 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                   >
                     <ChevronLeft size={16} />
                   </button>
                   <span className="min-w-10 text-center text-xs text-slate-600">{selectedImageIndex + 1} / {imageDocuments.length}</span>
                   <button
                     type="button"
                     disabled={selectedImageIndex >= imageDocuments.length - 1}
                     onClick={() => navigateImage(1)}
                     aria-label="Next image"
                     title="Next image"
                     className="rounded p-1.5 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                   >
                     <ChevronRight size={16} />
                   </button>
                 </>
               )}
                <button type="button" disabled={!selectedDocument || previewZoom <= 50} onClick={() => setPreviewZoom((zoom) => Math.max(50, zoom - 25))} aria-label="Zoom out" title="Zoom out" className="rounded p-1.5 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"><ZoomOut size={16} /></button>
                <span className="min-w-10 text-center text-xs text-slate-600">{previewZoom}%</span>
                <button type="button" disabled={!selectedDocument || previewZoom >= 200} onClick={() => setPreviewZoom((zoom) => Math.min(200, zoom + 25))} aria-label="Zoom in" title="Zoom in" className="rounded p-1.5 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"><ZoomIn size={16} /></button>
                <button type="button" disabled={!selectedDocument || previewZoom === 100} onClick={() => setPreviewZoom(100)} aria-label="Reset zoom" title="Reset zoom" className="rounded p-1.5 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"><RotateCcw size={15} /></button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-auto rounded-lg bg-slate-50">
              {selectedDocument && previewUrl ? (
                selectedDocument.mime_type?.startsWith("image/") ? (
                  <div className="min-h-full" style={{ width: `${previewZoom}%` }}>
                    <img src={previewUrl} alt={selectedDocument.file_name} className="block h-auto w-full" />
                  </div>
                ) : selectedDocument.mime_type === "application/pdf" || selectedDocument.file_name.toLowerCase().endsWith(".pdf") ? (
                  <iframe title={selectedDocument.file_name} src={previewUrl} style={{ width: `${previewZoom}%`, height: `${previewZoom}%` }} className="block border-0" />
                ) : (
                  <a href={previewUrl} download={selectedDocument.file_name} className="block p-6 text-center text-sm text-amber-700">Download {selectedDocument.file_name}</a>
                )
              ) : selectedDocument ? (
                <div className="flex h-full min-h-40 items-center justify-center p-4 text-center text-sm text-slate-500">Loading document preview…</div>
              ) : (
                <div className="flex h-full min-h-40 items-center justify-center p-4 text-center text-sm text-slate-500">Select a document above to preview it.</div>
              )}
            </div>
            {isOffline && <p className="mt-2 shrink-0 truncate text-xs text-slate-500">Files stay in this browser and are not uploaded to a server.</p>}
          </section>
          {selectedDocument && !["login_staff_signature", "assistant_signature"].includes(selectedDocument.document_type) && (
            <section className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
              <h3 className="text-sm font-semibold">Rule-based document recognition</h3>
              {isOffline ? (
                <p className="mt-2 text-xs text-slate-600">OCR needs the local FastAPI service and installed Tesseract. Offline documents remain local until you choose to process them online.</p>
              ) : (
                <>
                  {extraction?.extraction_error && <p role="alert" className="mt-2 rounded-lg bg-red-50 p-2 text-xs text-red-700">{extraction.extraction_error}</p>}
                  {classification.status && (
                    <div className="mt-2 space-y-2 text-xs">
                      <p><span className="font-semibold">Type:</span> {getDocumentTypeLabel(classification.document_type || "unknown")} · {classification.status}</p>
                      <p><span className="font-semibold">Classification score:</span> {classification.score ?? "—"} / {classification.threshold ?? "—"} · {Math.round((classification.confidence || 0) * 100)}% confidence</p>
                      {classification.matched_rules?.length > 0 && (
                        <div>
                          <span className="font-semibold">Matched rules:</span>
                          <div className="mt-1 flex flex-wrap gap-1">{classification.matched_rules.map((rule) => (
                            <span key={rule} className="rounded-full bg-amber-50 px-2 py-1 text-[10px] text-amber-900">{rule.replaceAll("_", " ")}</span>
                          ))}</div>
                        </div>
                      )}
                      {classification.candidates?.length > 0 && (
                        <p className="text-slate-600">Candidates: {classification.candidates.filter((candidate) => candidate.score > 0).map((candidate) => `${getDocumentTypeLabel(candidate.document_type)} (${candidate.score})`).join(" · ") || "No rule threshold reached"}</p>
                      )}
                      <div className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-2">
                        <label className="min-w-0 flex-1">
                          <span className="mb-1 block font-medium">Type override for reprocessing</span>
                          <select value={manualOCRType} onChange={(event) => setManualOCRType(event.target.value)} className="w-full rounded border border-slate-300 px-2 py-1.5">
                            <option value="auto">Auto-detect with rules</option>
                            {ocrDocumentTypes.map(([type, label]) => <option key={type} value={type}>{label}</option>)}
                          </select>
                        </label>
                        <button type="button" disabled={uploading} onClick={() => runOCR(selectedDocument)} className="rounded bg-amber-600 px-3 py-2 font-semibold text-white disabled:opacity-50">Reprocess OCR</button>
                      </div>
                      <p className="text-slate-500">{extraction?.page_count || 0} page(s) · {extraction?.engine || "OCR not run"}</p>
                      {extraction?.raw_text && (
                        <details className="rounded border border-slate-200 p-2">
                          <summary className="cursor-pointer font-semibold">OCR text (identifiers masked)</summary>
                          <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-words text-[11px] text-slate-700">{maskAadhaarNumbers(extraction.raw_text)}</pre>
                        </details>
                      )}
                    </div>
                  )}
                  {!classification.status && !extraction?.extraction_error && <p className="mt-2 text-xs text-slate-500">Upload & OCR to inspect OCR text and deterministic classification evidence.</p>}
                </>
              )}
            </section>
          )}
        </aside>
        <main className="print-page min-w-0 p-4 sm:p-6 lg:p-8 xl:h-full xl:min-h-0 xl:overflow-y-auto">
          {customer ? (
            <>
            <div className="screen-form mx-auto max-w-6xl">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div><h2 className="font-semibold">{recordId ? "Update Scrutiny Form" : "Scrutiny Form"}</h2><p className="text-xs text-slate-500">{formValues.form_date ? `Date: ${formValues.form_date} · ` : ""}{formValues.serial_no ? `Serial No. ${formValues.serial_no} · ` : ""}{recordId ? "Editing a saved record" : "Draft autosaves locally as you type"}</p></div>
                <div className="no-print flex gap-2">
                  <button type="button" onClick={copyFormData} className="flex items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><Copy size={15} className="mr-2" />Copy form data</button>
                  <button type="button" onClick={createScrutiny} className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">{recordId ? isOffline ? "Update locally" : "Update record" : isOffline ? "Save locally" : "Save record"}</button>
                </div>
              </div>
              <div className="space-y-5">
                  {lookupError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{lookupError}</p>}
                  {lookupNotice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{lookupNotice}</p>}
                  {fieldGroups.map((group) => (
                    <section key={group.title} className="rounded-xl border border-slate-200 bg-white p-6">
                      <h3 className="mb-4 text-sm font-semibold">{group.title}</h3>
                      {group.title === "Co-applicant" && (
                        <p className={`mb-4 rounded-lg p-3 text-xs ${isSeniorCitizen ? "border border-amber-200 bg-amber-50 text-amber-900" : "bg-slate-50 text-slate-600"}`}>
                          {isSeniorCitizen
                            ? "Consumer age is over 65. Co-applicant details and Aadhaar, PAN, passbook, and electricity bill are required."
                            : "Co-applicant details unlock when the consumer's calculated age is over 65. Enter the date of birth above."}
                        </p>
                      )}
                      <fieldset disabled={group.title === "Co-applicant" && !isSeniorCitizen}>
                        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                          {group.fields.map(([label, name, type = "text", options]) => {
                            const nameMismatch = mismatchedNameFields.has(name);
                            const ocrSource = ocrSources[name];
                            const inputClass = `w-full rounded-lg border px-3 py-2 text-sm ${nameMismatch ? "border-red-500 bg-red-50 text-red-700" : ocrSource ? "border-amber-400 bg-amber-50" : "border-slate-300"}`;
                            return (
                              <Fragment key={name}>
                              <label className={`block ${["textarea", "signature"].includes(type) ? "xl:col-span-2" : ""}`}>
                                <span className={`mb-1 block text-xs font-medium ${nameMismatch ? "text-red-700" : "text-slate-600"}`}>{label}</span>
                                {ocrSource && <span className="mb-1 block text-[10px] text-amber-800">From {getDocumentTypeLabel(ocrSource.document_type)} · {Math.round((ocrSource.confidence || 0) * 100)}% confidence{ocrSource.manually_edited ? " · manually edited" : ""}</span>}
                                {type === "associate" ? (
                                  <div className="space-y-2">
                                    <select value={associateSelection} onChange={(e) => selectAssociate(e.target.value)} className={inputClass}>
                                      <option value="manual">Enter manually</option>
                                      {associates.map((associate) => <option key={associate.id} value={associate.id}>{associate.name}</option>)}
                                    </select>
                                    {associateSelection === "manual" && <input value={formValues[name]} onChange={(e) => { setAssociateSelection("manual"); updateField(name, e.target.value); }} placeholder="Associate name" className={inputClass} />}
                                  </div>
                                ) : type === "select" ? (
                                 <select
                                   value={name === "electricity_category"
                                     ? getElectricityCategoryOption(formValues[name])
                                     : formValues[name]}
                                   onChange={(e) => updateField(name, e.target.value)}
                                   className={inputClass}
                                 >
                                    <option value="">Select</option>
                                    {options.map((option) => <option key={option} value={option}>{option}</option>)}
                                  </select>
                                ) : type === "documentStatus" ? (
                                  <button
                                    type="button"
                                    role="switch"
                                    aria-checked={formValues[name] === "received"}
                                    aria-label={`${label}: ${formValues[name] === "received" ? "Not Missing" : "Missing"}`}
                                    onClick={() => updateField(name, formValues[name] === "received" ? "missing" : "received")}
                                    className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-sm font-semibold transition-colors ${
                                      formValues[name] === "received"
                                        ? "border-black bg-black text-white"
                                        : "border-gray-300 bg-gray-200 text-gray-700 hover:bg-gray-300"
                                    }`}
                                  >
                                    <span>{formValues[name] === "received" ? "Not Missing" : "Missing"}</span>
                                    <span>{formValues[name] === "received" ? "ON" : "OFF"}</span>
                                  </button>
                                ) : type === "textarea" ? (
                                  <textarea value={formValues[name]} onChange={(e) => updateField(name, e.target.value)} rows={name === "note" ? 4 : 3} className={inputClass} />
                                ) : type === "signature" ? (
                                  <div className="rounded-lg border border-slate-200 p-3">
                                    <input type="file" accept="image/*" onChange={(e) => uploadSignature(name, e)} className="w-full text-xs" />
                                    {formValues[name]?.file_name && (
                                      <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                                        <span className="break-all text-slate-600">{formValues[name].file_name}</span>
                                        <button type="button" onClick={() => openDocument(documents.find((document) => document.id === formValues[name].id) || formValues[name])} className="shrink-0 text-amber-700 underline">Preview</button>
                                      </div>
                                    )}
                                  </div>
                                ) : type === "ifsc" ? (
                                  <div className="flex gap-2">
                                    <input aria-label={label} value={formValues[name]} onChange={(e) => updateField(name, e.target.value.toUpperCase())} maxLength={11} className={inputClass} />
                                    <button type="button" disabled={ifscLoading} onClick={lookupIFSC} className="shrink-0 rounded-lg border border-slate-300 px-3 text-xs disabled:opacity-50">{ifscLoading ? "Looking up…" : "Lookup IFSC"}</button>
                                  </div>
                                ) : type === "pin" ? (
                                  <div className="flex gap-2">
                                    <input aria-label={label} value={formValues[name]} onChange={(e) => { setPostalOffices([]); updateField(name, e.target.value); }} inputMode="numeric" maxLength={6} className={inputClass} />
                                    <button type="button" disabled={postalLoading} onClick={lookupPostalDetails} className="shrink-0 rounded-lg border border-slate-300 px-3 text-xs disabled:opacity-50">{postalLoading ? "Looking up…" : "Lookup PIN"}</button>
                                  </div>
                                ) : name === "post_office" && postalOffices.length > 1 ? (
                                  <select value={formValues[name]} onChange={(e) => selectPostalOffice(e.target.value)} className={inputClass}>
                                    <option value="">Choose matching post office</option>
                                    {postalOffices.map((office, index) => <option key={`${office.Name}-${index}`} value={office.Name}>{office.Name} · {office.Block}, {office.District}</option>)}
                                  </select>
                                ) : (
                                  <div className={type === "password" ? "flex gap-2" : ""}>
                                    <input
                                      value={formValues[name] ?? ""}
                                      onChange={(e) => updateField(name, e.target.value)}
                                      onBlur={name === "email"
                                        ? (e) => updateField(name, normalizeGmailAddress(e.target.value))
                                        : undefined}
                                      type={type === "readonly" ? "text" : type === "password" && !showAadhaarNumber ? "password" : type === "password" ? "text" : type}
                                      readOnly={type === "readonly" || (name === "associate_mobile_number" && associateSelection !== "manual")}
                                      step={type === "number" ? "any" : undefined}
                                      inputMode={type === "number" ? "decimal" : undefined}
                                      className={inputClass}
                                    />
                                    {type === "password" && <button type="button" onClick={() => setShowAadhaarNumber((shown) => !shown)} className="shrink-0 rounded-lg border border-slate-300 px-3 text-xs">{showAadhaarNumber ? "Mask" : "Show"}</button>}
                                  </div>
                                )}
                                {name === "address_at"
                                  && String(formValues.address_at || "").includes(",")
                                  && extractAddressArea(formValues.address_at) !== String(formValues.address_at).trim()
                                  && <span className="mt-1 block text-xs text-slate-500">Detected area: {extractAddressArea(formValues.address_at)}. The full address is preserved.</span>}
                                {nameMismatch && <span className="mt-1 block text-xs font-medium text-red-700">{label} does not match Aadhaar name; rectify it before proceeding.</span>}
                              </label>
                              {group.title === "GPS location and address" && name === "longitude" && (
                                <div className="xl:col-span-2">
                                  <button type="button" disabled={geocodeLoading} onClick={lookupAddressFromCoordinates} className="inline-flex items-center rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-amber-700 disabled:cursor-wait disabled:opacity-60">
                                    {geocodeLoading ? "Fetching address details…" : "Fetch address details from these coordinates"}
                                  </button>
                                  {geocodeError && <p role="alert" className="mt-2 rounded-lg bg-red-50 p-2 text-xs text-red-700">{geocodeError}</p>}
                                  {geocodeNotice && <p role="status" className="mt-2 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">{geocodeNotice}</p>}
                                </div>
                              )}
                              </Fragment>
                            );
                          })}
                        </div>
                      </fieldset>
                      {group.title === "GPS location and address" && (
                        <p className="mt-4 text-xs text-slate-500">Address At is preserved as entered; the first word after its first comma is shown as an area suggestion. Bhuvan uses GPS coordinates and may return fewer than four village matches; verify suggestions and enter any remaining villages manually. PIN lookup separately uses the six-digit PIN with India's public postal directory.</p>
                      )}
                      {group.title === "Document availability" && (
                        <p className="mt-4 text-xs text-slate-500">Gray means Missing; black means Not Missing. Missing selections appear in Automatic validation flags and the printed review checks.</p>
                      )}
                      {group.title === "Notes and signatures" && signaturePreviewError && (
                        <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-xs text-red-700">{signaturePreviewError}</p>
                      )}
                      {group.title === "Bank details" && (
                        <p className="mt-4 text-xs text-slate-500">IFSC lookup sends only the IFSC code to the public bank-branch directory, not the account number.</p>
                      )}
                    </section>
                  ))}
                  <section className={`rounded-xl border p-5 ${automaticFlags.length ? "border-red-200 bg-red-50/60" : "border-emerald-200 bg-emerald-50/40"}`}>
                    <h3 className="mb-1 text-sm font-semibold">Automatic validation flags</h3>
                    <p className="mb-3 text-xs text-slate-600">These checks update from the current form values and are included in the saved record and printable form.</p>
                    {automaticFlags.length ? (
                      <ul className="space-y-2">
                        {automaticFlags.map((flag) => (
                          <li key={flag.id} className="flex items-start gap-2 text-xs text-red-800">
                            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                            <span><b>{flag.label}:</b> {flag.note}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-emerald-800">No automatic validation issues found.</p>
                    )}
                  </section>
                  <section className="rounded-xl border border-slate-200 bg-white p-5">
                    <h3 className="mb-1 text-sm font-semibold">Scrutiny flags</h3>
                    <p className="mb-3 text-xs text-slate-500">Tap a tag to flag it. Use the check to mark it verified or × to clear it. Add a note for each selected check.</p>
                    <div className="flex flex-wrap gap-2">
                      {verificationRules.map((rule) => {
                        const status = formValues[`verification_${rule.id}`] || "";
                        const note = status === "flagged"
                          ? "border-red-300 bg-red-50 text-red-800"
                          : status === "verified"
                            ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50";
                        return (
                          <div key={rule.id} className={`inline-flex max-w-full items-center rounded-full border ${note}`} title={rule.action}>
                            <button
                              type="button"
                              aria-label={`Flag ${rule.label}`}
                              aria-pressed={status === "flagged"}
                              onClick={() => updateVerificationStatus(rule, status === "flagged" ? "" : "flagged")}
                              className="flex min-w-0 items-center rounded-l-full px-3 py-1.5 text-xs font-medium"
                            >
                              {status === "flagged" ? <Flag size={13} className="mr-1.5 shrink-0" /> : status === "verified" ? <CheckCircle2 size={13} className="mr-1.5 shrink-0" /> : null}
                              <span className="truncate">{rule.label}</span>
                            </button>
                            {status && (
                              <>
                                {status !== "verified" && <button type="button" aria-label={`Mark ${rule.label} verified`} title="Mark verified" onClick={() => updateVerificationStatus(rule, "verified")} className="px-1.5 py-1.5 hover:opacity-70"><Check size={13} /></button>}
                                <button type="button" aria-label={`Clear ${rule.label}`} title="Clear" onClick={() => updateVerificationStatus(rule, "")} className="rounded-r-full px-1.5 py-1.5 hover:opacity-70"><X size={13} /></button>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <div className="mt-4 space-y-3">
                      {verificationRules.filter((rule) => formValues[`verification_${rule.id}`]).map((rule) => {
                        const noteField = `verification_note_${rule.id}`;
                        return (
                          <label key={rule.id} className="block">
                            <span className="mb-1 block text-xs font-medium text-slate-600">{rule.label} note</span>
                            <input
                              value={formValues[noteField]}
                              onChange={(event) => updateField(noteField, event.target.value)}
                              placeholder={rule.action}
                              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            />
                          </label>
                        );
                      })}
                      {!verificationRules.some((rule) => formValues[`verification_${rule.id}`]) && <p className="text-xs text-slate-500">No flags selected. Your notes will be saved with the form.</p>}
                    </div>
                  </section>
                  <section className="rounded-xl border border-slate-200 bg-white p-6">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold">Review OCR field candidates</h3>
                        <p className="mt-1 text-xs text-slate-500">Approve or reject each candidate. Existing form values will not be overwritten.</p>
                      </div>
                      {Object.keys(extractedFields).length > 0 && (
                        <button type="button" onClick={applyReviewedExtraction} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white">
                          Apply approved fields
                        </button>
                      )}
                    </div>
                    {Object.keys(extractedFields).length ? (
                      <div className="space-y-3">{Object.entries(extractedFields).map(([name, field]) => {
                        const value = ocrReviewValues[name] ?? field.value ?? "";
                        const alternatives = field.candidates || [];
                        const targetNames = field.form_fields || [];
                        const comparesName = targetNames.some((target) =>
                          ["electricity_bill_name", "passbook_name", "land_owner_name"].includes(target)
                        );
                        const mismatch = comparesName && formValues.aadhaar_name && value
                          && normalizePersonName(formValues.aadhaar_name) !== normalizePersonName(value);
                        const approved = Boolean(acceptedOCRFields[name] && !rejectedOCRFields[name]);
                        const rejected = Boolean(rejectedOCRFields[name]);
                        return (
                          <article key={name} className={`rounded-lg border p-4 ${rejected ? "border-slate-200 bg-slate-50 opacity-70" : mismatch ? "border-red-300 bg-red-50/50" : approved ? "border-emerald-300 bg-emerald-50/40" : "border-slate-200"}`}>
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold capitalize">{name.replaceAll("_", " ")}</span>
                                {field.review_required && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-900">Review required</span>}
                                {field.pattern_valid === false && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-medium text-red-800">Pattern check failed</span>}
                                {approved && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-800">Approved</span>}
                                {rejected && <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-700">Rejected</span>}
                              </div>
                              <span className="text-xs text-slate-600">
                                Field confidence {Math.round((field.confidence || 0) * 100)}%
                                {field.ocr_confidence !== null && field.ocr_confidence !== undefined
                                  ? ` · OCR ${Math.round(field.ocr_confidence)}%`
                                  : " · Embedded PDF text"}
                              </span>
                            </div>
                            {alternatives.length > 1 && (
                              <label className="mb-2 block text-xs text-slate-600">
                                Multiple values found. Select the correct candidate:
                                <select
                                  value={value}
                                  onChange={(event) => {
                                    setOcrReviewValues((current) => ({ ...current, [name]: event.target.value }));
                                    setAcceptedOCRFields((current) => ({ ...current, [name]: false }));
                                  }}
                                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5"
                                >
                                  <option value="">Choose a candidate</option>
                                  {alternatives.map((candidate, index) => <option key={`${candidate}-${index}`} value={candidate}>{name === "aadhaar_number" ? maskAadhaarNumbers(candidate) : candidate}</option>)}
                                </select>
                              </label>
                            )}
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                aria-label={`Review ${name.replaceAll("_", " ")}`}
                                type={name === "aadhaar_number" && !showAadhaarNumber ? "password" : "text"}
                                value={value}
                                onChange={(event) => {
                                  setOcrReviewValues((current) => ({ ...current, [name]: event.target.value }));
                                  setAcceptedOCRFields((current) => ({ ...current, [name]: false }));
                                  setRejectedOCRFields((current) => ({ ...current, [name]: false }));
                                }}
                                className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                              />
                              {name === "aadhaar_number" && (
                                <button type="button" onClick={() => setShowAadhaarNumber((shown) => !shown)} className="rounded border border-slate-300 px-2 py-2 text-xs">
                                  {showAadhaarNumber ? "Mask" : "Show"}
                                </button>
                              )}
                              {targetNames.length > 0 && <span className="text-[11px] text-slate-500">Form: {targetNames.join(", ")}</span>}
                              {!targetNames.length && <span className="text-[11px] text-slate-500">No matching form field</span>}
                            </div>
                            {mismatch && <p role="alert" className="mt-2 text-xs font-medium text-red-700">This source document name differs from the Aadhaar name. Keep the document-specific value and verify manually.</p>}
                            <details className="mt-2 text-[11px] text-slate-500">
                              <summary className="cursor-pointer">Evidence and source details</summary>
                              <p className="mt-1">Page {field.source_page || "—"} · Label match: {field.label_match ? "yes" : "no"} · Pattern valid: {field.pattern_valid === null ? "not checked" : field.pattern_valid ? "yes" : "no"} · Position evidence: {field.position_match ? "yes" : "not available"}</p>
                              <p>Raw OCR: {name === "aadhaar_number" ? maskAadhaarNumbers(field.raw_value) : field.raw_value || "—"}</p>
                              {field.bbox && <p>OCR bounding box: x {field.bbox.x}, y {field.bbox.y}, w {field.bbox.width}, h {field.bbox.height}</p>}
                            </details>
                            <div className="mt-3 flex justify-end gap-2">
                              <button type="button" disabled={!value || rejected} onClick={() => {
                                setAcceptedOCRFields((current) => ({ ...current, [name]: true }));
                                setRejectedOCRFields((current) => ({ ...current, [name]: false }));
                              }} className="rounded border border-emerald-300 px-3 py-1.5 text-xs font-medium text-emerald-800 disabled:opacity-40">Approve</button>
                              <button type="button" onClick={() => {
                                setRejectedOCRFields((current) => ({ ...current, [name]: true }));
                                setAcceptedOCRFields((current) => ({ ...current, [name]: false }));
                              }} className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700">Reject value</button>
                            </div>
                          </article>
                        );
                      })}</div>
                    ) : <div className="rounded-lg bg-slate-50 p-5 text-center text-sm text-slate-500"><CheckCircle2 size={22} className="mx-auto mb-2 text-slate-400" />{isOffline ? "OCR is unavailable offline. Use the document preview to enter details manually." : extraction?.classification?.status === "unknown" || extraction?.classification?.status === "ambiguous" ? "No fields extracted because this document is unknown or the classification is ambiguous. Select the correct type on the left and reprocess." : "Run OCR on an uploaded document to display extracted fields."}</div>}
                    {extraction?.missing_fields?.length > 0 && <div className="mt-4 flex items-start rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"><AlertTriangle size={17} className="mr-2 mt-0.5" />Missing: {extraction.missing_fields.join(", ")}</div>}
                  </section>
              </div>
              <section className={`mb-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border p-5 ${manualStatusGoToLogin ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-red-300 bg-red-50 text-red-900"}`}>
                <div>
                  <h3 className="text-sm font-semibold">Manual status</h3>
                  <p className="mt-1 text-xs">Automatically switches to Go to Login when all inputs except land records are filled. You can override it.</p>
                  <p className={`mt-2 text-base font-bold ${manualStatusGoToLogin ? "text-emerald-800" : "text-red-800"}`}>{manualStatusGoToLogin ? "Go to Login" : "Docs Missing"}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={manualStatusGoToLogin}
                  aria-label={manualStatusGoToLogin ? "Status: Go to Login" : "Status: Docs Missing"}
                  onClick={() => updateFields({
                    manual_status_go_to_login: manualStatusGoToLogin ? "No" : "Yes",
                    manual_status_user_set: true,
                  })}
                  className={`min-w-20 rounded-full px-4 py-2 text-sm font-bold text-white ${manualStatusGoToLogin ? "bg-emerald-700 hover:bg-emerald-800" : "bg-red-700 hover:bg-red-800"}`}
                >
                  {manualStatusGoToLogin ? "ON" : "OFF"}
                </button>
              </section>
            </div>
            <PrintableScrutinyForm values={formValues} groups={fieldGroups} rules={verificationRules} documents={documents} recordNotes={getVerificationNotes()} customerName={formValues.customer_name} signatureUrls={signaturePreviewUrls} />
            </>
          ) : <div className="flex h-full min-h-96 items-center justify-center text-sm text-slate-500">The form is loading. Try again in a moment.</div>}
        </main>
      </div>
      </>
      )}
    </AppShell>
  );
}
