import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";

import { LogLevel, MimeType, recording_logger, type LoggedEvent } from "common";
import type { FileService } from "file_storage";

import { run_parse_job, type FileStatusRecorder, type ParseJob } from "#lib/parse-job.js";

// The bytes of a file in test/fixtures.
function fixture(name: string): Buffer {
  return readFileSync(new URL(`../fixtures/${name}`, import.meta.url));
}

// A job to parse the file stored under "upload".
function job_for(mime_type: string): ParseJob {
  return { id: "job-1", data: { file_id: "file-1", mime_type, storage_key: "upload" } };
}

// A file service that keeps its files in memory. Its delete can be made to fail.
function memory_files(stored: Record<string, Buffer>, delete_error?: Error) {
  const held = new Map(Object.entries(stored));
  const service: FileService = {
    backend: "memory",
    async read(storage_key) {
      const bytes = held.get(storage_key);
      if (undefined === bytes) throw new Error(`no file at ${storage_key}`);
      return Readable.from(bytes);
    },
    async write(stream, storage_key = "new") {
      const bytes = await buffer(stream);
      held.set(storage_key, bytes);
      return { storage_key, size_bytes: bytes.length, checksum_sha256: "" };
    },
    async delete(storage_key) {
      if (undefined !== delete_error) throw delete_error;
      held.delete(storage_key);
    },
  };
  return { service, held };
}

// A recorder that keeps each status it was given, as [file, status, error].
function status_recorder() {
  const statuses: unknown[][] = [];
  const recorder: FileStatusRecorder = {
    async update_file_status(file_id, status, parse_error = null) {
      statuses.push([file_id, status, parse_error]);
    },
  };
  return { recorder, statuses };
}

// The one event with the given message.
function event_named(events: LoggedEvent[], message: string): LoggedEvent {
  const found = events.filter((event) => message === event.message);
  assert.equal(found.length, 1, `expected one "${message}" event`);
  return found[0];
}

describe("run_parse_job", () => {
  it("stores the text beside the upload and records the file as parsed", async () => {
    const { service, held } = memory_files({ upload: fixture("plain.docx") });
    const { recorder, statuses } = status_recorder();

    await run_parse_job(job_for(MimeType.DOCX), service, recorder, recording_logger().logger);

    assert.equal(held.get("upload_parsed.txt")?.toString("utf-8"),
      "Hello parser\n\nSecond paragraph\n\n");
    assert.deepEqual(statuses, [["file-1", "parsed", null]]);
  });

  it("reports the parse with the job, the file, its size and its text length", async () => {
    const upload = fixture("plain.docx");
    const { service } = memory_files({ upload });
    const { logger, events } = recording_logger();

    await run_parse_job(job_for(MimeType.DOCX), service, status_recorder().recorder, logger);

    const { duration_ms, ...fields } = event_named(events, "file parsed").fields;
    assert.deepEqual(fields, {
      job_id: "job-1",
      file_id: "file-1",
      parsed_storage_key: "upload_parsed.txt",
      bytes: upload.length,
      characters: "Hello parser\n\nSecond paragraph".length,
      warnings: 0,
    });
    assert.equal(typeof duration_ms, "number");
    assert.deepEqual(events.map((event) => event.message), ["parsing file", "file parsed"]);
  });

  it("counts no characters for a file that holds only blank lines", async () => {
    const { service, held } = memory_files({ upload: fixture("blank.docx") });
    const { logger, events } = recording_logger();

    await run_parse_job(job_for(MimeType.DOCX), service, status_recorder().recorder, logger);

    assert.equal(held.get("upload_parsed.txt")?.toString("utf-8"), "\n\n\n\n");

    assert.equal(event_named(events, "file parsed").fields["characters"], 0);
  });

  it("reports the warnings a file gave", async () => {
    const { service } = memory_files({ upload: fixture("with_warnings.docx") });
    const { logger, events } = recording_logger();

    await run_parse_job(job_for(MimeType.DOCX), service, status_recorder().recorder, logger);

    assert.equal(event_named(events, "file parsed").fields["warnings"], 2);
    const warned = event_named(events, "file parsed with warnings");
    assert.equal(warned.level, LogLevel.WARN);
    assert.deepEqual(warned.fields["distinct_warnings"], [
      "An unrecognised element was ignored: w:mystery",
      "Unsupported break type: sparkle",
    ]);
  });

  it("records a file it cannot parse as failed, with why, and leaves no text", async () => {
    const { service, held } = memory_files({ upload: Buffer.from("plain words") });
    const { recorder, statuses } = status_recorder();
    const { logger, events } = recording_logger();

    await run_parse_job(job_for(MimeType.TEXT), service, recorder, logger);

    assert.deepEqual(statuses,
      [["file-1", "parse_failed", "Unsupported mime type for parsing: text/plain"]]);
    assert.equal(held.has("upload_parsed.txt"), false);
    const failed = event_named(events, "parse failed");
    assert.equal(failed.level, LogLevel.ERROR);
    assert.equal((failed.fields["err"] as Error).message,
      "Unsupported mime type for parsing: text/plain");
  });

  it("reports a cleanup that fails and still records the file as failed", async () => {
    const delete_error = new Error("disk gone");
    const { service } = memory_files({ upload: Buffer.from("plain words") }, delete_error);
    const { recorder, statuses } = status_recorder();
    const { logger, events } = recording_logger();

    await run_parse_job(job_for(MimeType.TEXT), service, recorder, logger);

    const cleanup = event_named(events, "parsed file cleanup failed");
    assert.equal(cleanup.level, LogLevel.WARN);
    assert.equal(cleanup.fields["err"], delete_error);
    assert.equal(cleanup.fields["parsed_storage_key"], "upload_parsed.txt");
    assert.equal(statuses.length, 1);
    assert.equal(statuses[0][1], "parse_failed");
  });
});
