import { Navigate, Outlet, useLocation } from "react-router";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getNavItem, pageForPath } from "@/config/nav";
import { canAccess, getRole } from "@/config/roles";
import { canOpenWorkshop } from "@/pages/workshop/access";
import { useUi } from "@/store/ui";
import { SampleBanner } from "./sample-banner";
import { Sidebar } from "./sidebar";
import { TopBar } from "./top-bar";

/**
 * Banner on top, then sidebar + (top bar, page). An unknown path, or a page
 * the current role can't open, goes to the role's landing page.
 */
export function AppShell() {
  const role = useUi((s) => s.role);
  const { pathname } = useLocation();
  const page = pageForPath(pathname);
  // People (top bar) is open to every role; it is not one of the 12 menu items.
  const people = pathname === "/people" || pathname.startsWith("/people/");
  // Workshop Stores (top bar): for the roles in pages/workshop/access.ts.
  const workshop = (pathname === "/workshop" || pathname.startsWith("/workshop/")) && canOpenWorkshop(role);
  if (!people && !workshop && (!page || !canAccess(role, page.id))) {
    return <Navigate to={getNavItem(getRole(role).landing).path} replace />;
  }
  return (
    <TooltipProvider delayDuration={150}>
      <div className="flex h-screen min-w-[1100px] flex-col">
        <SampleBanner />
        <div className="flex min-h-0 flex-1">
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <TopBar />
            <main className="min-h-0 flex-1 overflow-y-auto">
              <Outlet />
            </main>
          </div>
        </div>
      </div>
      <Toaster position="bottom-right" />
    </TooltipProvider>
  );
}
