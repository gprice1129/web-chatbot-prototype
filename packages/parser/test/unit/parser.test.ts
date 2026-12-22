import { before, describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { MimeType } from "common";

import { parse_file } from "#lib/parser.js";

// The bytes of a file in test/fixtures.
function fixture(name: string): Buffer {
  return readFileSync(new URL(`../fixtures/${name}`, import.meta.url));
}

describe("parse_file", () => {
  // The PDF library can refuse the first PDF a process gives it, sound or not,
  // and reads the same file once it has been given any other. Giving it one
  // here keeps each test below from depending on which ran before it.
  before(async () => {
    await parse_file(Buffer.from("plain words"), MimeType.PDF).catch(() => {});
  });

  it("reads the text of a Word file", async () => {
    assert.deepEqual(await parse_file(fixture("plain.docx"), MimeType.DOCX), {
      text: "Hello parser\n\nSecond paragraph\n\n",
      warnings: [],
    });
  });

  it("gives each warning of a Word file once, in the order first met", async () => {
    const parsed = await parse_file(fixture("with_warnings.docx"), MimeType.DOCX);

    assert.deepEqual(parsed.warnings, [
      "An unrecognised element was ignored: w:mystery",
      "Unsupported break type: sparkle",
    ]);
  });

  it("leaves out the text inside an element the Word library does not recognise", async () => {
    const parsed = await parse_file(fixture("with_warnings.docx"), MimeType.DOCX);

    assert.equal(parsed.text, "Before\n\nBroken line\n\n");
  });

  it("reads the text of a PDF, page by page", async () => {
    assert.deepEqual(await parse_file(fixture("plain.pdf"), MimeType.PDF), {
      text: "\n\nHello parser\n\nSecond page",
      warnings: [],
    });
  });

  it("gives only blank lines for a PDF that holds no text", async () => {
    const parsed = await parse_file(fixture("no_text.pdf"), MimeType.PDF);

    assert.equal(parsed.text.trim(), "");
  });

  it("throws on a type it does not parse", async () => {
    await assert.rejects(parse_file(Buffer.from("plain words"), MimeType.TEXT),
      { message: "Unsupported mime type for parsing: text/plain" });
  });

  it("throws on bytes that are not a Word file", async () => {
    await assert.rejects(parse_file(Buffer.from("plain words"), MimeType.DOCX));
  });

  it("throws on bytes that are not a PDF", async () => {
    await assert.rejects(parse_file(Buffer.from("plain words"), MimeType.PDF),
      { name: "InvalidPDFException" });
  });
});
