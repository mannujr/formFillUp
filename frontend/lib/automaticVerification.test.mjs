import assert from "node:assert/strict";
import test from "node:test";

import { getAutomaticVerificationFlags, getMismatchedNameFields } from "./automaticVerification.mjs";

const validLocationAndMobile = {
  latitude: "23.5",
  longitude: "85.1",
  mobile_number: "9876543210",
  email: "ravi@example.com",
};

test("flags unsupported category, absent coordinates, missing mobile, and missing email", () => {
  const flags = getAutomaticVerificationFlags({ electricity_category: "Agricultural" });

  assert.deepEqual(
    flags.map((flag) => flag.id),
    [
      "automatic_electricity_category",
      "automatic_gps_coordinates",
      "automatic_mobile_number",
      "automatic_email_missing",
    ],
  );
});

test("flags relevant name mismatches while ignoring PAN and bank-holder names", () => {
  const flags = getAutomaticVerificationFlags({
    ...validLocationAndMobile,
    electricity_category: "LT-DOM",
    aadhaar_name: "Ranjit Patel",
    pan_name: "Different PAN Name",
    bank_account_holder: "Different Bank Name",
    passbook_name: "Ranjit Patil",
    electricity_bill_name: "Anita Shah",
  });

  assert.deepEqual(
    flags.map((flag) => flag.id),
    ["automatic_name_mismatch", "automatic_completely_different_names"],
  );
  assert.match(flags[0].note, /Passbook name "Ranjit Patil"/);
  assert.doesNotMatch(flags[0].note, /PAN name|Bank account holder/);
  assert.match(flags[1].note, /Electricity bill name "Anita Shah"/);
  assert.deepEqual(
    getMismatchedNameFields({
      aadhaar_name: "Ranjit Patel",
      passbook_name: "Ranjit Patil",
      electricity_bill_name: "Anita Shah",
    }),
    ["electricity_bill_name", "passbook_name"],
  );
});

test("ignores normalized-equivalent, empty, and untracked name fields", () => {
  assert.deepEqual(
    getMismatchedNameFields({
      aadhaar_name: "Ranjit Patel",
      electricity_bill_name: " RANJIT-PATEL ",
      passbook_name: "",
      pan_name: "Different PAN Name",
    }),
    [],
  );
});

test("accepts domestic and commercial category names with valid contact and GPS", () => {
  for (const electricity_category of ["Domestic", "LT-DOM", "Commercial", "LT-COM"]) {
    const flags = getAutomaticVerificationFlags({
      ...validLocationAndMobile,
      electricity_category,
      aadhaar_name: "Ranjit Patel",
    });

    assert.deepEqual(flags, []);
  }
});

test("flags email only when it is not provided", () => {
  const missingEmailFlags = getAutomaticVerificationFlags({
    ...validLocationAndMobile,
    electricity_category: "Domestic",
    email: "",
  });
  const providedEmailFlags = getAutomaticVerificationFlags({
    ...validLocationAndMobile,
    electricity_category: "Domestic",
  });

  assert.deepEqual(missingEmailFlags.map((flag) => flag.id), ["automatic_email_missing"]);
  assert.deepEqual(providedEmailFlags, []);
});

test("flags only documents marked Missing by the availability toggles", () => {
  const flags = getAutomaticVerificationFlags({
    ...validLocationAndMobile,
    electricity_category: "Domestic",
    aadhaar_document_status: "missing",
    pan_document_status: "received",
    electricity_bill_document_status: "missing",
    passbook_document_status: "received",
    land_records_document_status: "received",
    gps_coordinates_document_status: "missing",
  });

  assert.deepEqual(
    flags.map((flag) => flag.id),
    [
      "automatic_missing_aadhaar_document_status",
      "automatic_missing_electricity_bill_document_status",
      "automatic_missing_gps_coordinates_document_status",
    ],
  );
  assert.match(flags[0].note, /Aadhaar is marked Missing/);
});
