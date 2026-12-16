import { describe, it } from "node:test";
import * as assert from "node:assert/strict";

import {
  LogLevel,
  parse_boolean,
  parse_positive_int,
  parse_choice,
  resolve_log_level,
} from "common";

describe("parse_boolean", () => {
  it("reads unset or blank as the fallback", () => {
    assert.deepEqual(parse_boolean(undefined, false), { ok: true, value: false });
    assert.deepEqual(parse_boolean("  ", true), { ok: true, value: true });
  });

  it("reads true and false, ignoring surrounding whitespace", () => {
    assert.deepEqual(parse_boolean("true", false), { ok: true, value: true });
    assert.deepEqual(parse_boolean(" false ", true), { ok: true, value: false });
  });

  it("fails on anything else, quoting what it got", () => {
    assert.deepEqual(parse_boolean("yes", false),
      { ok: false, error: 'expected true or false, got "yes"' });
  });
});

describe("parse_positive_int", () => {
  it("reads a positive integer", () => {
    assert.deepEqual(parse_positive_int("5"), { ok: true, value: 5 });
  });

  it("fails on unset or blank", () => {
    for (const raw of [undefined, "  "]) {
      assert.deepEqual(parse_positive_int(raw),
        { ok: false, error: "expected a positive integer" },
        `for ${JSON.stringify(raw)}`);
    }
  });

  it("fails on zero, negatives, fractions and text, quoting what it got", () => {
    for (const raw of ["0", "-3", "1.5", "many"]) {
      assert.deepEqual(parse_positive_int(raw),
        { ok: false, error: `expected a positive integer, got "${raw}"` });
    }
  });
});

describe("parse_choice", () => {
  const sizes = ["small", "large"] as const;

  it("reads unset or blank as the fallback", () => {
    assert.deepEqual(parse_choice(undefined, sizes, "small"), { ok: true, value: "small" });
    assert.deepEqual(parse_choice("  ", sizes, "large"), { ok: true, value: "large" });
  });

  it("reads one of the choices, ignoring surrounding whitespace", () => {
    assert.deepEqual(parse_choice("large", sizes, "small"), { ok: true, value: "large" });
    assert.deepEqual(parse_choice(" small ", sizes, "large"), { ok: true, value: "small" });
  });

  it("fails on any other word, naming the choices and quoting what it got", () => {
    assert.deepEqual(parse_choice("medium", sizes, "small"),
      { ok: false, error: 'expected one of small, large, got "medium"' });
  });

  it("tells a choice from the same word in another case", () => {
    assert.deepEqual(parse_choice("Large", sizes, "small"),
      { ok: false, error: 'expected one of small, large, got "Large"' });
  });
});

describe("resolve_log_level", () => {
  it("reads unset or blank as info", () => {
    assert.equal(resolve_log_level(undefined), LogLevel.INFO);
    assert.equal(resolve_log_level("  "), LogLevel.INFO);
  });

  it("reads each level by its name", () => {
    for (const level of Object.values(LogLevel)) {
      assert.equal(resolve_log_level(level), level);
    }
  });

  it("throws on any other word, naming the variable", () => {
    assert.throws(() => resolve_log_level("silent"),
      { message: 'LOG_LEVEL: expected one of debug, info, warn, error, got "silent"' });
  });
});
