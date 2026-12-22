import { isSpanContextValid, trace } from "@opentelemetry/api";
import { logs, SeverityNumber } from "@opentelemetry/api-logs";

type Level = "debug" | "info" | "warn" | "error";
type Fields = Record<string, unknown>;

const SEVERITY: Record<Level, SeverityNumber> = {
  debug: SeverityNumber.DEBUG,
  info: SeverityNumber.INFO,
  warn: SeverityNumber.WARN,
  error: SeverityNumber.ERROR,
};

// JSON.stringify turns an Error into {}, and a stack can carry paths and values, so keep name and message.
function plain(fields: Fields): Fields {
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [
      key,
      value instanceof Error ? { name: value.name, message: value.message } : value,
    ]),
  );
}

function write(level: Level, msg: string, fields: Fields = {}) {
  const attributes = plain(fields);
  const context = trace.getActiveSpan()?.spanContext();
  const ids = context && isSpanContextValid(context) ? { trace_id: context.traceId, span_id: context.spanId } : {};
  const line = { ...attributes, level, msg, time: new Date().toISOString(), ...ids };
  process.stdout.write(`${JSON.stringify(line)}\n`);
  // A no-op until a log provider is registered, so tests and `next build` export nothing.
  logs.getLogger("rrc-web").emit({
    severityNumber: SEVERITY[level],
    severityText: level,
    body: msg,
    attributes: JSON.parse(JSON.stringify(attributes)) as Record<string, never>,
  });
}

export const log = {
  debug: (msg: string, fields?: Fields) => write("debug", msg, fields),
  info: (msg: string, fields?: Fields) => write("info", msg, fields),
  warn: (msg: string, fields?: Fields) => write("warn", msg, fields),
  error: (msg: string, fields?: Fields) => write("error", msg, fields),
};
