import type { Metadata } from "next";
import { ActivityDetail } from "./activity-detail";

export const metadata: Metadata = { title: "Activity" };

export default async function ActivityPage({ params }: PageProps<"/activities/[id]">) {
  const { id } = await params;
  return <ActivityDetail id={Number(id)} />;
}
