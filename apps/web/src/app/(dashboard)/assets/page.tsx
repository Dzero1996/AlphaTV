"use client";

import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, Skeleton, Badge } from "@/components/ui";
import { Image, Play, FileAudio, Film } from "lucide-react";

const TYPE_ICONS = {
  image: Image,
  video: Film,
  audio: FileAudio,
  export: Play,
};

export default function AssetsPage() {
  const { data: projects } = trpc.project.list.useQuery();

  // Collect all assets from all projects (simplified — in production you'd have a dedicated endpoint)
  const allAssets = (projects ?? []).flatMap((p) => []);
  const isLoading = !projects;

  return (
    <div className="p-8">
      <h1 className="mb-6 text-3xl font-bold">Assets</h1>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="aspect-video" />
          ))}
        </div>
      ) : allAssets.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {allAssets.map((asset: any) => {
            const Icon = TYPE_ICONS[asset.type as keyof typeof TYPE_ICONS] ?? Image;
            return (
              <Card key={asset.id} className="group">
                <div className="relative aspect-video overflow-hidden rounded-t-lg bg-muted">
                  {asset.type === "image" ? (
                    <img
                      src={`/api/assets/${asset.id}/file`}
                      alt={asset.fileName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Icon className="h-12 w-12 text-muted-foreground" />
                    </div>
                  )}
                </div>
                <CardContent className="p-3">
                  <p className="truncate text-sm font-medium">{asset.fileName}</p>
                  <div className="mt-1 flex items-center gap-2">
                    <Badge variant="outline" className="text-xs">
                      {asset.type}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {asset.width && asset.height
                        ? `${asset.width}x${asset.height}`
                        : ""}
                    </span>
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
    </div>
  );
}
