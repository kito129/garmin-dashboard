import type { Metadata } from "next";
import { PlanView } from "./plan-view";

export const metadata: Metadata = { title: "Plan" };

export default async function PlanPage({ searchParams }: PageProps<"/plan">) {
  const { plan } = await searchParams;
  const id = Number(plan);
  return <PlanView selectedId={Number.isInteger(id) && id > 0 ? id : null} />;
}
