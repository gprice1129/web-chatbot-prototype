import { describe, it } from "node:test";
import * as assert from "node:assert/strict";

import { LogLevel, recording_logger, type Logger } from "common";
import {
  register_parser,
  register_summarizer,
  register_summarize_sweep,
  type PgBoss,
} from "job_queue";

type Job = PgBoss.Job<object>;
type Handler = (job: Job) => Promise<void>;
type Register = (boss: PgBoss, handler: Handler, logger: Logger) => Promise<void>;

// Each function that registers a handler, with the queue it registers on.
const REGISTRATIONS: { queue: string; register: Register }[] = [
  { queue: "parse_file", register: register_parser as Register },
  { queue: "summarize_chat", register: register_summarizer as Register },
  { queue: "summarize_sweep", register: register_summarize_sweep },
];

// A stand-in for the queue library. It keeps the worker registered on each
// queue, to be run by hand.
function fake_boss() {
  const workers = new Map<string, PgBoss.WorkHandler<object>>();
  const boss = {
    async work(queue: string, worker: PgBoss.WorkHandler<object>) {
      workers.set(queue, worker);
      return "worker-1";
    },
  } as unknown as PgBoss;
  return { boss, workers };
}

// A job as the queue library hands it over.
function job(id: string): Job {
  return { id, name: "any", data: {}, expireInSeconds: 900 };
}

// Register the handler on the parse queue and give back the worker the queue
// library would run.
async function parse_worker(handler: Handler, logger: Logger) {
  const { boss, workers } = fake_boss();
  await register_parser(boss, handler as Parameters<typeof register_parser>[1], logger);
  const worker = workers.get("parse_file");
  assert.ok(worker, "no worker was registered on parse_file");
  return worker;
}

describe("a registered handler", () => {
  it("is given each job of a batch, in order", async () => {
    const seen: string[] = [];
    const { logger } = recording_logger();
    const worker = await parse_worker(async (j) => { seen.push(j.id); }, logger);

    await worker([job("a"), job("b"), job("c")]);

    assert.deepEqual(seen, ["a", "b", "c"]);
  });

  it("logs nothing when every job succeeds", async () => {
    const { logger, events } = recording_logger();
    const worker = await parse_worker(async () => {}, logger);

    await worker([job("a"), job("b")]);

    assert.deepEqual(events, []);
  });

  it("has a failed job reported, then the same error thrown on", async () => {
    const failure = new Error("database is down");
    const { logger, events } = recording_logger();
    const worker = await parse_worker(async () => { throw failure; }, logger);

    await assert.rejects(worker([job("a")]), (err) => err === failure);

    assert.deepEqual(events, [{
      level: LogLevel.ERROR,
      message: "job failed",
      fields: { queue: "parse_file", job_id: "a", err: failure },
    }]);
  });

  it("is not given the jobs after one that failed", async () => {
    const seen: string[] = [];
    const { logger, events } = recording_logger();
    const worker = await parse_worker(async (j) => {
      seen.push(j.id);
      if ("b" === j.id) throw new Error("boom");
    }, logger);

    await assert.rejects(worker([job("a"), job("b"), job("c")]), /boom/);

    assert.deepEqual(seen, ["a", "b"]);
    assert.deepEqual(events.map((event) => event.fields?.["job_id"]), ["b"]);
  });
});

describe("each queue", () => {
  for (const { queue, register } of REGISTRATIONS) {
    it(`reports a failed job under ${queue}`, async () => {
      const { boss, workers } = fake_boss();
      const { logger, events } = recording_logger();
      await register(boss, async () => { throw new Error("boom"); }, logger);

      assert.deepEqual([...workers.keys()], [queue]);
      await assert.rejects(workers.get(queue)!([job("a")]), /boom/);

      assert.deepEqual(events.map((event) => [event.message, event.fields?.["queue"]]),
        [["job failed", queue]]);
    });
  }
});
