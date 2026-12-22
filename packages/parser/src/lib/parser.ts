export {
  parse_file,
}
export type {
  ParsedFile,
}

import mammoth from "mammoth";
import pdf_parse from "pdf-parse";
import { MimeType, distinct_values } from "common";

// What a file held: its text, and each distinct thing the library that read
// it said it left out or could not handle.
interface ParsedFile {
  text: string;
  warnings: string[];
}

// TODO:[parser] replace pdf-parse with a current pdfjs-dist. pdf-parse bundles
// a 2018 pdf.js. It can refuse the first PDF a process gives it as invalid
// though the file is sound: 34 of 50 valid Ghostscript PDFs were, and none was
// once the process had parsed anything before it (2026-12-21). It also prints
// its warnings to stdout as plain text beside the JSON log, and turns a page
// that fails into empty text without a word. pdfjs-dist 6.5 read 50 such
// files first time, and its warnings can be turned off.
// TODO:[parser] the text of a Word file leaves out its headers and footnotes,
// with no warning. Decide whether the parsed text should hold them.
// The text of a PDF or Word file. Throws on any other type, and on a file its
// library cannot read.
async function parse_file(buffer: Buffer, mime_type: string): Promise<ParsedFile> {
  switch (mime_type) {
    case MimeType.PDF: {
      const result = await pdf_parse(buffer);
      return { text: result.text, warnings: [] };
    }
    case MimeType.DOCX: {
      const result = await mammoth.extractRawText({ buffer });
      return { text: result.value, warnings: distinct_values(result.messages.map((m) => m.message)) };
    }
    default:
      throw new Error(`Unsupported mime type for parsing: ${mime_type}`);
  }
}
