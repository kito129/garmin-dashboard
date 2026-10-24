import { z } from "zod";
import { planInput, planInputs } from "./plan-schemas";

// What the plan builder sends: the plan's name, goal and dates plus the wizard's answers.
export const buildInput = planInput.and(z.object({ inputs: planInputs }));
export const buildRequest = buildInput.and(
  z.object({
    mode: z.enum(["template", "ai"]),
    activate: z.boolean().optional(),
  }),
);
export type BuildInput = z.infer<typeof buildInput>;
