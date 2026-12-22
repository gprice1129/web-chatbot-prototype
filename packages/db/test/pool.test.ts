// pool.test.ts
//
// Exercises make_pool against the real database: when the server ends a
// connection the pool holds idle, the client's handler is told, and the pool
// goes on working.

import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { make_pool } from "db";
import { test_db_config } from "./harness.js";

// How to reach the scratch database, as make_pool takes it.
const connection = {
  host: test_db_config.host,
  port: test_db_config.port,
  user: test_db_config.app_user,
  password: test_db_config.app_password,
  database: test_db_config.database,
};

// Wait until the list holds something, or fail.
async function until_not_empty(list: unknown[]): Promise<void> {
  for (let tries = 0; tries < 200; tries++) {
    if (list.length > 0) return;
    await sleep(10);
  }
  assert.fail("nothing arrived in time");
}

describe("make_pool", () => {
  it("tells its client when the server ends an idle connection, and keeps working", async () => {
    const lost: Error[] = [];
    const pool = make_pool((err) => lost.push(err), connection);
    try {
      const idle = await pool.connect();
      const other = await pool.connect();
      const { rows } = await idle.query("SELECT pg_backend_pid() AS pid");
      idle.release();

      await other.query("SELECT pg_terminate_backend($1)", [rows[0].pid]);
      other.release();
      await until_not_empty(lost);

      assert.equal(lost.length, 1);
      assert.match(lost[0]!.message, /terminating connection/);
      const answer = await pool.query("SELECT 1 AS one");
      assert.equal(answer.rows[0].one, 1);
    } finally {
      await pool.end();
    }
  });
});
