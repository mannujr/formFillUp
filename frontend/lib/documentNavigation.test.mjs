import assert from "node:assert/strict";
import test from "node:test";
import { getAdjacentImage, getImageDocuments } from "./documentNavigation.mjs";

test("filters document lists to image previews", () => {
  const documents = [
    { id: "jpg", file_name: "front.JPG" },
    { id: "png", file_name: "back.png", mime_type: "application/octet-stream" },
    { id: "pdf", file_name: "bill.pdf", mime_type: "application/pdf" },
  ];

  assert.deepEqual(getImageDocuments(documents).map((document) => document.id), ["jpg", "png"]);
});

test("navigates between images and disables movement beyond either end", () => {
  const images = [
    { id: "first", file_name: "first.jpg" },
    { id: "second", file_name: "second.png" },
  ];

  assert.equal(getAdjacentImage(images, "first", -1), null);
  assert.equal(getAdjacentImage(images, "first", 1), images[1]);
  assert.equal(getAdjacentImage(images, "second", -1), images[0]);
  assert.equal(getAdjacentImage(images, "second", 1), null);
  assert.equal(getAdjacentImage(images, "missing", 1), null);
});
