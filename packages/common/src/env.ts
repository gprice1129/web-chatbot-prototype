export {
  parse_boolean,
  parse_positive_int,
  parse_choice,
  resolve_log_level,
}

import { LogLevel } from "#common/log.js";
import { ok_or_throw, type Result } from "#common/result.js";

/*
 * Main Concept
 * -----------------------------------------------------------------------------
 * This file defines how configuration text is read into typed values. The raw
 * string an environment variable held comes in; reading either yields a usable
 * value or a Result error. The caller decides whether a bad value stops
 * startup or falls back, and attaches which variable it was reading.
 *
 * It also holds the readers of specific variables this system gives its
 * processes. Each of those knows its variable's name and throws on a bad
 * value.
 */

/*
 * Idea: Read a true/false flag. Unset or blank means the fallback.
 *
 * (string | undefined, boolean) => Result<boolean>
 * Pure
 * Public
 */
function parse_boolean(raw: string | undefined, fallback: boolean): Result<boolean> {
  if (raw === undefined || raw.trim() === "") return { ok: true, value: fallback };
  const text = raw.trim();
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
  if (raw === undefined || raw.trim() === "") {
    return { ok: false, error: "expected a positive integer" };
  }
  const n = Number(raw);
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
  if (raw === undefined || raw.trim() === "") return { ok: true, value: fallback };
  const text = raw.trim();
  const found = choices.find((choice) => choice === text);
  if (found === undefined) {
    return { ok: false, error: `expected one of ${choices.join(", ")}, got "${raw}"` };
  }
  return { ok: true, value: found };
}

/*
 * Idea: Read LOG_LEVEL, the least important level a process logs. Unset or
 * blank means info.
 *
 * (string | undefined) => LogLevel
 * Throws on any other word.
 * Pure
 * Public
 */
function resolve_log_level(raw: string | undefined): LogLevel {
  return ok_or_throw(parse_choice(raw, Object.values(LogLevel), LogLevel.INFO), "LOG_LEVEL");
}
