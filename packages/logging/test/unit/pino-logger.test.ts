import { describe, it } from "node:test";
import * as assert from "node:assert/strict";

import { LogLevel, is_iso_time } from "common";

import { make_pino_logger, as_pino_logger, type PinoLogger } from "#logging/pino-logger.js";

type JsonObject = Record<string, unknown>;
type WrittenEvent = JsonObject;

// A PinoLogger at the given level, paired with the events it has written, each parsed from its line of JSON.
function pino_logger_at(level: LogLevel): { logger: PinoLogger; events: WrittenEvent[] } {
  const events: WrittenEvent[] = [];
  const destination = { write: (text: string) => void events.push(JSON.parse(text)) };
  const logger = make_pino_logger({ service: "parser", level }, destination);
  return { logger, events };
}

describe("a pino-backed Logger", () => {
  it("writes an event as one line holding its level, message and fields", () => {
    const { logger, events } = pino_logger_at(LogLevel.DEBUG);
    logger.info("file parsed", { file_id: "f1" });
    assert.equal(events.length, 1);
    assert.equal(events[0]?.["level"], "info");
    assert.equal(events[0]?.["msg"], "file parsed");
    assert.equal(events[0]?.["file_id"], "f1");
  });

  it("names the level of each kind of event", () => {
    const { logger, events } = pino_logger_at(LogLevel.DEBUG);
    logger.debug("a");
    logger.info("b");
    logger.warn("c");
    logger.error("d");
    assert.deepEqual(events.map((event) => event["level"]), ["debug", "info", "warn", "error"]);
  });

  it("stamps the service and an ISO 8601 time on every event", () => {
    const { logger, events } = pino_logger_at(LogLevel.INFO);
    logger.info("worker ready");
    assert.equal(events[0]?.["service"], "parser");
    const time = events[0]?.["time"];
    assert.ok(is_iso_time(time), `not an ISO 8601 time: ${String(time)}`);
  });

  it("keeps only events at or above its level", () => {
    const { logger, events } = pino_logger_at(LogLevel.WARN);
    logger.debug("a");
    logger.info("b");
    logger.warn("c");
    logger.error("d");
    assert.deepEqual(events.map((event) => event["msg"]), ["c", "d"]);
  });

  it("builds lazy fields for an event it keeps", () => {
    const { logger, events } = pino_logger_at(LogLevel.INFO);
    logger.info("file parsed", () => ({ file_id: "f1" }));
    assert.equal(events[0]?.["file_id"], "f1");
  });

  it("never builds lazy fields for an event it drops", () => {
    const { logger } = pino_logger_at(LogLevel.INFO);
    let built = 0;
    logger.debug("model trace", () => {
      built += 1;
      return {};
    });
    assert.equal(built, 0);
  });

  it("stamps a child's bindings on the child's events only", () => {
    const { logger, events } = pino_logger_at(LogLevel.INFO);
    logger.child({ job_id: "j1" }).info("file parsed");
    logger.info("worker ready");
    assert.equal(events[0]?.["job_id"], "j1");
    assert.equal("job_id" in (events[1] ?? {}), false);
  });

  it("writes an error under err with its message and stack", () => {
    const { logger, events } = pino_logger_at(LogLevel.INFO);
    logger.error("parse failed", { err: new Error("no such file") });
    const err = events[0]?.["err"] as JsonObject;
    assert.equal(err["message"], "no such file");
    assert.match(String(err["stack"]), /no such file/);
  });

  it("gives out the pino logger it writes through", () => {
    const { logger, events } = pino_logger_at(LogLevel.INFO);
    logger.pino.info({ file_id: "f1" }, "file parsed");
    logger.pino.debug("model trace");
    assert.equal(events.length, 1);
    assert.equal(events[0]?.["service"], "parser");
    assert.equal(events[0]?.["level"], "info");
    assert.equal(events[0]?.["file_id"], "f1");
  });

  it("views an existing pino logger, keeping its bindings and level", () => {
    const { logger, events } = pino_logger_at(LogLevel.INFO);
    const request = as_pino_logger(logger.pino.child({ request_id: "r1" }));
    request.info("file parsed", { file_id: "f1" });
    request.debug("model trace");
    assert.equal(events.length, 1);
    assert.equal(events[0]?.["service"], "parser");
    assert.equal(events[0]?.["request_id"], "r1");
    assert.equal(events[0]?.["file_id"], "f1");
  });

  it("writes what a fields function threw, and still writes the event", () => {
    const { logger, events } = pino_logger_at(LogLevel.INFO);
    logger.info("file parsed", () => {
      throw new Error("no such file");
    });
    assert.equal(events[0]?.["msg"], "file parsed");
    const thrown = events[0]?.["log_fields_error"] as JsonObject;
    assert.equal(thrown["message"], "no such file");
  });
});
