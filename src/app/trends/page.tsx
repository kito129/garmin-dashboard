import type { Metadata } from "next";
import { TrendsView } from "./trends-view";

export const metadata: Metadata = { title: "Trends" };

export default function TrendsPage() {
  return <TrendsView />;
}
