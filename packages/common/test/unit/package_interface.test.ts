import { describe, it } from "node:test";
import * as assert from "node:assert/strict";

/*
 * These tests are for documenting the intended interface. 
 */

describe("the common package interface", () => {
  it("offers exactly what the barrel exports", async () => {
    const surface = Object.keys(await import("common")).sort();
    assert.deepEqual(surface, [
      "DocumentAuthor",
      "DocumentWriteError",
      "LogLevel",
      "MimeType",
      "SectionStatus",
      "as_list",
      "default_logger",
      "distinct_values",
      "empty_document",
      "find_document_template",
      "find_files",
      "find_markdown",
      "is_boolean",
      "is_descendant_path",
      "is_iso_time",
      "is_missing",
      "is_number",
      "is_object",
      "is_string",
      "iso_now",
      "list_files",
      "load_document_templates",
      "map_error",
      "map_ok",
      "ok_or_throw",
      "parse_boolean",
      "parse_choice",
      "parse_document_sections",
      "parse_duration_ms",
      "parse_frontmatter",
      "parse_iso_date",
      "parse_optional_text",
      "parse_positive_int",
      "parse_required_text",
      "read_markdown",
      "read_secret",
      "read_text",
      "recording_logger",
      "resolve_fields",
      "resolve_files_base_path",
      "resolve_log_level",
      "resolve_postgres_connection",
      "sections_written",
      "separate_frontmatter",
      "stopwatch",
      "unless_aborted",
      "write_section",
    ]);
  });

  it("refuses a module inside the package, reached by name", async () => {
    await assert.rejects(
      () => import("common/frontmatter.js"),
      (err: NodeJS.ErrnoException) => "ERR_PACKAGE_PATH_NOT_EXPORTED" === err.code);
  });

  it("refuses the build directory, reached by name", async () => {
    await assert.rejects(
      () => import("common/build/frontmatter.js"),
      (err: NodeJS.ErrnoException) => "ERR_PACKAGE_PATH_NOT_EXPORTED" === err.code);
  });

  it("keeps the underscored productions out of the barrel", async () => {
    const surface = Object.keys(await import("common"));
    assert.deepEqual(surface.filter((name) => name.startsWith("_")), []);
  });
});
