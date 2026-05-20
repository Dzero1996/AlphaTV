"use client";

import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Label,
  Textarea,
} from "@/components/ui";
import { Plus, Trash2, FolderOpen, Film, Image } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";

export default function ProjectsPage() {
  const t = useTranslations("projects");
  const c = useTranslations("common");
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const utils = trpc.useUtils();
  const { data: projects, isLoading } = trpc.project.list.useQuery();
  const createProject = trpc.project.create.useMutation({
    onSuccess: (data) => {
      utils.project.list.invalidate();
      setOpen(false);
      setName("");
      setDescription("");
      router.push(`/projects/${data.id}`);
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });
  const deleteProject = trpc.project.delete.useMutation({
    onSuccess: () => {
      utils.project.list.invalidate();
      toast.success(t("deleteConfirm").split("?")[0]);
    },
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  return (
    <div className="p-8">
      {/* Header */}
      <div
        className={`mb-8 flex items-center justify-between transition-all duration-500 ${
          mounted ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
        }`}
      >
        <div>
          <h1 className="font-heading text-3xl font-bold tracking-tight">
            {t("title")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {projects ? `${projects.length} ${t("projects")}` : ""}
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              {t("newProject")}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("createTitle")}</DialogTitle>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim()) {
                  createProject.mutate({
                    name: name.trim(),
                    description: description.trim() || undefined,
                  });
                }
              }}
              className="space-y-4"
            >
              <div className="space-y-2">
                <Label htmlFor="name">{t("projectName")}</Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("projectNamePlaceholder")}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="desc">{t("projectDesc")}</Label>
                <Textarea
                  id="desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t("projectDescPlaceholder")}
                />
              </div>
              <Button
                type="submit"
                className="w-full"
                disabled={createProject.isPending}
              >
                {createProject.isPending ? c("loading") : t("createTitle")}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="border-border/40">
              <CardHeader>
                <div className="h-5 w-32 animate-pulse rounded bg-muted/60" />
              </CardHeader>
              <CardContent>
                <div className="h-4 w-48 animate-pulse rounded bg-muted/60" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : projects && projects.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map(
            (
              project,
              i: number
            ) => (
              <Card
                key={project.id}
                className="group relative border-border/40 transition-all duration-200 hover:border-border hover:bg-secondary/20"
                style={{
                  animationDelay: `${i * 60}ms`,
                  animation: mounted ? "slideUp 0.4s ease-out both" : "none",
                }}
              >
                <Link href={`/projects/${project.id}`}>
                  <CardHeader>
                    <CardTitle className="font-heading text-lg font-semibold tracking-tight group-hover:text-primary transition-colors">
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
                        {project._count.workflows} {t("workflows")}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <Image className="h-3 w-3" />
                        {project._count.assets} {t("assets")}
                      </span>
                    </div>
                  </CardContent>
                </Link>
                <Button
                  variant="ghost"
                  size="icon"
                  className="absolute right-2 top-2 h-8 w-8 opacity-0 transition-all duration-200 group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive"
                  onClick={(e) => {
                    e.preventDefault();
                    if (confirm(t("deleteConfirm"))) {
                      deleteProject.mutate({ id: project.id });
                    }
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </Card>
            )
          )}
        </div>
      ) : (
        <div
          className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-border/60 py-20 text-center transition-all duration-500 ${
            mounted ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
          }`}
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
            <FolderOpen className="h-6 w-6 text-muted-foreground/40" />
          </div>
          <p className="mt-4 font-heading text-lg font-semibold">
            {t("noProjects")}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("noProjectsDesc")}
          </p>
          <DialogTrigger asChild>
            <Button className="mt-6">
              <Plus className="mr-2 h-4 w-4" />
              {t("newProject")}
            </Button>
          </DialogTrigger>
        </div>
      )}
    </div>
  );
}
