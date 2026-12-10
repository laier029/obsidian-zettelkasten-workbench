import test from "node:test";
import assert from "node:assert/strict";
import { hasSearchablePdfText } from "../src/pdf/extraction";

test("searchable PDF status requires a meaningful text layer", () => {
  assert.equal(hasSearchablePdfText([{ text: "" }, { text: "  \n " }]), false);
  assert.equal(hasSearchablePdfText([{ text: "页码 1" }, { text: "图" }]), false);
  assert.equal(hasSearchablePdfText([{ text: "这是一段足以支持选择、定位和检索的正文文字，用于判断 PDF 是否具有可用文字层。" }]), true);
});
