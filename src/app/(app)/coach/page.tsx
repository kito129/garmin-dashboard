import type { Metadata } from "next";
import { CoachView } from "./coach-view";

export const metadata: Metadata = { title: "Coach" };

export default function CoachPage() {
  return <CoachView />;
}
