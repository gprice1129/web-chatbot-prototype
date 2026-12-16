export {
  parse_boolean,
  parse_positive_int,
  parse_choice,
  parse_optional_text,
  parse_required_text,
  resolve_log_level,
  resolve_files_base_path,
  resolve_postgres_connection,
}

import type { DatabaseConnection } from "#common/database.js";
import { LogLevel } from "#common/log.js";
import { ok_or_throw, type Result } from "#common/result.js";
import { read_secret } from "#common/secret.js";

/*
 * Main Concept
 * -----------------------------------------------------------------------------
 * This file defines how configuration text is read into typed values. The raw
 * string an environment variable held comes in; reading either yields a usable
 * value or a Result error. The caller decides whether a bad value stops
 * startup or falls back, and attaches which variable it was reading.
 *
 * It also holds the readers of specific variables this system gives more than
 * one of its processes. Each of those reads the environment itself, so its
 * caller names no variable, and throws on a bad value.
 */

/*
 * Idea: Read a true/false flag. Unset or blank means the fallback.
 *
 * (string | undefined, boolean) => Result<boolean>
 * Pure
 * Public
 */
function parse_boolean(raw: string | undefined, fallback: boolean): Result<boolean> {
  const text = parse_optional_text(raw);
  if (text === null) return { ok: true, value: fallback };
  if (text === "true") return { ok: true, value: true };
  if (text === "false") return { ok: true, value: false };
  return { ok: false, error: `expected true or false, got "${raw}"` };
}

/*
 * Idea: Read a required positive integer.
 *
 * (string | undefined) => Result<number>
 * Pure
 * Public
 */
function parse_positive_int(raw: string | undefined): Result<number> {
  const text = parse_optional_text(raw);
  if (text === null) return { ok: false, error: "expected a positive integer" };
  const n = Number(text);
  if (!Number.isInteger(n) || n <= 0) {
    return { ok: false, error: `expected a positive integer, got "${raw}"` };
  }
  return { ok: true, value: n };
}

/*
 * Idea: Read one word out of a fixed set. Unset or blank means the fallback.
 *
 * (string | undefined, readonly T[], T) => Result<T>
 * Pure
 * Public
 */
function parse_choice<T extends string>(
    raw: string | undefined, choices: readonly T[], fallback: T): Result<T> {
  const text = parse_optional_text(raw);
  if (text === null) return { ok: true, value: fallback };
  const found = choices.find((choice) => choice === text);
  if (found === undefined) {
    return { ok: false, error: `expected one of ${choices.join(", ")}, got "${raw}"` };
  }
  return { ok: true, value: found };
}

/*
 * Idea: Read text that may be missing. Unset and blank both count as missing.
 *
 * (string | undefined) => string | null
 * Surrounding whitespace is dropped.
 * Pure
 * Public
 */
function parse_optional_text(raw: string | undefined): string | null {
  if (raw === undefined) return null;
  const text = raw.trim();
  if (text === "") return null;
  return text;
}

/*
 * Idea: Read text that must be there. Unset or blank is an error.
 *
 * (string | undefined) => Result<string>
 * Surrounding whitespace is dropped.
 * Pure
 * Public
 */
function parse_required_text(raw: string | undefined): Result<string> {
  const text = parse_optional_text(raw);
  if (text === null) return { ok: false, error: "expected a value" };
  return { ok: true, value: text };
}

/*
 * Idea: Read LOG_LEVEL, the least important level a process logs. Unset or
 * blank means info.
 *
 * () => LogLevel
 * Throws on any other word.
 * Side Effect: reads the environment
 * Public
 */
function resolve_log_level(): LogLevel {
  const raw = process.env["LOG_LEVEL"];
  return ok_or_throw(parse_choice(raw, Object.values(LogLevel), LogLevel.INFO), "LOG_LEVEL");
}

/*
 * Idea: Read FILES_BASE_PATH, the directory uploaded files are kept in.
 *
 * () => string
 * Throws when it is unset or blank.
 * Side Effect: reads the environment
 * Public
 */
function resolve_files_base_path(): string {
  return ok_or_throw(parse_required_text(process.env["FILES_BASE_PATH"]), "FILES_BASE_PATH");
}

/*
 * Idea: Read how to reach the Postgres database, from PGHOST, PGPORT, PGUSER,
 * PGDATABASE and the PGPASSWORD secret.
 *
 * () => DatabaseConnection
 * Throws when a setting is unset or blank, or PGPORT is not a positive integer.
 * Side Effect: reads the environment, and the file a secret is kept in
 * Public
 */
function resolve_postgres_connection(): DatabaseConnection {
  return {
    host: ok_or_throw(parse_required_text(process.env["PGHOST"]), "PGHOST"),
    port: ok_or_throw(parse_positive_int(process.env["PGPORT"]), "PGPORT"),
    user: ok_or_throw(parse_required_text(process.env["PGUSER"]), "PGUSER"),
    password: ok_or_throw(parse_required_text(read_secret("PGPASSWORD")), "PGPASSWORD"),
    database: ok_or_throw(parse_required_text(process.env["PGDATABASE"]), "PGDATABASE"),
  };
}
