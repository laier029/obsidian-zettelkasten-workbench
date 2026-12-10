import test from "node:test";
import assert from "node:assert/strict";
import { suggestToc } from "../src/pdf/extraction";

test("directory entries use printed pages plus verified body anchors", () => {
  const pages = Array.from({ length: 30 }, (_, index) => ({ pdfPage: index + 1, text: "普通正文" }));
  pages[0].text = "目录\n第一章 起点 ........ 1\n第二章 方法 ........ 10\n第三章 实践 ........ 20";
  pages[4].text = "第一章 起点\n正文";
  pages[13].text = "第二章 方法\n正文";
  pages[23].text = "第三章 实践\n正文";
  pages[29].text = "正文提到第二章的方法，但这不是章节标题。";
  assert.deepEqual(suggestToc(pages), [
    { title: "第一章 起点", page: 5, level: 1 },
    { title: "第二章 方法", page: 14, level: 1 },
    { title: "第三章 实践", page: 24, level: 1 },
  ]);
});

test("sparse OCR chapter matches are rejected instead of becoming a partial outline", () => {
  const pages = [
    { pdfPage: 20, text: "第一章 起点" },
    { pdfPage: 40, text: "第三章 OCR 错字" },
    { pdfPage: 80, text: "第五章 另一个标题" },
    { pdfPage: 100, text: "第十二章 正文中的提及" },
  ];
  assert.deepEqual(suggestToc(pages), []);
});
