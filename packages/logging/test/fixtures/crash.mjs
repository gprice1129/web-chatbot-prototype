// A process that logs one event, then ends in the way its argument names.
import { make_pino_logger, report_uncaught_errors } from "#logging/logging.js";

const logger = make_pino_logger({ service: "crash", level: "info" });
report_uncaught_errors(logger);
logger.info("before the end");

const endings = {
  throw: () => setTimeout(() => { throw new Error("nothing catches this"); }, 1),
  reject: () => setTimeout(() => { void Promise.reject(new Error("nothing handles this")); }, 1),
  reject_with_text: () => setTimeout(() => { void Promise.reject("only text"); }, 1),
  reject_at_top_level: () => Promise.reject(new Error("rejected at the top level")),
  finish: () => {},
};

await endings[process.argv[2]]();
