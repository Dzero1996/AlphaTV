"use client";

import { useState } from "react";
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
import { ArrowLeft, Plus, Play, Trash2 } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";

export default function ProjectDetailPage() {
  const t = useTranslations("projectDetail");
  const c = useTranslations("common");
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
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
      toast.success("Workflow deleted");
    },
  });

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
      <div className="mb-6 flex items-center gap-4">
        <Link href="/projects">
          <Button variant="ghost" size="icon">
            <ArrowLeft className="h-5 w-5" />
          </Button>
        </Link>
        <div className="flex-1">
          <h1 className="text-3xl font-bold">{project.name}</h1>
          <p className="text-muted-foreground">{project.description || c("noResults")}</p>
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
              <Button type="submit" className="w-full" disabled={createWorkflow.isPending}>
                {createWorkflow.isPending ? c("loading") : c("create")}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {project.workflows.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {project.workflows.map((wf: { id: string; name: string; updatedAt: string }) => (
            <Card key={wf.id} className="group relative">
              <Link href={`/editor/${wf.id}`}>
                <CardHeader>
                  <CardTitle className="text-lg">{wf.name}</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary">
                      <Play className="mr-1 h-3 w-3" />
                      {c("edit")}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {new Date(wf.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                </CardContent>
              </Link>
              <Button
                variant="ghost"
                size="icon"
                className="absolute right-2 top-2 opacity-0 group-hover:opacity-100"
                onClick={(e) => {
                  e.preventDefault();
                  if (confirm(t("deleteWorkflowConfirm"))) {
                    deleteWorkflow.mutate({ id: wf.id });
                  }
                }}
              >
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </Card>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <p className="text-lg text-muted-foreground">{t("noWorkflows")}</p>
          <p className="text-sm text-muted-foreground">{t("noWorkflowsDesc")}</p>
        </div>
      )}

      {project.assets.length > 0 && (
        <div className="mt-8">
          <h2 className="mb-4 text-xl font-semibold">{t("assets")}</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {project.assets.map((asset: { id: string; type: string; fileName: string }) => (
              <div
                key={asset.id}
                className="relative aspect-video overflow-hidden rounded-md bg-muted"
              >
                {asset.type === "image" && (
                  <img
                    src={`/api/assets/${asset.id}/file`}
                    alt={asset.fileName}
                    className="h-full w-full object-cover"
                  />
                )}
                {asset.type === "video" && (
                  <div className="flex h-full w-full items-center justify-center">
                    <Play className="h-8 w-8 text-muted-foreground" />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
