import { describe, it } from "node:test";
import * as assert from "node:assert/strict";

import { setTimeout as sleep } from "node:timers/promises";

import { iso_now, is_iso_time, parse_iso_date, parse_duration_ms, stopwatch } from "common";

describe("stopwatch", () => {
  it("gives whole milliseconds, from zero or just after", () => {
    const elapsed_ms = stopwatch();
    const first = elapsed_ms();
    assert.ok(Number.isInteger(first));
    assert.ok(first >= 0 && first < 1000, String(first));
  });

  it("gives the time since it was made, each time it is asked", async () => {
    const elapsed_ms = stopwatch();
    await sleep(40);
    const first = elapsed_ms();
    await sleep(40);
    const second = elapsed_ms();
    assert.ok(first >= 30, String(first));
    assert.ok(second >= first + 30, `${first} then ${second}`);
  });

  it("keeps its own start, apart from any other stopwatch", async () => {
    const earlier = stopwatch();
    await sleep(40);
    const later = stopwatch();
    assert.ok(earlier() >= later() + 30, `${earlier()} against ${later()}`);
  });
});

describe("is_iso_time", () => {
  it("accepts a time as iso_now writes one", () => {
    assert.equal(is_iso_time(iso_now()), true);
    assert.equal(is_iso_time("2026-08-06T10:00:00.000Z"), true);
  });

  it("refuses a time that does not exist", () => {
    for (const text of ["2026-02-30T10:00:00.000Z", "2026-13-01T10:00:00.000Z", "2026-08-06T25:00:00.000Z"]) {
      assert.equal(is_iso_time(text), false, text);
    }
  });

  it("refuses every other shape the Date built-in would accept", () => {
    for (const text of ["2026-08-06T10:00:00Z", "2026-08-06T10:00:00.000+00:00", "2026-08-06", "August 6, 2026", ""]) {
      assert.equal(is_iso_time(text), false, JSON.stringify(text));
    }
  });

  it("refuses what is not text", () => {
    for (const value of [undefined, null, 1786010400000, new Date()]) {
      assert.equal(is_iso_time(value), false, String(value));
    }
  });
});

describe("parse_iso_date", () => {
  it("reads a date in the one accepted shape as UTC midnight", () => {
    assert.equal(parse_iso_date("2026-08-06")?.toISOString(), "2026-08-06T00:00:00.000Z");
  });

  it("refuses a day past the end of its month rather than rolling it forward", () => {
    assert.equal(parse_iso_date("2026-02-30"), null);
  });

  it("refuses a month that does not exist", () => {
    assert.equal(parse_iso_date("2026-13-01"), null);
  });

  it("refuses every other shape the Date built-in would accept", () => {
    for (const text of ["2026-8-6", "August 6, 2026", "2026-08-06T10:00", "20260806", ""]) {
      assert.equal(parse_iso_date(text), null, JSON.stringify(text));
    }
  });

  it("refuses what is not text", () => {
    for (const value of [undefined, null, 20260806, true]) {
      assert.equal(parse_iso_date(value), null, String(value));
    }
  });
});

describe("parse_duration_ms", () => {
  it("reads a count and a unit as milliseconds", () => {
    assert.deepEqual(parse_duration_ms("15 seconds"), { ok: true, value: 15_000 });
    assert.deepEqual(parse_duration_ms("1 hour"), { ok: true, value: 3_600_000 });
    assert.deepEqual(parse_duration_ms("2 days"), { ok: true, value: 172_800_000 });
  });

  it("accepts a bare count as milliseconds", () => {
    assert.deepEqual(parse_duration_ms("250"), { ok: true, value: 250 });
  });

  it("ignores surrounding whitespace, the space before the unit, and its case", () => {
    assert.deepEqual(parse_duration_ms(" 30s "), { ok: true, value: 30_000 });
    assert.deepEqual(parse_duration_ms("5 Minutes"), { ok: true, value: 300_000 });
  });

  it("fails on unset or blank", () => {
    for (const raw of [undefined, "  "]) {
      const read = parse_duration_ms(raw);
      assert.equal(read.ok, false, `for ${JSON.stringify(raw)}`);
      assert.equal(read.ok ? "" : read.error, "expected a duration");
    }
  });

  it("fails on a missing count, an unknown unit, or a fraction, quoting what it got", () => {
    for (const raw of ["seconds", "10 fortnights", "1.5 hours", "-5 s"]) {
      const read = parse_duration_ms(raw);
      assert.equal(read.ok, false, `for "${raw}"`);
      assert.equal(read.ok ? "" : read.error, `expected a duration, got "${raw}"`);
    }
  });
});
