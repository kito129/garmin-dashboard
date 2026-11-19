import { z } from "zod";
import { goalInput } from "../contract/plans";

// "1:45:00", "45:00" or "105" (minutes) to seconds.
export function parseDuration(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  const parts = t.split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 1) return parts[0] * 60;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

// An optional number typed as text: empty is null, anything else must be a number.
const optionalNumber = (scale: number) =>
  z.string().transform((s, ctx) => {
    if (!s.trim()) return null;
    const n = Number(s);
    if (Number.isFinite(n)) return n * scale;
    ctx.addIssue({ code: "custom", message: "Enter a number" });
    return z.NEVER;
  });

const { shape } = goalInput;

// The goal dialog's fields. Each field the user types in other units converts on its own and then
// runs the contract's rule, so an error stays on the field the user sees. The conversions always give a
// value or null, so they pipe into the contract field without its optional wrapper.
export const goalForm = z
  .object({
    name: shape.name,
    sport: shape.sport,
    eventDate: shape.eventDate,
    distanceKm: optionalNumber(1000).pipe(shape.distanceM.unwrap()),
    elevGainM: optionalNumber(1).pipe(shape.elevGainM.unwrap()),
    targetTime: z
      .string()
      .transform((s, ctx) => {
        if (!s.trim()) return null;
        const seconds = parseDuration(s);
        if (seconds !== null) return seconds;
        ctx.addIssue({ code: "custom", message: "Use h:mm:ss" });
        return z.NEVER;
      })
      .pipe(shape.targetTimeS.unwrap()),
    priority: shape.priority,
    tentative: z.boolean(),
    referenceActivityId: z
      .string()
      .transform((s) => (s ? Number(s) : null))
      .pipe(shape.referenceActivityId.unwrap()),
    notes: z
      .string()
      .transform((s) => s || null)
      .pipe(shape.notes.unwrap()),
  })
  .transform(({ distanceKm, targetTime, tentative, ...rest }) => ({
    ...rest,
    distanceM: distanceKm,
    targetTimeS: targetTime,
    dateStatus: tentative ? ("tentative" as const) : ("confirmed" as const),
  }));
