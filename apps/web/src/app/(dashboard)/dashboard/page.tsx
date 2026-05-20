"use client";

import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { FolderOpen, Film, Image, Play, ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect, useState } from "react";

export default function DashboardPage() {
  const t = useTranslations("dashboard");
  const c = useTranslations("common");
  const p = useTranslations("projects");
  const [mounted, setMounted] = useState(false);
  const { data: projects } = trpc.project.list.useQuery();

  useEffect(() => {
    setMounted(true);
  }, []);

  const stats = [
    {
      label: t("totalProjects"),
      value: projects?.length ?? 0,
      icon: FolderOpen,
      href: "/projects",
      color: "text-primary",
      bg: "bg-primary/10",
    },
    {
      label: t("totalWorkflows"),
      value:
        projects?.reduce(
          (sum: number, proj: { _count: { workflows: number } }) =>
            sum + proj._count.workflows,
          0
        ) ?? 0,
      icon: Film,
      href: "/projects",
      color: "text-accent",
      bg: "bg-accent/10",
    },
    {
      label: t("totalAssets"),
      value:
        projects?.reduce(
          (sum: number, proj: { _count: { assets: number } }) =>
            sum + proj._count.assets,
          0
        ) ?? 0,
      icon: Image,
      href: "/assets",
      color: "text-emerald-500",
      bg: "bg-emerald-500/10",
    },
    {
      label: t("welcomeBack"),
      value: "Guide",
      icon: Play,
      href: "https://github.com/alphatv/alphatv",
      color: "text-amber-500",
      bg: "bg-amber-500/10",
    },
  ];

  return (
    <div className="p-8">
      {/* Page header */}
      <div
        className={`mb-8 transition-all duration-500 ${
          mounted ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
        }`}
      >
        <h1 className="font-heading text-3xl font-bold tracking-tight text-foreground">
          {t("title")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("welcomeBack")}
        </p>
      </div>

      {/* Stats grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat, i) => (
          <Link
            key={stat.label}
            href={stat.href}
            className={`transition-all duration-500 ${
              mounted
                ? "translate-y-0 opacity-100"
                : "translate-y-4 opacity-0"
            }`}
            style={{ transitionDelay: `${i * 80}ms` }}
          >
            <Card className="group h-full border-border/40 transition-all duration-200 hover:border-border hover:bg-secondary/30">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {stat.label}
                </CardTitle>
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-lg ${stat.bg} transition-transform duration-200 group-hover:scale-110`}
                >
                  <stat.icon className={`h-4 w-4 ${stat.color}`} />
                </div>
              </CardHeader>
              <CardContent>
                <div className="font-heading text-2xl font-bold tracking-tight">
                  {stat.value}
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      {/* Recent projects */}
      {projects && projects.length > 0 && (
        <div
          className={`mt-10 transition-all duration-500 delay-300 ${
            mounted ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
          }`}
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-heading text-lg font-semibold tracking-tight">
              {t("recentProjects")}
            </h2>
            <Link
              href="/projects"
              className="flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {c("viewAll") ?? "View all"}
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.slice(0, 6).map(
              (project: {
                id: string;
                name: string;
                description: string | null;
                _count: { workflows: number; assets: number };
              }) => (
                <Link key={project.id} href={`/projects/${project.id}`}>
                  <Card className="group h-full border-border/40 transition-all duration-200 hover:border-border hover:bg-secondary/20">
                    <CardHeader>
                      <CardTitle className="font-heading text-base font-semibold tracking-tight group-hover:text-primary transition-colors">
                        {project.name}
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">
                        {project.description || c("noResults")}
                      </p>
                      <div className="mt-4 flex gap-4 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                          <Film className="h-3 w-3" />
                          {project._count.workflows} {p("workflows")}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <Image className="h-3 w-3" />
                          {project._count.assets} {p("assets")}
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              )
            )}
          </div>
        </div>
      )}

      {/* Empty state */}
      {projects && projects.length === 0 && (
        <div
          className={`mt-10 flex flex-col items-center justify-center rounded-2xl border border-dashed border-border/60 py-16 transition-all duration-500 delay-300 ${
            mounted ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
          }`}
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
            <FolderOpen className="h-6 w-6 text-muted-foreground/40" />
          </div>
          <h3 className="mt-4 font-heading text-lg font-semibold text-foreground">
            {t("noProjects") ?? "No projects yet"}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("createFirstProject") ?? "Create your first project to get started"}
          </p>
        </div>
      )}
    </div>
  );
}
