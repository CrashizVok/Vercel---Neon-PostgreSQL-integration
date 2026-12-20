import test from "node:test";
import assert from "node:assert/strict";
import { deriveTitle, parseId } from "../api/_lib/db.js";

test("parseId accepts positive integer ids and rejects other values", () => {
  assert.equal(parseId("42"), "42");
  assert.equal(parseId(7), "7");
  assert.equal(parseId("0"), null);
  assert.equal(parseId("1; DROP TABLE users"), null);
  assert.equal(parseId(""), null);
  assert.equal(parseId(undefined), null);
});

test("deriveTitle collapses whitespace and limits length", () => {
  assert.equal(deriveTitle("  Hello   world\nagain "), "Hello world again");
  assert.equal(deriveTitle("x".repeat(100)).length, 80);
  assert.equal(deriveTitle("   "), "New conversation");
});
