"use client";

import { useState } from "react";
import { trpc, type RouterOutputs } from "@/lib/trpc";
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
import {
  Image,
  Film,
  FileAudio,
  Play,
  Trash2,
  Eye,
} from "lucide-react";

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
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [previewAsset, setPreviewAsset] = useState<{
    id: string;
    fileName: string;
    type: string;
  } | null>(null);

  const typeParam =
    typeFilter !== "all"
      ? ({ type: typeFilter } as { type: "image" | "video" | "audio" | "export" })
      : {};
  const { data: assets, isLoading } = trpc.asset.listAll.useQuery(typeParam);

  const utils = trpc.useUtils();
  const deleteMutation = trpc.asset.delete.useMutation({
    onSuccess: () => utils.asset.listAll.invalidate(),
  });

  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-3xl font-bold">Assets</h1>
        <div className="flex gap-1 rounded-lg bg-muted p-1">
          {ASSET_TYPES.map((type) => (
            <button
              key={type}
              onClick={() => setTypeFilter(type)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                typeFilter === type
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {type === "all" ? "All" : type.charAt(0).toUpperCase() + type.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="aspect-video" />
          ))}
        </div>
      ) : assets && assets.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {assets.slice(0, 50).map((asset: RouterOutputs["asset"]["listAll"][number]) => {
            const Icon = TYPE_ICONS[asset.type] ?? Image;
            const isPreviewable = asset.type === "image" || asset.type === "video";
            return (
              <Card key={asset.id} className="group relative">
                <div
                  className="relative aspect-video cursor-pointer overflow-hidden rounded-t-lg bg-muted"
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
                      className="h-full w-full object-cover transition-transform group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Icon className="h-12 w-12 text-muted-foreground" />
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
                      <p className="truncate text-sm font-medium" title={asset.fileName}>
                        {asset.fileName}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <Badge variant="outline" className="text-xs">
                          {asset.type}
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
                      className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirm("Delete this asset?")) {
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
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Image className="mb-4 h-16 w-16 text-muted-foreground" />
          <p className="text-lg text-muted-foreground">No assets yet</p>
          <p className="text-sm text-muted-foreground">
            Assets will appear here when you generate images or videos from workflows
          </p>
        </div>
      )}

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
              className="max-h-[70vh] w-full rounded-lg object-contain"
            />
          )}
          {previewAsset?.type === "video" && (
            <video
              src={`/api/assets/${previewAsset.id}/file`}
              controls
              className="max-h-[70vh] w-full rounded-lg"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
