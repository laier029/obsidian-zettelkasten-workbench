import assert from "node:assert/strict";
import test from "node:test";
import { safeBinaryName } from "../src/core/file-names";

test("long EPUB filenames retain the EPUB extension", () => {
  const input = `${"很长的系统化交易文件名".repeat(20)}.epub`;
  const output = safeBinaryName(input);

  assert.equal(output.length, 120);
  assert.match(output, /\.epub$/i);
});

test("long PDF filenames retain the PDF extension", () => {
  const input = `${"technical-analysis-".repeat(20)}.PDF`;
  const output = safeBinaryName(input);

  assert.ok(output.length <= 120);
  assert.match(output, /\.PDF$/);
});

test("binary filenames are sanitized before truncation", () => {
  assert.equal(safeBinaryName("report: draft?.epub"), "report- draft-.epub");
});
