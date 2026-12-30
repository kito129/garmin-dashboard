import { connection } from "next/server";
import { AppSidebar } from "@/components/app-sidebar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { ViewerProvider } from "@/components/viewer";
import { getViewer } from "@/lib/viewer";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  // The viewer differs from request to request, so this must not be rendered at build time.
  await connection();
  return (
    <ViewerProvider viewer={await getViewer()}>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset className="min-w-0">{children}</SidebarInset>
      </SidebarProvider>
    </ViewerProvider>
  );
}
