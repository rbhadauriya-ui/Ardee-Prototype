import { createBrowserRouter } from "react-router";
import { AppShell } from "@/components/layout/app-shell";
import { NAV_ITEMS } from "@/config/nav";
import { PeoplePage } from "@/pages/people/people-page";
import { PAGES } from "@/pages/registry";

/** One route per navigation item (plus its sub-paths); AppShell sends anything else to the role's landing page. */
export const router = createBrowserRouter([
  {
    path: "/",
    element: <AppShell />,
    children: [
      ...NAV_ITEMS.map((item) => {
        const Page = PAGES[item.id];
        return { path: `${item.path.slice(1)}/*`, element: <Page /> };
      }),
      // People (reporting tree and profiles): from the top bar, open to every role.
      { path: "people/*", element: <PeoplePage /> },
      { path: "*", element: null },
    ],
  },
]);
