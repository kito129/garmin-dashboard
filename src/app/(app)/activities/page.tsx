import type { Metadata } from "next";
import { ActivitiesExplorer } from "./activities-explorer";

export const metadata: Metadata = { title: "Activities" };

export default function ActivitiesPage() {
  return <ActivitiesExplorer />;
}
