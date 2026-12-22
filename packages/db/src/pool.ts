export { make_pool };

import * as pg from "pg";
import { resolve_postgres_connection, type DatabaseConnection } from "common";

// What a client does on learning that the server ended a connection the pool
// was holding idle, as a database restart does. By then the pool has dropped
// that connection, and it opens another when one is next needed.
type ConnectionLostHandler = (err: Error) => void;

// A pool on a Postgres connection: the one the environment describes, unless
// another is given. The loss of an idle connection is handed to the client's
// handler. With no handler on the pool, it would end the process.
function make_pool(
    on_connection_lost: ConnectionLostHandler,
    connection: DatabaseConnection = resolve_postgres_connection()): pg.Pool {
  const pool = new pg.Pool(connection);
  pool.on("error", (err) => on_connection_lost(err));
  return pool;
}
