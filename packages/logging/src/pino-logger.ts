export {
  make_pino_logger,
  as_pino_logger,
}
export type {
  LogDestination,
  LoggingOptions,
  PinoLogger,
}

import {
  pino,
  destination as pino_destination,
  stdSerializers,
  stdTimeFunctions,
  type DestinationStream,
  type Logger as Pino,
} from "pino";

import {
  LogLevel,
  resolve_fields,
  type LazyLogFields,
  type Logger,
} from "common";

/*
 * Main Concept
 * -----------------------------------------------------------------------------
 * This file backs the system's Logger port with pino. A process builds one
 * Logger at startup. Every Logger handed to a component is that one, one of
 * its children, or a view of a pino child that a framework made from it.
 *
 * Each kept event is written as one line of JSON. Collecting the lines of
 * several processes is left to whatever runs them.
 */

/*
 * Idea: What a process decides about its log at startup.
 *
 * `service` names the process on every event it writes.
 */
interface LoggingOptions {
  service: string;
  level: LogLevel;
}

/*
 * Idea: Where a Logger's lines are written, one call for each line.
 */
type LogDestination = DestinationStream;

/*
 * Idea: A Logger that also gives out the pino logger it writes through, for
 * the framework that will only log through pino itself.
 */
interface PinoLogger extends Logger {
  readonly pino: Pino;
}

/*
 * Idea: Build the one Logger of a process.
 *
 * (LoggingOptions, LogDestination?) => PinoLogger
 * Side Effect: with no destination given, opens standard output for writing
 * Public
 */
function make_pino_logger(options: LoggingOptions, destination?: LogDestination): PinoLogger {
  return as_pino_logger(pino({
    level: options.level,
    base: { service: options.service },
    timestamp: stdTimeFunctions.isoTime,
    formatters: { level: (label) => ({ level: label }) },
    serializers: {
      err: stdSerializers.err,
      log_fields_error: stdSerializers.err,
    },
  }, destination ?? _standard_output()));
}

/*
 * Idea: Standard output, written without making the caller wait.
 *
 * () => LogDestination
 * Side Effect: opens standard output; pino flushes it when the process exits
 * Private
 */
function _standard_output(): LogDestination {
  return pino_destination({ dest: 1, sync: false });
}

/*
 * Idea: View an existing pino logger through the Logger port.
 *
 * (Pino) => PinoLogger
 * Fields are built only for an event the pino logger keeps.
 * Pure
 * Public
 */
function as_pino_logger(source: Pino): PinoLogger {
  const report = (level: LogLevel) => (message: string, fields?: LazyLogFields) => {
    if (!source.isLevelEnabled(level)) return;
    source[level](resolve_fields(fields), message);
  };
  return {
    pino: source,
    debug: report(LogLevel.DEBUG),
    info: report(LogLevel.INFO),
    warn: report(LogLevel.WARN),
    error: report(LogLevel.ERROR),
    child: (bindings) => as_pino_logger(source.child(bindings)),
  };
}
