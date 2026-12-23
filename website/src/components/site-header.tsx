import { useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { BookOpen, Gamepad2, GraduationCap, Home, Library, Menu, PenTool, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BASE } from "@/lib/content";

const LINKS = [
  { to: "/", label: "Home", icon: Home },
  { to: "/learn", label: "Learn", icon: GraduationCap },
  { to: "/tutorials", label: "Tutorials", icon: BookOpen },
  { to: "/game", label: "Simulation", icon: Gamepad2 },
  { to: "/library", label: "Library", icon: Library },
  { to: "/about", label: "About", icon: PenTool },
];

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const location = useLocation();

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-card/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
        <Link to="/" className="flex items-center gap-2 font-bold tracking-tight text-ink">
          {/* Base-prefixed: relative srcs break on deep routes under a sub-path base. */}
          <img src={`${BASE}favicon.svg`} alt="" className="h-7 w-7" />
          <span className="hidden sm:inline">Beyond the Model</span>
          <span className="sm:hidden">BTM</span>
          <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent">Draft</span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {LINKS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                  isActive || (to !== "/" && location.pathname.startsWith(to))
                    ? "bg-secondary text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
          <NavLink
            to="/search"
            className={({ isActive }) =>
              cn(
                "ml-1 flex items-center gap-1.5 rounded-md border border-input px-3 py-1.5 text-sm font-medium transition-colors",
                isActive ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
              )
            }
          >
            <Search className="h-4 w-4" />
            Search
          </NavLink>
        </nav>

        <button
          type="button"
          className="rounded-md p-2 text-muted-foreground hover:bg-secondary md:hidden"
          aria-label="Toggle navigation"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open ? (
        <nav className="border-t border-border bg-card px-4 py-3 md:hidden">
          <div className="flex flex-col gap-1">
            {[...LINKS, { to: "/search", label: "Search", icon: Search }].map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/"}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium",
                    isActive ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                  )
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
          </div>
        </nav>
      ) : null}
    </header>
  );
}
