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
        "flex flex-col border-r bg-card transition-all duration-300",
        sidebarOpen ? "w-60" : "w-16"
      )}
    >
      <div className="flex h-14 items-center border-b px-4">
        {sidebarOpen ? (
          <Link href="/dashboard" className="flex items-center gap-2 font-bold text-lg">
            <Film className="h-6 w-6 text-primary" />
            <span>AlphaTV</span>
          </Link>
        ) : (
          <Link href="/dashboard" className="mx-auto">
            <Film className="h-6 w-6 text-primary" />
          </Link>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto h-8 w-8"
          onClick={toggleSidebar}
        >
          {sidebarOpen ? (
            <PanelLeftClose className="h-4 w-4" />
          ) : (
            <PanelLeft className="h-4 w-4" />
          )}
        </Button>
      </div>

      <nav className="flex-1 space-y-1 p-2">
        {navItems.map((item) => {
          const isActive = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              )}
            >
              <item.icon className="h-5 w-5 shrink-0" />
              {sidebarOpen && <span>{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      {sidebarOpen && (
        <div className="border-t p-3">
          <p className="text-xs text-muted-foreground">
            AlphaTV v0.1.0
          </p>
        </div>
      )}
    </aside>
  );
}
