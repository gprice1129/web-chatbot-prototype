export {
  LogLevel,
  resolve_fields,
  default_logger,
  recording_logger,
}
export type {
  Logger,
  LogFields,
  LazyLogFields,
  LoggedEvent,
}

/*
 * Main Concept
 * -----------------------------------------------------------------------------
 * This file defines what any part of the system may ask of a log. A component
 * is handed a Logger and reports events through it. Whoever built the Logger
 * decides which levels are kept and where the records go.
 *
 * An event is a message plus fields. The message names what happened and
 * stays the same from one occurrence to the next. The fields carry what
 * varies.
 */

/*
 * Idea: How much an event matters, from least to most.
 */
enum LogLevel {
  DEBUG = "debug",
  INFO = "info",
  WARN = "warn",
  ERROR = "error",
}

/*
 * Idea: The varying facts of one event, by name.
 */
type LogFields = Readonly<Record<string, unknown>>;

/*
 * Idea: Fields that may be costly to build, so building them can wait until
 * the event is known to be kept.
 */
type LazyLogFields = LogFields | (() => LogFields);

/*
 * Idea: The port a component reports events through.
 *
 * `child` gives a Logger that stamps its bindings on every event.
 */
interface Logger {
  debug(message: string, fields?: LazyLogFields): void;
  info(message: string, fields?: LazyLogFields): void;
  warn(message: string, fields?: LazyLogFields): void;
  error(message: string, fields?: LazyLogFields): void;
  child(bindings: LogFields): Logger;
}

/*
 * Idea: Build an event's fields, for a Logger that has decided to keep it.
 *
 * (LazyLogFields?) => LogFields
 * Never throws, so reporting an event cannot break the code that reports it.
 * If a fields function throws, what it threw becomes the only field.
 * Pure
 * Public
 */
function resolve_fields(fields?: LazyLogFields): LogFields {
  if (undefined === fields) return {};
  if ("function" !== typeof fields) return fields;
  try {
    return fields();
  } catch (err) {
    return { log_fields_error: err };
  }
}

/*
 * Idea: The Logger for a component that nobody chose a Logger for.
 *
 * () => Logger
 * Pure
 * Public
 */
function default_logger(): Logger {
  return _silent_logger();
}

/*
 * Idea: A Logger that keeps nothing.
 *
 * () => Logger
 * Pure
 * Private
 */
function _silent_logger(): Logger {
  const discard = () => {};
  const logger: Logger = {
    debug: discard,
    info: discard,
    warn: discard,
    error: discard,
    child: () => logger,
  };
  return logger;
}

/*
 * Idea: One event a recording Logger was given. The bindings of the Logger
 * that reported it are among its fields.
 */
interface LoggedEvent {
  level: LogLevel;
  message: string;
  fields: LogFields;
}

/*
 * Idea: A Logger that keeps every event it and its children are given, paired
 * with those events, for whoever needs to see what a component logged.
 *
 * () => { logger: Logger; events: LoggedEvent[] }
 * Pure
 * Public
 */
function recording_logger(): { logger: Logger; events: LoggedEvent[] } {
  const events: LoggedEvent[] = [];
  return { logger: _recorder(events, {}), events };
}

/*
 * Idea: A Logger that adds each event to a shared list, with this Logger's
 * bindings among the event's fields.
 *
 * (LoggedEvent[], LogFields) => Logger
 * Pure
 * Private
 */
function _recorder(events: LoggedEvent[], bindings: LogFields): Logger {
  const record = (level: LogLevel) => (message: string, fields?: LazyLogFields) => {
    events.push({ level, message, fields: { ...bindings, ...resolve_fields(fields) } });
  };
  return {
    debug: record(LogLevel.DEBUG),
    info: record(LogLevel.INFO),
    warn: record(LogLevel.WARN),
    error: record(LogLevel.ERROR),
    child: (child_bindings) => _recorder(events, { ...bindings, ...child_bindings }),
  };
}
