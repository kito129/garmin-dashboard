import { LayoutDashboard } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";

export default function HomePage() {
  return (
    <>
      <PageHeader title="Dashboard" />
      <EmptyState icon={LayoutDashboard} title="Your dashboard is on its way">
        The customizable widget grid comes in a later step. Activities are already browsable.
      </EmptyState>
    </>
  );
}
