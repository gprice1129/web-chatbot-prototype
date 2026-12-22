export {
  report_uncaught_errors,
}

import type { Logger } from "common";

/*
 * Main Concept
 * -----------------------------------------------------------------------------
 * An error that nothing catches ends the process. Left alone, the runtime
 * writes it to standard error as plain text, apart from the log. This file
 * has it written as one last event of the log.
 *
 * This is a last resort, not a way to handle errors. It changes where a crash
 * is written and nothing else. A failure that can be foreseen is handled
 * where something can be decided about it, so each of these events marks a
 * bug: a place that should have handled the error and did not.
 */

/*
 * Idea: Have an error that nothing catches reported as an event, then end the
 * process.
 *
 * (Logger) => void
 * A promise rejection that nothing handles is such an error. The process ends
 * with a failing status, as it would have without this.
 * Side Effect: listens for the process's uncaught errors, and ends the
 * process on the first
 * Public
 */
function report_uncaught_errors(logger: Logger): void {
  process.on("uncaughtException", (err, origin) => {
    logger.error("uncaught error", { err, origin });
    process.exit(1);
  });
}
