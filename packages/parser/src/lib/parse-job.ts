export {
  run_parse_job,
}
export type {
  ParseJob,
  FileStatusRecorder,
}

import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import type { Logger } from "common";
import { FileStatus, type FileDbService } from "db";
import type { FileService } from "file_storage";
import type { PgBoss, ParseFileJob } from "job_queue";
import { parse_file } from "#lib/parser.js";

// The part of a queued job that parsing reads.
type ParseJob = Pick<PgBoss.Job<ParseFileJob>, "id" | "data">;

// Where the outcome of parsing a file is recorded.
type FileStatusRecorder = Pick<FileDbService, "update_file_status">;

// The most warnings one event lists. A file can give a great many.
const MAX_LOGGED_WARNINGS = 20;

// Parse one uploaded file, store its text beside it and record the outcome.
// A file that cannot be parsed is recorded as failed and reported, not thrown.
//
// TODO:[parser] throw a failure this job cannot handle, so the queue retries
// it: a failed read of the upload, write of the parsed text, or status update.
// Today each is recorded as a file that cannot be parsed. This needs a dead
// letter queue first, which pg-boss has: its handler would record the file as
// failed once the last retry fails. Without one the file would stay queued.
async function run_parse_job(
    job: ParseJob,
    files: FileService,
    file_db: FileStatusRecorder,
    logger: Logger): Promise<void> {
  const { file_id, mime_type, storage_key } = job.data;
  const job_logger = logger.child({ job_id: job.id, file_id });
  const parsed_storage_key = `${storage_key}_parsed.txt`;
  const started = performance.now();
  job_logger.info("parsing file", { mime_type });
  try {
    const input = await buffer(await files.read(storage_key));
    const { text, warnings } = await parse_file(input, mime_type);
    await files.write(Readable.from(Buffer.from(text, "utf-8")), parsed_storage_key);
    await file_db.update_file_status(file_id, FileStatus.PARSED);
    job_logger.info("file parsed", {
      parsed_storage_key,
      bytes: input.length,
      characters: text.trim().length,
      warnings: warnings.length,
      duration_ms: Math.round(performance.now() - started),
    });
    _report_warnings(warnings, job_logger);
  } catch (err) {
    job_logger.error("parse failed", { err });
    await _drop_parsed_file(files, parsed_storage_key, job_logger);
    await file_db.update_file_status(file_id, FileStatus.PARSE_FAILED, _message_of(err));
  }
}

// Report the warnings a file gave, when it gave any.
function _report_warnings(warnings: string[], logger: Logger): void {
  if (0 === warnings.length) return;
  logger.warn("file parsed with warnings", {
    distinct_warnings: warnings.slice(0, MAX_LOGGED_WARNINGS),
  });
}

// Remove what a failed parse may have stored, so a partial text is never
// taken for a parsed file. A removal that fails is reported, not thrown.
async function _drop_parsed_file(
    files: FileService, parsed_storage_key: string, logger: Logger): Promise<void> {
  try {
    await files.delete(parsed_storage_key);
  } catch (err) {
    logger.warn("parsed file cleanup failed", { parsed_storage_key, err });
  }
}

// What went wrong, as the text kept on the file's record.
function _message_of(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
