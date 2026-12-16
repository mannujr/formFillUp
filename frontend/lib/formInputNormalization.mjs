export function normalizeGmailAddress(value) {
  const address = String(value || "").trim();
  if (!address || address.includes("@")) return address;
  return `${address}@gmail.com`;
}

export function extractAddressArea(value) {
  const address = String(value || "").trim();
  const commaIndex = address.indexOf(",");
  if (commaIndex < 0) return address;

  const area = address.slice(commaIndex + 1).trim().match(/^[^,\s]+/)?.[0] || "";
  return area.replace(/^[.;:]+|[.;:]+$/g, "") || address;
}

export function preserveEnteredAddress(enteredAddress, lookupAddress) {
  return String(enteredAddress || "").trim() ? enteredAddress : lookupAddress;
}

export function getElectricityCategoryOption(value) {
  const category = String(value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (["DOMESTIC", "RESIDENTIAL", "DOM", "LTDOM"].includes(category)) return "Domestic";
  if (["COMMERCIAL", "COMM", "COM", "LTCOM"].includes(category)) return "Commercial";
  return "";
}
