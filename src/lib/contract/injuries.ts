import { z } from "zod";
import type { RiskReport } from "../training/injury-risk";
import { DATE } from "./plans";

const injuryFields = z.object({
  area: z.string().trim().min(1, "Name the area").max(40),
  side: z.enum(["left", "right", "both"]).nullish(),
  kind: z.string().trim().min(1, "Describe the injury").max(80),
  startDate: DATE,
  endDate: DATE.nullish(),
  status: z.enum(["active", "returning", "resolved"]),
  notes: z.string().trim().max(2_000).nullish(),
});
export const injuryInput = injuryFields.extend({ status: injuryFields.shape.status.default("active") });
// A patch states only what changes: defaults inside .partial() would reset the status.
export const injuryPatch = injuryFields.partial();
export type InjuryInput = z.input<typeof injuryInput>;

const pain = z.number().int().min(0).max(10).nullish();
export const painInput = z
  .object({
    date: DATE,
    during: pain,
    nextMorning: pain,
    activityId: z.number().int().nullish(),
    note: z.string().trim().max(500).nullish(),
  })
  .refine((p) => p.during != null || p.nextMorning != null, {
    message: "Give the pain during the activity or the morning after",
    path: ["during"],
  });
export type PainInput = z.infer<typeof painInput>;

// What the API returns for each row (a field added to a table must be added here by hand).
export type Injury = {
  id: number;
  area: string;
  side: "left" | "right" | "both" | null;
  kind: string;
  startDate: string;
  endDate: string | null;
  status: "active" | "returning" | "resolved";
  notes: string | null;
  createdAt: number;
  updatedAt: number;
};

export type PainLog = {
  id: number;
  injuryId: number;
  date: string;
  during: number | null;
  nextMorning: number | null;
  activityId: number | null;
  note: string | null;
  createdAt: number;
};

export type InjuryOverview = { injuries: (Injury & { pain: PainLog[] })[]; risk: RiskReport };
