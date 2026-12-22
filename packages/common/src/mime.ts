export {
  MimeType,
}

/*
 * Main Concept
 * -----------------------------------------------------------------------------
 * This file names the kinds of file the system handles, by MIME type. One
 * process records a file's type and another acts on it, so both must spell a
 * type the same way.
 */

/*
 * Idea: The MIME types the system names.
 */
enum MimeType {
  PDF = "application/pdf",
  DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  HTML = "text/html",
  TEXT = "text/plain",
  MARKDOWN = "text/markdown",
  JSON = "application/json",
}
