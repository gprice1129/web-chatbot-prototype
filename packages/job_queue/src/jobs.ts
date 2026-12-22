// TODO:[jobs] make this interface a port, as Logger is, so the job queue
// behind it can be switched. Callers would know a job queue only by what it
// does: start, stop, enqueue a job, register a handler. pg-boss would be one
// implementation. Today every function here takes the PgBoss object, and the
// PgBoss type is exported, so the callers are tied to pg-boss.
export {
  start_job_queue,
} from "./jobs/boss.js";
export type {
  PgBoss,
} from "./jobs/boss.js";

export {
  make_parse_queue,
  register_parser,
  enqueue_parse_job,
} from "./jobs/parse-file.js";
export type {
  ParseFileJob,
} from "./jobs/parse-file.js";

export {
  make_summarize_queues,
  register_summarizer,
  register_summarize_sweep,
  enqueue_summarize_job,
  schedule_summarize_sweep,
} from "./jobs/summarize.js";
export type {
  SummarizeChatJob,
} from "./jobs/summarize.js";
