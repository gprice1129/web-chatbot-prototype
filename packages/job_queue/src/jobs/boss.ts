export {
  start_job_queue,
}
export type {
  PgBoss,
}

import PgBoss from "pg-boss";
import { resolve_postgres_connection, type Logger } from "common";

// TODO:[jobs] guard pg-boss bootstrap with a postgres advisory lock so multiple
// processes do not race the schema migrations / queue creation. today the
// race is avoided externally: docker-compose gates `parser` on `app`'s
// healthcheck, which only goes green after the webserver finishes
// start_job_queue() + make_parse_queue(). that breaks down as soon as we run
// more than one webserver replica -- both replicas would race each other.
// the robust fix is to wrap boss.start() (and any createQueue calls) in
// `pg_advisory_lock(<constant>)` / `pg_advisory_unlock` so only one
// process at a time runs the bootstrap.
async function start_job_queue(logger: Logger): Promise<PgBoss> {
  // TODO:[jobs] add configuration
  // TODO:[jobs] look into running pg-boss on the db package's pool, through
  // its `db: { executeSql }` option, so this package reads no connection
  // settings of its own.
  const boss = new PgBoss(resolve_postgres_connection());
  boss.on("error", (err: Error) => logger.error("job queue error", { err }));
  await boss.start();
  return boss;
}
