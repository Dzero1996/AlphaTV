"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  FolderOpen,
  Image,
  Settings,
  PanelLeftClose,
  PanelLeft,
  Film,
} from "lucide-react";
import { Button } from "@/components/ui";
import { useUIStore } from "@/stores";

const ICONS = {
  dashboard: LayoutDashboard,
  projects: FolderOpen,
  assets: Image,
  settings: Settings,
} as const;

export function Sidebar() {
  const t = useTranslations("sidebar");
  const pathname = usePathname();
  const { sidebarOpen, toggleSidebar } = useUIStore();

  const navItems = [
    { href: "/dashboard", label: t("dashboard"), icon: ICONS.dashboard },
    { href: "/projects", label: t("projects"), icon: ICONS.projects },
    { href: "/assets", label: t("assets"), icon: ICONS.assets },
    { href: "/settings", label: t("settings"), icon: ICONS.settings },
  ];

  return (
    <aside
      className={cn(
        "flex flex-col border-r border-border/40 bg-card/80 backdrop-blur-xl transition-all duration-300 ease-out",
        sidebarOpen ? "w-60" : "w-16"
      )}
    >
      {/* Brand header */}
      <div className="flex h-14 items-center border-b border-border/40 px-4">
        {sidebarOpen ? (
          <Link
            href="/dashboard"
            className="flex items-center gap-2.5 font-heading text-lg font-bold tracking-tight"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary shadow-sm shadow-primary/20">
              <Film className="h-4 w-4 text-primary-foreground" />
            </div>
            <span className="text-foreground">AlphaTV</span>
          </Link>
        ) : (
          <Link href="/dashboard" className="mx-auto">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary shadow-sm shadow-primary/20">
              <Film className="h-4 w-4 text-primary-foreground" />
            </div>
          </Link>
        )}
        <Button
          variant="ghost"
          size="icon"
          className={cn(
            "h-8 w-8 transition-all duration-200 hover:bg-muted",
            sidebarOpen ? "ml-auto" : "ml-auto"
          )}
          onClick={toggleSidebar}
        >
          {sidebarOpen ? (
            <PanelLeftClose className="h-4 w-4 text-muted-foreground" />
          ) : (
            <PanelLeft className="h-4 w-4 text-muted-foreground" />
          )}
        </Button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-0.5 p-2">
        {navItems.map((item) => {
          const isActive =
            item.href === "/dashboard"
              ? pathname === "/dashboard"
              : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200",
                isActive
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <item.icon
                className={cn(
                  "h-5 w-5 shrink-0 transition-transform duration-200 group-hover:scale-110",
                  isActive && "text-primary"
                )}
              />
              {sidebarOpen && (
                <span className="transition-opacity duration-200">
                  {item.label}
                </span>
              )}
              {isActive && sidebarOpen && (
                <span className="ml-auto h-1.5 w-1.5 rounded-full bg-primary" />
              )}
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      {sidebarOpen && (
        <div className="border-t border-border/40 p-3">
          <p className="text-xs text-muted-foreground/60 font-mono tracking-tight">
            v0.1.0
          </p>
        </div>
      )}
    </aside>
  );
}
