import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

type WrittenEvent = Record<string, unknown>;

interface Ended {
  status: number | null;
  events: WrittenEvent[];
  standard_error: string;
}

const CRASH_SCRIPT = fileURLToPath(new URL("../fixtures/crash.mjs", import.meta.url));

// Run a process that reports its uncaught errors and ends in the named way.
// Gives back its exit status, the events it wrote, and its standard error.
function end_process_by(ending: string): Ended {
  const ended = spawnSync(process.execPath, [CRASH_SCRIPT, ending], { encoding: "utf-8" });
  const lines = ended.stdout.split("\n").filter((line) => "" !== line);
  return {
    status: ended.status,
    events: lines.map((line) => JSON.parse(line) as WrittenEvent),
    standard_error: ended.stderr,
  };
}

// The message of the error an event carries.
function error_message_of(event: WrittenEvent | undefined): unknown {
  return (event?.["err"] as WrittenEvent | undefined)?.["message"];
}

describe("a process that reports its uncaught errors", () => {
  it("writes an error nothing catches as its last event, then fails", () => {
    const { status, events, standard_error } = end_process_by("throw");

    assert.equal(status, 1);
    assert.deepEqual(events.map((event) => event["msg"]), ["before the end", "uncaught error"]);
    assert.equal(events[1]?.["level"], "error");
    assert.equal(events[1]?.["origin"], "uncaughtException");
    assert.equal(error_message_of(events[1]), "nothing catches this");
    assert.equal(standard_error, "");
  });

  it("does the same for a promise rejection nothing handles", () => {
    const { status, events, standard_error } = end_process_by("reject");

    assert.equal(status, 1);
    assert.deepEqual(events.map((event) => event["msg"]), ["before the end", "uncaught error"]);
    assert.equal(events[1]?.["origin"], "unhandledRejection");
    assert.equal(error_message_of(events[1]), "nothing handles this");
    assert.equal(standard_error, "");
  });

  it("reports a rejection whose reason is not an error", () => {
    const { status, events, standard_error } = end_process_by("reject_with_text");

    assert.equal(status, 1);
    assert.equal(events[1]?.["msg"], "uncaught error");
    assert.match(JSON.stringify(events[1]?.["err"]), /only text/);
    assert.equal(standard_error, "");
  });

  it("reports a rejection at the top level of the starting file", () => {
    const { status, events, standard_error } = end_process_by("reject_at_top_level");

    assert.equal(status, 1);
    assert.equal(events[1]?.["msg"], "uncaught error");
    assert.equal(error_message_of(events[1]), "rejected at the top level");
    assert.equal(standard_error, "");
  });

  it("leaves a process that ends normally alone", () => {
    const { status, events, standard_error } = end_process_by("finish");

    assert.equal(status, 0);
    assert.deepEqual(events.map((event) => event["msg"]), ["before the end"]);
    assert.equal(standard_error, "");
  });
});
