import { route } from "@/app/api/_lib/http";
import { currentFitness } from "@/lib/queries/fitness";

export const GET = route(async () => Response.json(currentFitness()));
