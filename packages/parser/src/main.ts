import { resolve_files_base_path, resolve_log_level, type Logger } from "common";
import { make_db_services, make_pool } from "db";
import { start_job_queue, register_parser } from "job_queue";
import { LocalFileService } from "file_storage";
import { make_pino_logger, report_uncaught_errors } from "logging";
import { run_parse_job } from "#lib/parse-job.js";

// Run the parse worker. A worker that cannot start is reported and the
// process ends with a failing status.
async function main(): Promise<void> {
  const logger = make_pino_logger({ service: "parser", level: resolve_log_level() });
  report_uncaught_errors(logger);
  try {
    await start_worker(logger);
  } catch (err) {
    logger.error("startup failed", { err });
    process.exit(1);
  }
}

// Connect to the database and the queue, then parse each file the queue hands
// over until the process is told to stop.
async function start_worker(logger: Logger): Promise<void> {
  const files_base_path = resolve_files_base_path();
  const db_logger = logger.child({ component: "database" });
  const db = make_db_services(make_pool(
    (err) => db_logger.warn("database connection lost", { err })));
  const boss = await start_job_queue(logger.child({ component: "job_queue" }));
  const files = new LocalFileService({ base_path: files_base_path });
  const parse_logger = logger.child({ component: "file_parser" });
  await register_parser(
    boss, (job) => run_parse_job(job, files, db.file_db, parse_logger), parse_logger);

  logger.info("worker ready", { files_base_path });

  // TODO:[parser] guard against a second signal, as the webserver does with
  // its shutting_down flag. A signal that arrives during shutdown runs this
  // again and closes the database a second time, which throws and is reported
  // as a failed shutdown.
  for (const sig of ["SIGINT", "SIGTERM"] as const) {
    process.on(sig, async () => {
      logger.info("shutting down", { signal: sig });
      try {
        await boss.stop();
        await db.close();
      } catch (err) {
        logger.error("shutdown failed", { err });
        process.exit(1);
      }
      process.exit(0);
    });
  }
}

await main();
