import { route } from "@/app/api/_lib/http";
import { appStatus } from "@/lib/status";

export const GET = route(async () => Response.json(await appStatus()));
