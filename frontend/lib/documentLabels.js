export const documentTypes = [
  ["aadhaar", "Aadhaar"],
  ["pan", "PAN"],
  ["electricity_bill", "Electricity bill"],
  ["bank_passbook", "Bank passbook"],
  ["location_photo", "GPS location photo"],
  ["login_staff_signature", "Login staff signature"],
  ["assistant_signature", "Assistant signature"],
  ["land_record", "Land record"],
  ["co_applicant", "Co-applicant document"],
  ["unknown", "Other"],
];

const labelsByType = new Map(documentTypes);

export function getDocumentTypeLabel(type) {
  return labelsByType.get(type) || String(type || "unknown").replaceAll("_", " ");
}

export function getDocumentDisplayName(document) {
  return `${getDocumentTypeLabel(document.document_type)} — ${document.file_name || "Document"}`;
}
