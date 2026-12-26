/*
 * The intended exposed interface for the common package
 */

export type {
  Result,
} from "#common/result.js";

export {
  ok_or_throw,
  map_ok,
  map_error,
} from "#common/result.js";

export {
  separate_frontmatter,
  parse_frontmatter,
  as_list,
} from "#common/frontmatter.js";

export type {
  FrontmatterValue,
  FrontmatterMap,
} from "#common/frontmatter.js";

export {
  is_object,
  is_string,
  is_number,
  is_boolean,
  is_missing,
} from "#common/type-checker.js";

export {
  parse_boolean,
  parse_positive_int,
  parse_choice,
  parse_optional_text,
  parse_required_text,
  resolve_log_level,
  resolve_files_base_path,
  resolve_postgres_connection,
} from "#common/env.js";

export type {
  DatabaseConnection,
} from "#common/database.js";

export {
  read_secret,
} from "#common/secret.js";

export {
  LogLevel,
  resolve_fields,
  default_logger,
  recording_logger,
} from "#common/log.js";

export type {
  Logger,
  LogFields,
  LazyLogFields,
  LoggedEvent,
} from "#common/log.js";

export {
  iso_now,
  stopwatch,
  is_iso_time,
  parse_iso_date,
  parse_duration_ms,
} from "#common/time.js";

export {
  unless_aborted,
} from "#common/async.js";

export {
  distinct_values,
} from "#common/array.js";

export {
  read_text,
  find_files,
  list_files,
  is_descendant_path,
} from "#common/file.js";

export type {
  FindOptions,
  FileTree,
} from "#common/file.js";

export {
  read_markdown,
  find_markdown,
} from "#common/markdown.js";

export type {
  MarkdownDocument,
} from "#common/markdown.js";

export {
  DocumentAuthor,
  SectionStatus,
  DocumentWriteError,
  empty_document,
  find_document_template,
  load_document_templates,
  parse_document_sections,
  sections_written,
  write_section,
} from "#common/document.js";

export type {
  Document,
  DocumentTemplate,
  DocumentWrite,
  TemplateSection,
  TemplateGuidance,
} from "#common/document.js";

export {
  MimeType,
} from "#common/mime.js";
