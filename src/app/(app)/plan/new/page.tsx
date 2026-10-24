import type { Metadata } from "next";
import { NewPlanView } from "./new-plan-view";

export const metadata: Metadata = { title: "New plan" };

export default async function NewPlanPage({ searchParams }: PageProps<"/plan/new">) {
  const { goal } = await searchParams;
  const id = Number(goal);
  return <NewPlanView goalId={Number.isInteger(id) && id > 0 ? id : null} />;
}
