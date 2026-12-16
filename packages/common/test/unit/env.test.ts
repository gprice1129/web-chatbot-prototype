import { describe, it } from "node:test";
import * as assert from "node:assert/strict";

import {
  LogLevel,
  parse_boolean,
  parse_positive_int,
  parse_choice,
  parse_optional_text,
  parse_required_text,
  resolve_log_level,
  resolve_files_base_path,
  resolve_postgres_connection,
} from "common";

// What `read` returns while the variable holds `value`, or is unset for undefined.
function with_env<T>(name: string, value: string | undefined, read: () => T): T {
  return with_env_vars({ [name]: value }, read);
}

// What `read` returns while each variable holds its value, or is unset for undefined.
function with_env_vars<T>(vars: Record<string, string | undefined>, read: () => T): T {
  const before = Object.keys(vars).map((name) => [name, process.env[name]] as const);
  try {
    for (const [name, value] of Object.entries(vars)) set_env(name, value);
    return read();
  } finally {
    for (const [name, value] of before) set_env(name, value);
  }
}

// Set the variable, or unset it for undefined.
function set_env(name: string, value: string | undefined): void {
  if (undefined === value) {
    delete process.env[name];
    return;
  }
  process.env[name] = value;
}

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

describe("parse_optional_text", () => {
  it("reads text, dropping surrounding whitespace", () => {
    assert.equal(parse_optional_text("/srv/data"), "/srv/data");
    assert.equal(parse_optional_text(" a b "), "a b");
  });

  it("reads unset or blank as null", () => {
    for (const raw of [undefined, "", "  "]) {
      assert.equal(parse_optional_text(raw), null, `for ${JSON.stringify(raw)}`);
    }
  });
});

describe("parse_required_text", () => {
  it("reads text, dropping surrounding whitespace", () => {
    assert.deepEqual(parse_required_text("/srv/data"), { ok: true, value: "/srv/data" });
    assert.deepEqual(parse_required_text(" a b "), { ok: true, value: "a b" });
  });

  it("fails on unset or blank", () => {
    for (const raw of [undefined, "", "  "]) {
      assert.deepEqual(parse_required_text(raw),
        { ok: false, error: "expected a value" },
        `for ${JSON.stringify(raw)}`);
    }
  });
});

describe("resolve_log_level", () => {
  it("reads unset or blank as info", () => {
    assert.equal(with_env("LOG_LEVEL", undefined, resolve_log_level), LogLevel.INFO);
    assert.equal(with_env("LOG_LEVEL", "  ", resolve_log_level), LogLevel.INFO);
  });

  it("reads each level by its name", () => {
    for (const level of Object.values(LogLevel)) {
      assert.equal(with_env("LOG_LEVEL", level, resolve_log_level), level);
    }
  });

  it("throws on any other word, naming the variable", () => {
    assert.throws(() => with_env("LOG_LEVEL", "silent", resolve_log_level),
      { message: 'LOG_LEVEL: expected one of debug, info, warn, error, got "silent"' });
  });
});

describe("resolve_files_base_path", () => {
  it("reads the path as it is written", () => {
    assert.equal(with_env("FILES_BASE_PATH", "/srv/files", resolve_files_base_path), "/srv/files");
  });

  it("throws on unset or blank, naming the variable", () => {
    for (const missing of [undefined, "  "]) {
      assert.throws(() => with_env("FILES_BASE_PATH", missing, resolve_files_base_path),
        { message: "FILES_BASE_PATH: expected a value" });
    }
  });
});

describe("resolve_postgres_connection", () => {
  // A complete set of connection variables.
  const complete = {
    PGHOST: "postgres",
    PGPORT: "5432",
    PGUSER: "app",
    PGPASSWORD: "s3cret",
    PGPASSWORD_FILE: undefined,
    PGDATABASE: "app_db",
  };

  it("reads each setting from its variable", () => {
    assert.deepEqual(with_env_vars(complete, resolve_postgres_connection), {
      host: "postgres",
      port: 5432,
      user: "app",
      password: "s3cret",
      database: "app_db",
    });
  });

  it("throws on an unset host, naming the variable", () => {
    const vars = { ...complete, PGHOST: undefined };
    assert.throws(() => with_env_vars(vars, resolve_postgres_connection),
      { message: "PGHOST: expected a value" });
  });

  it("throws on an unset port, naming the variable", () => {
    const vars = { ...complete, PGPORT: undefined };
    assert.throws(() => with_env_vars(vars, resolve_postgres_connection),
      { message: "PGPORT: expected a positive integer" });
  });

  it("throws on an unset user, naming the variable", () => {
    const vars = { ...complete, PGUSER: undefined };
    assert.throws(() => with_env_vars(vars, resolve_postgres_connection),
      { message: "PGUSER: expected a value" });
  });

  it("throws on an unset password, naming the variable", () => {
    const vars = { ...complete, PGPASSWORD: undefined };
    assert.throws(() => with_env_vars(vars, resolve_postgres_connection),
      { message: "PGPASSWORD: expected a value" });
  });

  it("throws on an unset database, naming the variable", () => {
    const vars = { ...complete, PGDATABASE: undefined };
    assert.throws(() => with_env_vars(vars, resolve_postgres_connection),
      { message: "PGDATABASE: expected a value" });
  });

  it("throws on a blank setting as on an unset one", () => {
    const vars = { ...complete, PGHOST: " " };
    assert.throws(() => with_env_vars(vars, resolve_postgres_connection),
      { message: "PGHOST: expected a value" });
  });

  it("throws on a port that is not a positive integer", () => {
    const vars = { ...complete, PGPORT: "five" };
    assert.throws(() => with_env_vars(vars, resolve_postgres_connection),
      { message: 'PGPORT: expected a positive integer, got "five"' });
  });
});
