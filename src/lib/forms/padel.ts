import { z } from "zod";
import type { PadelMatch, PadelSet } from "../contract/activities";
import { validateMatch } from "../metrics/padel";

const row = z.object({ us: z.string(), them: z.string() });
const formShape = z.object({
  rows: z.tuple([row, row, row]),
  superTiebreak: z.boolean(),
  partner: z.string(),
  opponents: z.string(),
});
export type PadelFormValues = z.infer<typeof formShape>;
export type Row = PadelFormValues["rows"][number];

const EMPTY_ROW: Row = { us: "", them: "" };

export function initialPadel(match: PadelMatch | null): PadelFormValues {
  const cell = (i: number): Row => {
    const set = match?.sets[i];
    return set ? { us: String(set.us), them: String(set.them) } : EMPTY_ROW;
  };
  return {
    rows: [cell(0), cell(1), cell(2)],
    superTiebreak: Boolean(match?.sets[2]?.superTiebreak),
    partner: match?.partner ?? "",
    opponents: match?.opponents ?? "",
  };
}

export const filled = (r: Row) => r.us !== "" && r.them !== "";

// Sets entered so far, in order; a blank row ends the list. The deciding third set only exists
// at one set all, so leftovers in that row are ignored otherwise.
export function setsOf({ rows, superTiebreak }: Pick<PadelFormValues, "rows" | "superTiebreak">): {
  sets: PadelSet[];
  thirdOpen: boolean;
} {
  const toSet = (r: Row, i: number): PadelSet => ({
    us: Number(r.us),
    them: Number(r.them),
    ...(i === 2 && superTiebreak ? { superTiebreak: true } : {}),
  });
  const firstTwo: PadelSet[] = [];
  for (const [i, r] of rows.slice(0, 2).entries()) {
    if (!filled(r)) break;
    firstTwo.push(toSet(r, i));
  }
  const early = validateMatch(firstTwo);
  const thirdOpen = firstTwo.length === 2 && early.ok && early.setsWon.us === 1 && early.setsWon.them === 1;
  return { sets: thirdOpen && filled(rows[2]) ? [...firstTwo, toSet(rows[2], 2)] : firstTwo, thirdOpen };
}

// "Set 2: …" belongs to the second row; the rest ("Enter at least one set") to the whole form.
export function errorPath(message: string): ["rows", number] | ["root"] {
  const set = /^Set (\d):/.exec(message);
  return set ? ["rows", Number(set[1]) - 1] : ["root"];
}

// The score card's fields. validateMatch stays the single source of the rules.
export const padelForm = formShape
  .superRefine((f, ctx) => {
    for (const message of validateMatch(setsOf(f).sets).errors) {
      ctx.addIssue({ code: "custom", message, path: errorPath(message) });
    }
  })
  .transform((f) => ({ sets: setsOf(f).sets, partner: f.partner, opponents: f.opponents }));
