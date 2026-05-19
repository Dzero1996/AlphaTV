"use client";

import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { FolderOpen, Film, Image, Play } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";

export default function DashboardPage() {
  const t = useTranslations("dashboard");
  const c = useTranslations("common");
  const p = useTranslations("projects");
  const { data: projects } = trpc.project.list.useQuery();

  const stats = [
    {
      label: t("totalProjects"),
      value: projects?.length ?? 0,
      icon: FolderOpen,
      href: "/projects",
    },
    {
      label: t("totalWorkflows"),
      value: projects?.reduce((sum: number, proj: { _count: { workflows: number } }) => sum + proj._count.workflows, 0) ?? 0,
      icon: Film,
      href: "/projects",
    },
    {
      label: t("totalAssets"),
      value: projects?.reduce((sum: number, proj: { _count: { assets: number } }) => sum + proj._count.assets, 0) ?? 0,
      icon: Image,
      href: "/assets",
    },
    {
      label: t("welcomeBack"),
      value: "Guide",
      icon: Play,
      href: "https://github.com/alphatv/alphatv",
    },
  ];

  return (
    <div className="p-8">
      <h1 className="mb-6 text-3xl font-bold">{t("title")}</h1>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <Link key={stat.label} href={stat.href}>
            <Card className="transition-colors hover:bg-accent/50">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {stat.label}
                </CardTitle>
                <stat.icon className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stat.value}</div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      {projects && projects.length > 0 && (
        <div className="mt-8">
          <h2 className="mb-4 text-xl font-semibold">{t("recentProjects")}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.slice(0, 6).map((project: { id: string; name: string; description: string | null; _count: { workflows: number; assets: number } }) => (
              <Link key={project.id} href={`/projects/${project.id}`}>
                <Card className="transition-colors hover:bg-accent/50">
                  <CardHeader>
                    <CardTitle className="text-lg">{project.name}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-muted-foreground line-clamp-2">
                      {project.description || c("noResults")}
                    </p>
                    <div className="mt-3 flex gap-4 text-xs text-muted-foreground">
                      <span>{project._count.workflows} {p("workflows")}</span>
                      <span>{project._count.assets} {p("assets")}</span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
