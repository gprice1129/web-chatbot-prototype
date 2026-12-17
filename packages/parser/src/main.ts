import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { resolve_files_base_path, resolve_log_level } from "common";
import { make_db_services, FileStatus } from "db";
import {
  type PgBoss,
  start_job_queue,
  register_parser,
  ParseFileJob,
} from "job_queue";
import { LocalFileService } from "file_storage";
import { make_pino_logger } from "logging";
import { parse_file } from "#lib/parser.js";

// The most warnings one event lists. A file can give a great many.
const MAX_LOGGED_WARNINGS = 20;

async function main(): Promise<void> {
  const logger = make_pino_logger({ service: "parser", level: resolve_log_level() });
  const db = make_db_services();
  const boss = await start_job_queue(logger.child({ component: "job_queue" }));
  const file_service = new LocalFileService({
    base_path: resolve_files_base_path(),
  });
  await register_parser(boss, async (jobs: PgBoss.Job<ParseFileJob>[]) => {
    for (const job of jobs) {
      const { file_id, mime_type, storage_key } = job.data;
      const job_logger = logger.child({ job_id: job.id, file_id });
      job_logger.info("parsing file", { mime_type });
      const parsed_storage_key = `${storage_key}_parsed.txt`;
      try {
        const input = await file_service.read(storage_key);
        const buf = await buffer(input);
        const { text, warnings } = await parse_file(buf, mime_type);
        await file_service.write(Readable.from(Buffer.from(text, "utf-8")),
          parsed_storage_key);
        await db.file_db.update_file_status(file_id, FileStatus.PARSED);
        job_logger.info("file parsed", { parsed_storage_key, warnings: warnings.length });
        if (warnings.length > 0) {
          job_logger.warn("file parsed with warnings", {
            distinct_warnings: warnings.slice(0, MAX_LOGGED_WARNINGS),
          });
        }
      } catch (err) {
        // Drop any partial parsed blob so a stale file is not treated as
        // success by downstream consumers.
        await file_service.delete(parsed_storage_key).catch(() => {});
        const msg = err instanceof Error ? err.message : String(err);
        job_logger.error("parse failed", { err });
        await db.file_db.update_file_status(file_id, FileStatus.PARSE_FAILED, msg);
      }
    }
  });

  logger.info("worker ready");

  for (const sig of ["SIGINT", "SIGTERM"] as const) {
    process.on(sig, async () => {
      logger.info("shutting down", { signal: sig });
      await boss.stop();
      await db.close();
      process.exit(0);
    });
  }
}

await main();
