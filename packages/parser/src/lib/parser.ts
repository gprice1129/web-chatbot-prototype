export {
  parse_file,
}

import mammoth from "mammoth";
import pdf_parse from "pdf-parse";

// TODO:[common] extract common utilities
const MIME_PDF = "application/pdf";
const MIME_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// TODO:[parser] replace pdf-parse with a current pdfjs-dist. pdf-parse bundles
// a 2018 pdf.js that threw on 46 of 50 valid Ghostscript PDFs (2026-12-16),
// prints its warnings to stdout as plain text beside the JSON log, and turns
// a page that fails into empty text without a word. pdfjs-dist 6.5 read all
// 50, and its warnings can be turned off.
async function parse_file(buffer: Buffer, mime_type: string): Promise<string> {
  switch (mime_type) {
    case MIME_PDF: {
      const result = await pdf_parse(buffer);
      return result.text;
    }
    case MIME_DOCX: {
      const result = await mammoth.extractRawText({ buffer });
      return result.value;
    }
    default:
      throw new Error(`Unsupported mime type for parsing: ${mime_type}`);
  }
}
