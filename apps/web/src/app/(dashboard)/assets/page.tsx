"use client";

import { useState, useEffect } from "react";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import { useTranslations } from "next-intl";
import {
  Card,
  CardContent,
  Skeleton,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui";
import { Image, Film, FileAudio, Play, Trash2, Eye } from "lucide-react";

const TYPE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  image: Image,
  video: Film,
  audio: FileAudio,
  export: Play,
};

const ASSET_TYPES = ["all", "image", "video", "audio", "export"] as const;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AssetsPage() {
  const t = useTranslations("assets");
  const [mounted, setMounted] = useState(false);
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [previewAsset, setPreviewAsset] = useState<{
    id: string;
    fileName: string;
    type: string;
  } | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const typeParam =
    typeFilter !== "all"
      ? ({ type: typeFilter } as { type: "image" | "video" | "audio" | "export" })
      : {};
  const { data: assets, isLoading } = trpc.asset.listAll.useQuery(typeParam);

  const utils = trpc.useUtils();
  const deleteMutation = trpc.asset.delete.useMutation({
    onSuccess: () => utils.asset.listAll.invalidate(),
  });

  const TYPE_LABELS: Record<string, string> = {
    all: t("allTypes"),
    image: t("image"),
    video: t("video"),
    audio: t("audio"),
    export: t("export"),
  };

  return (
    <div className="p-8">
      {/* Header */}
      <div
        className={`mb-8 flex flex-wrap items-center justify-between gap-4 transition-all duration-500 ${
          mounted ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
        }`}
      >
        <div>
          <h1 className="font-heading text-3xl font-bold tracking-tight">
            {t("title")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {assets ? `${assets.length} ${t("assets")}` : ""}
          </p>
        </div>
        <div className="flex gap-1 rounded-lg border border-border/40 bg-muted/50 p-1">
          {ASSET_TYPES.map((type) => (
            <button
              key={type}
              onClick={() => setTypeFilter(type)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-200 ${
                typeFilter === type
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {TYPE_LABELS[type]}
            </button>
          ))}
        </div>
      </div>

      {/* Grid */}
      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="aspect-video rounded-xl" />
          ))}
        </div>
      ) : assets && assets.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {assets
            .slice(0, 50)
            .map(
              (
                asset: RouterOutputs["asset"]["listAll"][number],
                i: number
              ) => {
                const Icon = TYPE_ICONS[asset.type] ?? Image;
                const isPreviewable =
                  asset.type === "image" || asset.type === "video";
                return (
                  <Card
                    key={asset.id}
                    className="group border-border/40 transition-all duration-200 hover:border-border"
                    style={{
                      animationDelay: `${i * 40}ms`,
                      animation: mounted ? "slideUp 0.4s ease-out both" : "none",
                    }}
                  >
                    <div
                      className="relative aspect-video cursor-pointer overflow-hidden rounded-t-xl bg-muted"
                      onClick={() =>
                        isPreviewable &&
                        setPreviewAsset({
                          id: asset.id,
                          fileName: asset.fileName,
                          type: asset.type,
                        })
                      }
                    >
                      {asset.type === "image" ? (
                        <img
                          src={`/api/assets/${asset.id}/file`}
                          alt={asset.fileName}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Icon className="h-12 w-12 text-muted-foreground/30" />
                          {isPreviewable && (
                            <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/20">
                              <Eye className="h-8 w-8 text-white opacity-0 transition-opacity group-hover:opacity-100" />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <CardContent className="p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p
                            className="truncate text-sm font-medium"
                            title={asset.fileName}
                          >
                            {asset.fileName}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            <Badge variant="outline" className="text-xs">
                              {TYPE_LABELS[asset.type] ?? asset.type}
                            </Badge>
                            {asset.width && asset.height && (
                              <span className="text-xs text-muted-foreground">
                                {asset.width}x{asset.height}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                            <span>{formatBytes(asset.sizeBytes)}</span>
                            {asset.project?.name && (
                              <>
                                <span>·</span>
                                <span className="truncate">{asset.project.name}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 shrink-0 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (confirm(t("deleteConfirm"))) {
                              deleteMutation.mutate({ id: asset.id });
                            }
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              }
            )}
        </div>
      ) : (
        <div
          className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-border/60 py-20 text-center transition-all duration-500 ${
            mounted ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
          }`}
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
            <Image className="h-6 w-6 text-muted-foreground/40" />
          </div>
          <p className="mt-4 font-heading text-lg font-semibold">
            {t("noAssets")}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("noAssetsDesc")}
          </p>
        </div>
      )}

      {/* Preview dialog */}
      <Dialog
        open={!!previewAsset}
        onOpenChange={(open) => !open && setPreviewAsset(null)}
      >
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>{previewAsset?.fileName}</DialogTitle>
          </DialogHeader>
          {previewAsset?.type === "image" && (
            <img
              src={`/api/assets/${previewAsset.id}/file`}
              alt={previewAsset.fileName}
              className="max-h-[70vh] w-full rounded-xl object-contain"
            />
          )}
          {previewAsset?.type === "video" && (
            <video
              src={`/api/assets/${previewAsset.id}/file`}
              controls
              className="max-h-[70vh] w-full rounded-xl"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
