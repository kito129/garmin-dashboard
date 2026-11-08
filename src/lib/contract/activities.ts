import { z } from "zod";

export const noteInput = z.object({ text: z.string() });

export const padelMatchInput = z.object({
  sets: z.array(z.object({ us: z.coerce.number(), them: z.coerce.number(), superTiebreak: z.boolean().optional() })),
  partner: z.unknown().optional(),
  opponents: z.unknown().optional(),
});
