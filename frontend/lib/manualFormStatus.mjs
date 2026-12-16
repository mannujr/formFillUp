export function isManualFormComplete(values, groups) {
  const applicableGroups = groups.filter((group) =>
    group.title !== "Land record details"
    && (group.title !== "Co-applicant" || Number(values.age) > 65)
  );
  const requiredFields = applicableGroups.flatMap((group) => group.fields);

  return requiredFields.every(([, name, type]) => {
    const value = values[name];
    if (type === "signature") return Boolean(value && typeof value === "object" && value.file_name);
    if (value === null || value === undefined) return false;
    if (typeof value === "string") return value.trim().length > 0;
    if (typeof value === "number") return Number.isFinite(value);
    return Boolean(value);
  });
}

export function wasManualFormStatusSet(values) {
  if (Object.prototype.hasOwnProperty.call(values, "manual_status_user_set")) {
    return values.manual_status_user_set === true;
  }
  return values.manual_status_go_to_login === "Yes" || values.manual_status_docs_missing === "Yes";
}
