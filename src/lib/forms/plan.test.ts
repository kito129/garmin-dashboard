import { describe, expect, it } from "vitest";
import type { Goal, PlanInputs } from "../contract/plans";
import { makeBuildPlanForm, mapPath, type BuildPlanFormValues } from "./plan";

const today = "2026-11-20";
const goal = (id: number, eventDate: string, priority: Goal["priority"] = "A") =>
  ({ id, name: `Race ${id}`, eventDate, priority }) as Goal;
const goals = [goal(1, "2027-03-01", "B"), goal(2, "2027-06-12"), goal(3, "2027-04-01", "C")];

const inputs: PlanInputs = {
  availability: [60, 0, 60, 0, 60, 0, 120],
  longDay: 6,
  support: [],
  strength: 1,
  mobility: 1,
  fixed: [],
  constraints: "",
};
const values: BuildPlanFormValues = {
  name: "Toward Race 1",
  goalId: 1,
  startDate: "2026-11-23",
  endDate: "2027-03-01",
  activate: true,
  seasonOn: false,
  seasonChoice: null,
  inputs,
};
const parse = (patch: Partial<BuildPlanFormValues>) =>
  makeBuildPlanForm(goals, today).safeParse({ ...values, ...patch });

describe("buildPlanForm", () => {
  it("buildPlanForm sends the plan toward its one goal when the season is off", () => {
    expect(parse({}).data).toEqual({
      payload: {
        name: "Toward Race 1",
        goalId: 1,
        startDate: "2026-11-23",
        endDate: "2027-03-01",
        inputs: { ...inputs, goalIds: undefined },
      },
      activate: true,
    });
  });

  it("buildPlanForm uses the last race as end date when the season is on", () => {
    const r = parse({ seasonOn: true, goalId: null, endDate: "2026-12-01" });
    expect(r.data?.payload).toMatchObject({ goalId: 1, endDate: "2027-06-12", inputs: { goalIds: [1, 2] } });
  });

  it("buildPlanForm follows the races ticked in the season", () => {
    const r = parse({ seasonOn: true, seasonChoice: [2] });
    expect(r.data?.payload).toMatchObject({ goalId: 2, endDate: "2027-06-12", inputs: { goalIds: [2] } });
  });

  it("buildPlanForm with no race ticked plans toward the chosen goal", () => {
    const r = parse({ seasonOn: true, seasonChoice: [] });
    expect(r.data?.payload).toMatchObject({ goalId: 1, endDate: "2027-03-01", inputs: { goalIds: undefined } });
  });

  it("buildPlanForm reports an empty fixed title on inputs.fixed.0.title", () => {
    const fixed = [{ day: 1, sport: "racket", kind: "match", title: "  ", minutes: 90, intensity: "high" }] as const;
    const r = parse({ inputs: { ...inputs, fixed: [...fixed] } });
    expect(r.error?.issues[0]).toMatchObject({ path: ["inputs", "fixed", 0, "title"], message: "Name the session" });
  });

  it("buildPlanForm reports the plan fields on their own fields", () => {
    expect(parse({ name: " " }).error?.issues[0]?.path).toEqual(["name"]);
    expect(parse({ endDate: "2026-11-01" }).error?.issues[0]?.path).toEqual(["endDate"]);
  });

  it("buildPlanForm reports more than 8 season races on root", () => {
    const many = Array.from({ length: 9 }, (_, i) => goal(10 + i, `2027-0${i + 1}-15`));
    const r = makeBuildPlanForm(many, today).safeParse({ ...values, goalId: null, seasonOn: true });
    expect(r.error?.issues[0]).toMatchObject({ path: ["root"], message: "Choose at most 8 races" });
  });

  it("mapPath keeps inputs paths, sends goalIds to root", () => {
    expect(mapPath(["inputs", "availability", 3])).toEqual(["inputs", "availability", 3]);
    expect(mapPath(["inputs", "goalIds"])).toEqual(["root"]);
    expect(mapPath(["inputs", "goalIds", 0])).toEqual(["root"]);
    expect(mapPath(["startDate"])).toEqual(["startDate"]);
    expect(mapPath(["mode"])).toEqual(["root"]);
  });
});
