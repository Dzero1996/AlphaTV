"use client";

import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { useParams, useRouter } from "next/navigation";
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
  Skeleton,
  Badge,
} from "@/components/ui";
import { ArrowLeft, Plus, Play, Trash2, Image } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";

export default function ProjectDetailPage() {
  const t = useTranslations("projectDetail");
  const c = useTranslations("common");
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const utils = trpc.useUtils();
  const { data: project, isLoading } = trpc.project.getById.useQuery({ id });
  const createWorkflow = trpc.workflow.create.useMutation({
    onSuccess: (data) => {
      utils.project.getById.invalidate({ id });
      setOpen(false);
      setName("");
      router.push(`/editor/${data.id}`);
    },
    onError: (err) => toast.error(err.message),
  });
  const deleteWorkflow = trpc.workflow.delete.useMutation({
    onSuccess: () => {
      utils.project.getById.invalidate({ id });
      toast.success(t("workflowDeleted"));
    },
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");

  if (isLoading) {
    return (
      <div className="p-8">
        <Skeleton className="mb-4 h-8 w-48" />
        <Skeleton className="mb-6 h-4 w-64" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <p className="text-lg text-muted-foreground">{c("noResults")}</p>
        <Link href="/projects">
          <Button variant="link" className="mt-2">
            {c("back")}
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="p-8">
      {/* Header */}
      <div
        className={`mb-8 flex items-center gap-4 transition-all duration-500 ${
          mounted ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
        }`}
      >
        <Link href="/projects">
          <Button variant="ghost" size="icon" className="h-9 w-9">
            <ArrowLeft className="h-5 w-5" />
          </Button>
        </Link>
        <div className="flex-1">
          <h1 className="font-heading text-3xl font-bold tracking-tight">
            {project.name}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {project.description || c("noResults")}
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              {t("newWorkflow")}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("createWorkflow")}</DialogTitle>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim()) {
                  createWorkflow.mutate({
                    name: name.trim(),
                    projectId: id,
                  });
                }
              }}
              className="space-y-4"
            >
              <div className="space-y-2">
                <Label htmlFor="wf-name">{t("workflowName")}</Label>
                <Input
                  id="wf-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("workflowNamePlaceholder")}
                  required
                />
              </div>
              <Button
                type="submit"
                className="w-full"
                disabled={createWorkflow.isPending}
              >
                {createWorkflow.isPending ? c("loading") : c("create")}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Workflows */}
      {project.workflows.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {project.workflows.map(
            (wf, i: number) => (
              <Card
                key={wf.id}
                className="group relative border-border/40 transition-all duration-200 hover:border-border hover:bg-secondary/20"
                style={{
                  animationDelay: `${i * 60}ms`,
                  animation: mounted ? "slideUp 0.4s ease-out both" : "none",
                }}
              >
                <Link href={`/editor/${wf.id}`}>
                  <CardHeader>
                    <CardTitle className="font-heading text-lg font-semibold tracking-tight group-hover:text-primary transition-colors">
                      {wf.name}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary">
                        <Play className="mr-1 h-3 w-3" />
                        {c("edit")}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {wf.updatedAt.toLocaleDateString()}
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
                    if (confirm(t("deleteWorkflowConfirm"))) {
                      deleteWorkflow.mutate({ id: wf.id });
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
          <p className="font-heading text-lg font-semibold">
            {t("noWorkflows")}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("noWorkflowsDesc")}
          </p>
        </div>
      )}

      {/* Assets section */}
      {project.assets.length > 0 && (
        <div className="mt-10">
          <h2 className="mb-4 font-heading text-lg font-semibold tracking-tight">
            {t("assets")}
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {project.assets.map(
              (asset: { id: string; type: string; fileName: string }) => (
                <div
                  key={asset.id}
                  className="group relative aspect-video overflow-hidden rounded-lg border border-border/40 bg-muted transition-all duration-200 hover:border-border"
                >
                  {asset.type === "image" && (
                    <img
                      src={`/api/assets/${asset.id}/file`}
                      alt={asset.fileName}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  )}
                  {asset.type === "video" && (
                    <div className="flex h-full w-full items-center justify-center">
                      <Play className="h-8 w-8 text-muted-foreground/40 transition-transform duration-200 group-hover:scale-110" />
                    </div>
                  )}
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
