import assert from "node:assert/strict";
import test from "node:test";
import { isManualFormComplete, wasManualFormStatusSet } from "./manualFormStatus.mjs";

const groups = [
  { title: "Applicant", fields: [["Name", "name"], ["Mobile", "mobile"]] },
  { title: "Land record details", fields: [["Plot", "plot"]] },
  { title: "Co-applicant", fields: [["Co-applicant name", "co_applicant_name"]] },
  { title: "Signatures", fields: [["Signature", "signature", "signature"]] },
];

test("ignores land records and disabled co-applicant fields when checking completion", () => {
  assert.equal(isManualFormComplete({
    name: "Ravi",
    mobile: "9876543210",
    age: "40",
    signature: { file_name: "signed.png" },
  }, groups), true);
});

test("requires every applicable field, including co-applicant details over age 65", () => {
  const values = {
    name: "Ravi",
    mobile: "9876543210",
    age: "70",
    co_applicant_name: "",
    signature: { file_name: "signed.png" },
  };
  assert.equal(isManualFormComplete(values, groups), false);
  assert.equal(isManualFormComplete({ ...values, co_applicant_name: "Sita" }, groups), true);
});

test("uses the explicit override marker instead of mistaking auto status for a manual override", () => {
  assert.equal(wasManualFormStatusSet({
    manual_status_user_set: false,
    manual_status_go_to_login: "Yes",
  }), false);
  assert.equal(wasManualFormStatusSet({
    manual_status_user_set: true,
    manual_status_go_to_login: "No",
  }), true);
});

test("migrates older manual status values without an override marker", () => {
  assert.equal(wasManualFormStatusSet({ manual_status_go_to_login: "Yes" }), true);
  assert.equal(wasManualFormStatusSet({ manual_status_docs_missing: "Yes" }), true);
  assert.equal(wasManualFormStatusSet({ manual_status_go_to_login: "No" }), false);
});
