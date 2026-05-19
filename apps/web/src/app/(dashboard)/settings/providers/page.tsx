"use client";

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Label,
  Badge,
  Textarea,
} from "@/components/ui";
import { Plus, Trash2, Check, X, Key } from "lucide-react";
import { toast } from "sonner";
import type { Capability } from "@alphatv/core";

const CAPABILITY_LABELS: Record<Capability, string> = {
  "text-to-image": "Text → Image",
  "text-to-video": "Text → Video",
  "image-to-video": "Image → Video",
  "image-to-image": "Image → Image",
  "video-to-video": "Video → Video",
  llm: "LLM / Text",
};

export default function ProvidersPage() {
  const utils = trpc.useUtils();
  const { data: builtInProviders } = trpc.provider.listBuiltIn.useQuery();
  const { data: userConfigs } = trpc.provider.listUserConfigs.useQuery();

  const createConfig = trpc.provider.create.useMutation({
    onSuccess: () => {
      utils.provider.listUserConfigs.invalidate();
      setOpen(false);
      setSelectedProvider(null);
      toast.success("Provider configured");
    },
    onError: (err) => toast.error(err.message),
  });

  const deleteConfig = trpc.provider.delete.useMutation({
    onSuccess: () => {
      utils.provider.listUserConfigs.invalidate();
      toast.success("Provider removed");
    },
  });

  const [open, setOpen] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [configJson, setConfigJson] = useState("{}");
  const [jsonError, setJsonError] = useState<string | null>(null);

  const handleConfigJson = (value: string) => {
    setConfigJson(value);
    try {
      JSON.parse(value);
      setJsonError(null);
    } catch (e) {
      setJsonError("Invalid JSON");
    }
  };

  const selectedProviderInfo = builtInProviders?.find(
    (p) => p.id === selectedProvider
  );

  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">AI Providers</h1>
          <p className="text-muted-foreground">
            Configure API keys and endpoints for AI model providers
          </p>
        </div>
        <Dialog
          open={open}
          onOpenChange={(v) => {
            setOpen(v);
            if (!v) {
              setSelectedProvider(null);
              setLabel("");
              setConfigJson("{}");
              setJsonError(null);
            }
          }}
        >
          <DialogTrigger asChild>
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              Add Provider
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Add AI Provider</DialogTitle>
            </DialogHeader>

            {!selectedProvider ? (
              <div className="grid gap-3">
                {builtInProviders?.map((provider) => (
                  <Card
                    key={provider.id}
                    className="cursor-pointer transition-colors hover:bg-accent/50"
                    onClick={() => setSelectedProvider(provider.id)}
                  >
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-base">{provider.name}</CardTitle>
                        <Badge variant="secondary">{provider.category}</Badge>
                      </div>
                      <CardDescription>{provider.description}</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="flex flex-wrap gap-1">
                        {provider.capabilities.map((cap) => (
                          <Badge key={cap} variant="outline" className="text-xs">
                            {CAPABILITY_LABELS[cap] ?? cap}
                          </Badge>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  let config: Record<string, unknown>;
                  try {
                    config = JSON.parse(configJson);
                  } catch {
                    return;
                  }
                  createConfig.mutate({
                    providerId: selectedProviderInfo!.id,
                    label: label || selectedProviderInfo!.name,
                    config,
                  });
                }}
                className="space-y-4"
              >
                <div className="space-y-2">
                  <Label>Provider</Label>
                  <p className="text-sm font-medium">{selectedProviderInfo?.name}</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="label">Label</Label>
                  <Input
                    id="label"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder={selectedProviderInfo?.name}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="config">
                    Configuration (JSON)
                    {jsonError && (
                      <span className="ml-2 text-xs text-destructive">{jsonError}</span>
                    )}
                  </Label>
                  <Textarea
                    id="config"
                    value={configJson}
                    onChange={(e) => handleConfigJson(e.target.value)}
                    className="font-mono text-sm"
                    rows={6}
                    placeholder={`{"apiKey": "..."}`}
                  />
                  <p className="text-xs text-muted-foreground">
                    Enter provider-specific config. For OpenAI: {"{"}"apiKey": "sk-..."{"}"}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setSelectedProvider(null)}
                  >
                    Back
                  </Button>
                  <Button
                    type="submit"
                    className="flex-1"
                    disabled={createConfig.isPending || !!jsonError}
                  >
                    {createConfig.isPending ? "Adding..." : "Add Provider"}
                  </Button>
                </div>
              </form>
            )}
          </DialogContent>
        </Dialog>
      </div>

      {userConfigs && userConfigs.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {userConfigs.map((config) => {
            const providerInfo = builtInProviders?.find(
              (p) => p.id === config.providerId
            );
            return (
              <Card key={config.id} className="group relative">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">{config.label}</CardTitle>
                    {config.isDefault && (
                      <Badge variant="secondary">
                        <Check className="mr-1 h-3 w-3" />
                        Default
                      </Badge>
                    )}
                  </div>
                  <CardDescription>
                    {providerInfo?.name ?? config.providerId}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-1">
                    {providerInfo?.capabilities.map((cap) => (
                      <Badge key={cap} variant="outline" className="text-xs">
                        {CAPABILITY_LABELS[cap] ?? cap}
                      </Badge>
                    ))}
                  </div>
                </CardContent>
                <Button
                  variant="ghost"
                  size="icon"
                  className="absolute right-2 top-2 opacity-0 group-hover:opacity-100"
                  onClick={() => {
                    if (confirm("Remove this provider?")) {
                      deleteConfig.mutate({ id: config.id });
                    }
                  }}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Key className="mb-4 h-16 w-16 text-muted-foreground" />
          <p className="text-lg text-muted-foreground">No providers configured</p>
          <p className="text-sm text-muted-foreground">
            Add an AI provider to start generating content
          </p>
        </div>
      )}
    </div>
  );
}
