// Client-safe: how the chat shows a tool call, while it runs and once it returned.
type Output = Record<string, unknown> | undefined;

const plural = (n: unknown, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const TOOL_LABELS: Record<string, { running: string; done: (output: Output) => string }> = {
  findActivities: {
    running: "Searching activities…",
    done: (o) => `Looked up ${plural(o?.total ?? 0, "activity", "activities")}`,
  },
  getActivity: {
    running: "Reading the activity…",
    done: (o) =>
      o?.error
        ? "Activity not found"
        : `Read ${(o?.activity as { name?: string } | undefined)?.name ?? "the activity"}`,
  },
  compareActivities: {
    running: "Comparing activities…",
    done: (o) => `Compared ${plural((o?.activities as unknown[] | undefined)?.length ?? 0, "activity", "activities")}`,
  },
  getTrainingLoad: {
    running: "Checking training load…",
    done: (o) =>
      `Checked training load over ${plural((o?.periods as unknown[] | undefined)?.length ?? 0, String(o?.period ?? "week"))}`,
  },
  getHealth: {
    running: "Checking recovery data…",
    done: (o) => `Checked ${plural(o?.days ?? 0, "day")} of health data`,
  },
  getFitness: { running: "Checking fitness…", done: () => "Checked fitness, VDOT and paces" },
  getPlanWeek: { running: "Reading the plan…", done: (o) => (o?.error ? "No active plan" : "Read the plan's week") },
  proposePlanChanges: {
    running: "Preparing changes…",
    done: (o) => (o?.error ? "Could not propose the changes" : "Proposed changes to the plan"),
  },
};

export function toolLabel(name: string, state: "running" | "done" | "error", output?: Output): string {
  const label = TOOL_LABELS[name];
  if (state === "error") return `${name} failed`;
  if (!label) return state === "running" ? `Running ${name}…` : `Used ${name}`;
  return state === "running" ? label.running : label.done(output);
}
