/*
 * The intended exposed interface for the logging package
 */

export {
  make_pino_logger,
  as_pino_logger,
} from "#logging/pino-logger.js";

export type {
  LogDestination,
  LoggingOptions,
  PinoLogger,
} from "#logging/pino-logger.js";
