import type { Sport } from "./sport";

const DASH = "–";
const valid = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);
const pad = (n: number) => String(n).padStart(2, "0");

// 3725 -> "1:02:05", 312 -> "5:12"
export function formatDuration(seconds: number | null | undefined): string {
  if (!valid(seconds)) return DASH;
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

// Sleep-style durations: 22320 -> "6h 12m"
export function formatHM(seconds: number | null | undefined): string {
  if (!valid(seconds)) return DASH;
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)}h ${pad(minutes % 60)}m`;
}

// Hours with one decimal for totals: 12.5 h
// Session lengths: "45 min" under an hour, "1h 30m" above.
export function formatMinutes(seconds: number | null | undefined): string {
  if (!valid(seconds)) return DASH;
  const total = Math.round(seconds / 60);
  return total < 60 ? `${total} min` : formatHM(seconds);
}

export function formatHours(seconds: number | null | undefined): string {
  return valid(seconds) ? `${(seconds / 3600).toFixed(1)} h` : DASH;
}

export function formatDistance(meters: number | null | undefined, unit = true): string {
  if (!valid(meters) || meters <= 0) return DASH;
  if (meters < 1000) return `${Math.round(meters)}${unit ? " m" : ""}`;
  const km = meters / 1000;
  return `${km.toFixed(km >= 100 ? 0 : 2)}${unit ? " km" : ""}`;
}

// Seconds needed to cover `per` meters at the given speed.
export function paceSeconds(mps: number | null | undefined, per = 1000): number | null {
  return valid(mps) && mps > 0.1 ? per / mps : null;
}

export function formatPace(mps: number | null | undefined, per = 1000): string {
  const s = paceSeconds(mps, per);
  if (s === null || s > 3600) return DASH;
  return `${formatDuration(s)} ${per === 100 ? "/100m" : "/km"}`;
}

export function formatSpeed(mps: number | null | undefined): string {
  return valid(mps) ? `${(mps * 3.6).toFixed(1)} km/h` : DASH;
}

const NO_SPEED = new Set<string>(["racket", "strength", "mindbody"]);

// The speed figure athletes read for each sport: pace on foot, km/h on a bike, /100m in the pool.
// Court, gym and mat sessions have no meaningful speed.
export function formatSportSpeed(sport: Sport | string, mps: number | null | undefined): string {
  if (NO_SPEED.has(sport)) return DASH;
  if (sport === "running" || sport === "hiking") return formatPace(mps);
  if (sport === "swimming") return formatPace(mps, 100);
  return formatSpeed(mps);
}

// A share (0-1) as a percentage, a dash when there is none.
export const formatPercent = (share: number | null | undefined) => (share == null ? "–" : `${Math.round(share * 100)}%`);

export function formatNumber(value: number | null | undefined, digits = 0, suffix = ""): string {
  return valid(value) ? `${value.toFixed(digits)}${suffix}` : DASH;
}

// Garmin local times look like "2026-10-22 18:11:54"; keep them as wall-clock time.
export function parseLocal(startLocal: string): Date {
  return new Date(startLocal.replace(" ", "T"));
}

export function formatDate(startLocal: string, withTime = false): string {
  const date = parseLocal(startLocal);
  const day = date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  return withTime ? `${day}, ${startLocal.slice(11, 16)}` : day;
}
