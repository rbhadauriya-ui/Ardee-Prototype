import { createBrowserRouter } from "react-router";
import { AppShell } from "@/components/layout/app-shell";
import { NAV_ITEMS } from "@/config/nav";
import { LiveMapPage } from "@/pages/live-map-page";
import { PlaceholderPage } from "@/pages/placeholder-page";

/** One route per navigation item; AppShell sends anything else to the role's landing page. */
export const router = createBrowserRouter([
  {
    path: "/",
    element: <AppShell />,
    children: [
      ...NAV_ITEMS.map((item) => ({
        path: item.path.slice(1),
        element: item.id === "live-map" ? <LiveMapPage /> : <PlaceholderPage page={item.id} />,
      })),
      { path: "*", element: null },
    ],
  },
]);
