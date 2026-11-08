import { z } from "zod";

// A missing or unreadable body is a normal sync.
export const syncInput = z.object({ full: z.boolean().optional() }).default({});
