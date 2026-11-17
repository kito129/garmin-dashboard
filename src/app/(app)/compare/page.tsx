import type { Metadata } from "next";
import { parseIds } from "@/lib/metrics/compare";
import { ComparePage } from "./compare-page";

export const metadata: Metadata = { title: "Compare" };

export default async function Page({ searchParams }: PageProps<"/compare">) {
  return <ComparePage ids={parseIds((await searchParams).ids)} />;
}
