export function normalizePersonName(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
}

const comparableNameFields = [
  ["Electricity bill", "electricity_bill_name"],
  ["Passbook", "passbook_name"],
  ["Land record", "land_owner_name"],
];

const trackedDocuments = [
  ["Aadhaar", "aadhaar_document_status"],
  ["PAN", "pan_document_status"],
  ["Electricity bill", "electricity_bill_document_status"],
  ["Passbook", "passbook_document_status"],
  ["Land records", "land_records_document_status"],
  ["GPS coordinates", "gps_coordinates_document_status"],
];

export function getMismatchedNameFields(values) {
  const normalizedAadhaarName = normalizePersonName(values.aadhaar_name);
  if (!normalizedAadhaarName) return [];

  return comparableNameFields
    .filter(([, field]) => {
      const normalizedName = normalizePersonName(values[field]);
      return normalizedName && normalizedName !== normalizedAadhaarName;
    })
    .map(([, field]) => field);
}

export function getAutomaticVerificationFlags(values) {
  const flags = [];
  const aadhaarName = String(values.aadhaar_name || "").trim();
  const normalizedAadhaarName = normalizePersonName(aadhaarName);
  const mismatchedNameFields = new Set(getMismatchedNameFields(values));

  if (normalizedAadhaarName) {
    const sourceNames = new Map();
    for (const [label, field] of comparableNameFields) {
      const value = String(values[field] || "").trim();
      const normalized = normalizePersonName(value);
      if (!mismatchedNameFields.has(field)) continue;
      const existing = sourceNames.get(normalized);
      if (existing) existing.labels.push(label);
      else sourceNames.set(normalized, { value, normalized, labels: [label] });
    }

    const mismatches = [...sourceNames.values()];
    if (mismatches.length) {
      flags.push({
        id: "automatic_name_mismatch",
        label: "Document name mismatch",
        action: "Correct or verify each document-specific name against Aadhaar.",
        note: `Aadhaar name "${aadhaarName}" differs from ${mismatches
          .map(({ value, labels }) => `${labels.join(" / ")} name "${value}"`)
          .join("; ")}.`,
      });

      const aadhaarTokens = new Set(normalizedAadhaarName.split(" ").filter((token) => token.length > 1));
      const unrelatedNames = mismatches.filter(({ normalized }) => (
        !normalized.split(" ").some((token) => token.length > 1 && aadhaarTokens.has(token))
      ));
      if (unrelatedNames.length) {
        flags.push({
          id: "automatic_completely_different_names",
          label: "Completely different document name",
          action: "Confirm the correct applicant and rectify the source document.",
          note: `No name parts match Aadhaar for ${unrelatedNames
            .map(({ value, labels }) => `${labels.join(" / ")} name "${value}"`)
            .join("; ")}.`,
        });
      }
    }
  }

  const category = String(values.electricity_category || "").trim();
  const categoryTokens = category.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean);
  const isDomestic = categoryTokens.some((token) => ["DOMESTIC", "DOM", "RESIDENTIAL"].includes(token))
    && !categoryTokens.includes("NON");
  const isCommercial = categoryTokens.some((token) => ["COMMERCIAL", "COMM", "COM"].includes(token));
  if (!isDomestic && !isCommercial) {
    flags.push({
      id: "automatic_electricity_category",
      label: "Unsupported electricity category",
      action: "Confirm the tariff is Domestic or Commercial.",
      note: category
        ? `Electricity category "${category}" is not recognized as Domestic or Commercial.`
        : "Electricity category is missing; enter Domestic or Commercial.",
    });
  }

  const latitudeText = String(values.latitude ?? "").trim();
  const longitudeText = String(values.longitude ?? "").trim();
  const latitude = Number(latitudeText);
  const longitude = Number(longitudeText);
  if (
    !latitudeText
    || !longitudeText
    || !Number.isFinite(latitude)
    || !Number.isFinite(longitude)
    || latitude < -90
    || latitude > 90
    || longitude < -180
    || longitude > 180
  ) {
    flags.push({
      id: "automatic_gps_coordinates",
      label: "GPS coordinates missing or invalid",
      action: "Enter a valid latitude and longitude.",
      note: latitudeText || longitudeText
        ? "GPS coordinates are incomplete or outside the valid latitude/longitude range."
        : "No GPS coordinates found; enter both latitude and longitude.",
    });
  }

  const mobileText = String(values.mobile_number || "").trim();
  const mobileDigits = mobileText.replace(/\D/g, "");
  const validMobile = mobileDigits.length === 10
    || (mobileDigits.length === 11 && mobileDigits.startsWith("0"))
    || (mobileDigits.length === 12 && mobileDigits.startsWith("91"));
  if (!validMobile) {
    flags.push({
      id: "automatic_mobile_number",
      label: "Consumer mobile number missing or invalid",
      action: "Enter a complete consumer mobile number.",
      note: mobileText
        ? "Consumer mobile number is incomplete or invalid."
        : "Consumer mobile number is missing.",
    });
  }

  if (!String(values.email || "").trim()) {
    flags.push({
      id: "automatic_email_missing",
      label: "Email address missing",
      action: "Enter an email address before completing the form.",
      note: "No email address was provided.",
    });
  }

  for (const [label, field] of trackedDocuments) {
    if (values[field] !== "missing") continue;
    flags.push({
      id: `automatic_missing_${field}`,
      label: `${label} missing`,
      action: `Confirm whether ${label.toLowerCase()} is missing.`,
      note: `${label} is marked Missing in Document availability.`,
    });
  }

  return flags;
}
