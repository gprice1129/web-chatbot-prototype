export { make_pool };

import * as pg from "pg";
import { resolve_postgres_connection } from "common";

// A pool on the Postgres connection the environment describes.
function make_pool(): pg.Pool {
  return new pg.Pool(resolve_postgres_connection());
}
