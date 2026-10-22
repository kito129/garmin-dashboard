import { gunzipSync, gzipSync, strFromU8, strToU8, unzipSync } from "fflate";
import { Decoder, Stream } from "@garmin/fitsdk";

type Fields = Record<string, unknown>;
type Series = (number | null)[];

// Column-oriented time series: one array per metric, aligned with `t`. Metrics the device did
// not record are left out.
export type Streams = { t: number[] } & Partial<
  Record<
    "dist" | "speed" | "hr" | "cadence" | "power" | "alt" | "lat" | "lon" | "temp" | "vo" | "gct" | "vr" | "stride",
    Series
  >
>;

export type ParsedFit = {
  sport: string | null;
  streams: Streams;
  session: Fields | null;
  laps: Fields[];
  timeInZone: Fields[];
  lengths: Fields[];
};

const SEMICIRCLE_TO_DEG = 180 / 2 ** 31;
// FIT stores running and walking cadence per foot; Garmin Connect shows steps per minute.
const DOUBLE_CADENCE = new Set(["running", "walking", "hiking"]);

const ZERO: Fields = {};

function isFitFile(bytes: Uint8Array) {
  return strFromU8(bytes.subarray(8, 12)) === ".FIT";
}

// Imported activities come back as a zip holding a .gpx or .tcx instead of a .fit.
export class NoFitFileError extends Error {
  constructor(readonly files: string[]) {
    super(`The archive does not contain a .fit file (found: ${files.join(", ") || "nothing"})`);
    this.name = "NoFitFileError";
  }
}

// Garmin serves the activity file as a zip that contains the .fit; accept either form.
export function extractFit(bytes: Uint8Array): Uint8Array {
  if (isFitFile(bytes)) return bytes;
  const files = unzipSync(bytes);
  const name = Object.keys(files).find((file) => file.toLowerCase().endsWith(".fit"));
  if (!name) throw new NoFitFileError(Object.keys(files));
  return files[name];
}

function plain(value: unknown): unknown {
  if (value instanceof Date) return value.getTime();
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, plain(v)]),
    );
  }
  return value;
}

const plainList = (rows: unknown): Fields[] => (Array.isArray(rows) ? (rows.map(plain) as Fields[]) : []);

function round(value: unknown, digits: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function buildStreams(records: Fields[], cadenceFactor: number): Streams {
  const timed = records.filter((r) => r.timestamp instanceof Date);
  const t0 = timed.length ? (timed[0].timestamp as Date).getTime() : 0;

  const columns: Record<Exclude<keyof Streams, "t">, (r: Fields) => number | null> = {
    dist: (r) => round(r.distance, 1),
    speed: (r) => round(r.enhancedSpeed ?? r.speed, 3),
    hr: (r) => round(r.heartRate, 0),
    cadence: (r) => {
      const base = round(r.cadence, 0);
      if (base === null) return null;
      return Math.round((base + (round(r.fractionalCadence, 2) ?? 0)) * cadenceFactor);
    },
    power: (r) => round(r.power, 0),
    alt: (r) => round(r.enhancedAltitude ?? r.altitude, 1),
    lat: (r) => (typeof r.positionLat === "number" ? round(r.positionLat * SEMICIRCLE_TO_DEG, 6) : null),
    lon: (r) => (typeof r.positionLong === "number" ? round(r.positionLong * SEMICIRCLE_TO_DEG, 6) : null),
    temp: (r) => round(r.temperature, 0),
    vo: (r) => round(r.verticalOscillation, 1),
    gct: (r) => round(r.stanceTime, 0),
    vr: (r) => round(r.verticalRatio, 2),
    stride: (r) => round(r.stepLength, 0),
  };

  const streams: Streams = { t: timed.map((r) => ((r.timestamp as Date).getTime() - t0) / 1000) };
  for (const [name, read] of Object.entries(columns)) {
    const series = timed.map(read);
    if (series.some((v) => v !== null)) streams[name as keyof typeof columns] = series;
  }
  return streams;
}

export function parseFit(bytes: Uint8Array): ParsedFit {
  const decoder = new Decoder(Stream.fromByteArray(extractFit(bytes)));
  if (!decoder.isFIT()) throw new Error("Not a FIT file");
  const { messages, errors } = decoder.read();
  const records = (messages.recordMesgs ?? []) as Fields[];
  if (!records.length && errors.length) throw errors[0];

  const session = (messages.sessionMesgs?.[0] as Fields | undefined) ?? ZERO;
  const sport = typeof session.sport === "string" ? session.sport : null;

  return {
    sport,
    streams: buildStreams(records, sport && DOUBLE_CADENCE.has(sport) ? 2 : 1),
    session: messages.sessionMesgs?.length ? (plain(session) as Fields) : null,
    laps: plainList(messages.lapMesgs),
    timeInZone: plainList(messages.timeInZoneMesgs),
    lengths: plainList(messages.lengthMesgs),
  };
}

export function encodeStreams(streams: Streams): Buffer {
  return Buffer.from(gzipSync(strToU8(JSON.stringify(streams))));
}

export function decodeStreams(data: Uint8Array): Streams {
  return JSON.parse(strFromU8(gunzipSync(data)));
}
