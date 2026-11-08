import { route } from "@/app/api/_lib/http";
import { suggestInputs } from "@/lib/queries/plan-builder";

// Starting answers for the plan builder, read from the last eight weeks.
export const GET = route(async () => Response.json(suggestInputs()));
