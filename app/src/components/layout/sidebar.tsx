import { NavLink } from "react-router";
import { NAV_ITEMS } from "@/config/nav";
import { canAccess } from "@/config/roles";
import { cn } from "@/lib/utils";
import { useUi } from "@/store/ui";

/** Left navigation, styled like roqit-web's sidebar. Shows only the role's pages. */
export function Sidebar() {
  const role = useUi((s) => s.role);
  const items = NAV_ITEMS.filter((n) => canAccess(role, n.id));
  return (
    <aside className="bg-sidebar text-sidebar-foreground flex h-full w-60 shrink-0 flex-col border-r">
      <div className="flex h-14 shrink-0 items-center gap-2 border-b px-5">
        <img src="/roqit-logo.png" alt="" className="h-7 w-auto" />
        <span className="text-gradient-accent text-lg font-black tracking-wider">ROQIT</span>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-4 text-sm" aria-label="Main">
        <ul className="space-y-0.5">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.id}>
                <NavLink
                  to={item.path}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-2 rounded-md px-2 py-1.5 transition-colors",
                      isActive
                        ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                        : "hover:bg-sidebar-accent/50",
                    )
                  }
                >
                  <Icon className="size-4" aria-hidden />
                  <span>{item.label}</span>
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="text-muted-foreground border-t px-5 py-3 text-xs">
        Prototype v0.1 · Sample data
      </div>
    </aside>
  );
}
