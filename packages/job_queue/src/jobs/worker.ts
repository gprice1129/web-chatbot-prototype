export {
  reporting_failures,
}
export type {
  JobHandler,
}

import type PgBoss from "pg-boss";
import type { Logger } from "common";

// What a queue does with one of its jobs. Throwing fails the job, and the
// queue library runs it again while it has retries left.
type JobHandler<T> = (job: PgBoss.Job<T>) => Promise<void>;

// The worker the queue library runs on a queue: it gives the handler each job
// it is handed, in order, and stops at the first that fails. The library
// records a failed job in its own tables and says nothing, so the failure is
// reported here, then thrown on for the library to fail and retry the job.
function reporting_failures<T>(
  queue: string,
  handler: JobHandler<T>,
  logger: Logger,
): PgBoss.WorkHandler<T> {
  return async (jobs) => {
    for (const job of jobs) {
      await _run_job(queue, job, handler, logger);
    }
  };
}

// Give one job to its handler, reporting the error of a job that fails before
// throwing it on.
async function _run_job<T>(
  queue: string,
  job: PgBoss.Job<T>,
  handler: JobHandler<T>,
  logger: Logger,
): Promise<void> {
  try {
    await handler(job);
  } catch (err) {
    logger.error("job failed", { queue, job_id: job.id, err });
    throw err;
  }
}
