import type { Metadata } from "next";
import { AnalysisView } from "./analysis-view";

export const metadata: Metadata = { title: "Analysis" };

export default function AnalysisPage() {
  return <AnalysisView />;
}
