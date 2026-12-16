import assert from "node:assert/strict";
import test from "node:test";
import {
  extractAddressArea,
  getElectricityCategoryOption,
  normalizeGmailAddress,
  preserveEnteredAddress,
} from "./formInputNormalization.mjs";

test("adds Gmail only when the user enters an address without a domain", () => {
  assert.equal(normalizeGmailAddress("  applicant  "), "applicant@gmail.com");
  assert.equal(normalizeGmailAddress("applicant@gmail.com"), "applicant@gmail.com");
  assert.equal(normalizeGmailAddress("applicant@example.com"), "applicant@example.com");
  assert.equal(normalizeGmailAddress(""), "");
});

test("extracts the first word after the first comma as the address area", () => {
  assert.equal(extractAddressArea("Door 12,  Lakshmi Nagar, Guntur"), "Lakshmi");
  assert.equal(extractAddressArea("Lakshmi Nagar"), "Lakshmi Nagar");
  assert.equal(extractAddressArea("Door 12, , Guntur"), "Door 12, , Guntur");
});

test("preserves a full manually entered address when lookup results arrive", () => {
  const enteredAddress = "12 Main Road, Lakshmi Nagar, Guntur";
  assert.equal(preserveEnteredAddress(enteredAddress, "Bhuvan result"), enteredAddress);
  assert.equal(preserveEnteredAddress("", "Bhuvan result"), "Bhuvan result");
});

test("shows only supported electricity category choices for legacy values", () => {
  assert.equal(getElectricityCategoryOption("Domestic"), "Domestic");
  assert.equal(getElectricityCategoryOption("LT-DOM"), "Domestic");
  assert.equal(getElectricityCategoryOption("DOM"), "Domestic");
  assert.equal(getElectricityCategoryOption("Commercial"), "Commercial");
  assert.equal(getElectricityCategoryOption("LT-COM"), "Commercial");
  assert.equal(getElectricityCategoryOption("COM"), "Commercial");
  assert.equal(getElectricityCategoryOption("Agricultural"), "");
});
