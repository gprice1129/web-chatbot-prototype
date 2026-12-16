export type {
  DatabaseConnection,
}

/*
 * Main Concept
 * -----------------------------------------------------------------------------
 * This file defines how any part of the system describes the database it
 * reaches. It names no database product. Whoever opens the connection decides
 * which product that is.
 */

/*
 * Idea: How a process reaches its database.
 */
interface DatabaseConnection {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}
