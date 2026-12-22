export {
  make_parse_queue,
  register_parser,
  enqueue_parse_job,
}
export type {
  ParseFileJob,
}

import type PgBoss from "pg-boss";
import type { Logger } from "common";
import { reporting_failures, type JobHandler } from "./worker.js";

interface ParseFileJob {
  file_id: string;
  mime_type: string;
  storage_key: string;
}

async function make_parse_queue(boss: PgBoss): Promise<void> {
  return boss.createQueue(_QUEUE_PARSE_FILE);
}

// Run the handler on each parse job. A job that fails is reported to the
// logger.
async function register_parser(
  boss: PgBoss,
  handler: JobHandler<ParseFileJob>,
  logger: Logger,
): Promise<void> {
  await boss.work<ParseFileJob>(
    _QUEUE_PARSE_FILE, reporting_failures(_QUEUE_PARSE_FILE, handler, logger));
}

async function enqueue_parse_job(boss: PgBoss, job: ParseFileJob): Promise<void> {
  await boss.send(_QUEUE_PARSE_FILE, job);
}

const _QUEUE_PARSE_FILE = "parse_file";
