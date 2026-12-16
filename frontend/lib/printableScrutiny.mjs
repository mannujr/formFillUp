import { getDocumentTypeLabel } from "./documentLabels";
import { getMismatchedNameFields } from "./automaticVerification.mjs";

const omittedFieldNames = new Set([
  "serial_no",
  "page_no",
  "form_date",
  "customer_name",
  "aadhaar_name",
  "login_staff_signature",
  "assistant_signature",
]);

const associateFieldNames = new Set(["associate_name", "associate_mobile_number"]);
const printSectionTitles = {
  "Application and consumer details": "Application & Consumer Details",
  "Electricity details": "Electricity Details",
  "Bank details": "Bank Details",
  "Land record details": "Land Record Details",
  "GPS location and address": "GPS Location & Address",
  "Occupation and quotation": "Occupation & Quotation",
  "Co-applicant": "Co-applicant Details",
  "Notes and signatures": "Notes",
};
const htmlEntities = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  "\"": "&quot;",
  "'": "&#39;",
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => htmlEntities[character]);
}

function hasValue(value) {
  if (value === null || value === undefined || value === "") return false;
  if (typeof value === "object") return Boolean(value.file_name);
  return true;
}

function printValue(value) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return value.file_name || JSON.stringify(value);
  return String(value);
}

function fieldMarkup([label, name, type], values, mismatchedNameFields) {
  const classes = [
    "print-field",
    ["nearest_villages", "note"].includes(name) ? "print-field-wide" : "",
    mismatchedNameFields.has(name) ? "print-field-mismatch" : "",
  ].filter(Boolean).join(" ");
  const value = type === "documentStatus"
    ? `<span class="print-document-status ${values[name] === "received" ? "print-document-status-received" : "print-document-status-missing"}">${values[name] === "received" ? "Not Missing" : "Missing"}</span>`
    : escapeHtml(printValue(values[name]));
  return `<div class="${classes}"><dt>${escapeHtml(label)}</dt><dd>${value}</dd></div>`;
}

export function renderPrintableScrutinyMarkup({
  values,
  groups,
  rules = [],
  documents = [],
  recordNotes = [],
  customerName = "",
  signatureUrls = {},
}) {
  const selectedRules = rules.filter((rule) => values[`verification_${rule.id}`]);
  const reviewNotes = recordNotes.length
    ? recordNotes
    : selectedRules.map((rule) => {
      const status = values[`verification_${rule.id}`] === "flagged" ? "Flagged" : "Verified";
      const note = values[`verification_note_${rule.id}`] || rule.action;
      return `${rule.label} (${status}): ${note}`;
    });
  const displayCustomerName = customerName || values.customer_name || values.aadhaar_name || "";
  const trackingDetails = [
    ["Serial No.", values.serial_no],
    ["Page No.", values.page_no],
  ].filter(([, value]) => hasValue(value));
  const documentTypes = [...new Set(documents.map((document) => document.document_type))]
    .map(getDocumentTypeLabel);
  const mismatchedNameFields = new Set(getMismatchedNameFields(values));
  const associateName = values.associate_name;
  const associateMobile = values.associate_mobile_number;

  const associateMarkup = hasValue(associateName) || hasValue(associateMobile)
    ? `<section class="print-associate"><h2>Associate Details</h2><div class="print-associate-fields${hasValue(associateMobile) ? "" : " print-associate-fields-single"}">${hasValue(associateName) ? `<div class="print-associate-name"><span>Associate Name</span><strong>${escapeHtml(printValue(associateName))}</strong></div>` : ""}${hasValue(associateMobile) ? `<div class="print-associate-mobile"><span>Associate Mobile</span><strong>${escapeHtml(printValue(associateMobile))}</strong></div>` : ""}</div></section>`
    : "";

  const sectionsMarkup = groups.map((group) => {
    if (group.title === "Document availability") return "";
    const fields = group.fields.filter(([, name]) => (
      !omittedFieldNames.has(name)
      && !associateFieldNames.has(name)
      && hasValue(values[name])
      && !(name === "co_applicant_required" && values[name] !== "Yes")
    ));
    const includeCoApplicantRequirement = group.title === "Co-applicant"
      && values.co_applicant_required === "Yes"
      && !group.fields.some(([, name]) => name === "co_applicant_required");
    if (!fields.length && !includeCoApplicantRequirement) return "";

    const fieldsMarkup = fields.map((field) => fieldMarkup(field, values, mismatchedNameFields)).join("");
    const coApplicantMarkup = includeCoApplicantRequirement
      ? `<div class="print-field"><dt>Co-applicant Required</dt><dd>Yes</dd></div>`
      : "";
    return `<section class="print-section"><h2>${escapeHtml(printSectionTitles[group.title] || group.title)}</h2><dl class="print-fields">${fieldsMarkup}${coApplicantMarkup}</dl></section>`;
  }).join("");

  const reviewMarkup = reviewNotes.length
    ? `<section class="print-section"><h2>Review Checks</h2><ul class="print-review-list">${reviewNotes.map((note) => `<li class="${note.includes("(Flagged):") ? "print-review-flag" : ""}">${escapeHtml(note)}</li>`).join("")}</ul></section>`
    : "";
  const documentsMarkup = documentTypes.length
    ? `<section class="print-section"><h2>Documents Received</h2><p class="print-document-list">${escapeHtml(documentTypes.join(" · "))}</p></section>`
    : "";
  const loginSignatureMarkup = signatureUrls.login_staff_signature
    ? `<img src="${escapeHtml(signatureUrls.login_staff_signature)}" alt="Login staff signature">`
    : "";
  const assistantSignatureMarkup = signatureUrls.assistant_signature
    ? `<img src="${escapeHtml(signatureUrls.assistant_signature)}" alt="Assistant signature">`
    : "";
  const trackingMarkup = trackingDetails
    .map(([label, value]) => `<span>${escapeHtml(label)} ${escapeHtml(printValue(value))}</span>`)
    .join("");
  const dateMarkup = hasValue(values.form_date)
    ? `<span class="print-date"><b>Date</b><strong>${escapeHtml(printValue(values.form_date))}</strong></span>`
    : "";

  return `<header class="print-header"><div class="print-brand"><h1>5S ENERGY</h1><p>Consumer Application &amp; Verification Record</p></div>${dateMarkup}</header><div class="print-subheader"><strong>${displayCustomerName ? `Consumer: ${escapeHtml(displayCustomerName)}` : "Consumer Application"}</strong><div class="print-tracking">${trackingMarkup}</div></div><div class="print-sections">${associateMarkup}${sectionsMarkup}${reviewMarkup}${documentsMarkup}</div><footer class="print-footer"><span class="print-copy-label">5S ENERGY&nbsp; | &nbsp;Application review copy</span><div class="print-signatures"><div class="print-signature">${loginSignatureMarkup}<span>Login Staff Signature</span></div><div class="print-signature">${assistantSignatureMarkup}<span>Signature of Assistant</span></div></div></footer>`;
}
