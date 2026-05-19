"use client";

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { useTranslations } from "next-intl";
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
import { Plus, Trash2, Check, Key, Code, FormInput } from "lucide-react";
import { toast } from "sonner";
import type { Capability, ConfigField } from "@alphatv/core";

const CAPABILITY_LABELS: Record<Capability, string> = {
  "text-to-image": "Text → Image",
  "text-to-video": "Text → Video",
  "image-to-video": "Image → Video",
  "image-to-image": "Image → Image",
  "video-to-video": "Video → Video",
  llm: "LLM / Text",
  "text-to-speech": "Text → Speech",
};

export default function ProvidersPage() {
  const t = useTranslations("settings.providers");
  const c = useTranslations("common");
  const utils = trpc.useUtils();
  const { data: builtInProviders } = trpc.provider.listBuiltIn.useQuery();
  const { data: userConfigs } = trpc.provider.listUserConfigs.useQuery();

  const createConfig = trpc.provider.create.useMutation({
    onSuccess: () => {
      utils.provider.listUserConfigs.invalidate();
      setOpen(false);
      setSelectedProvider(null);
      toast.success(t("addProvider"));
    },
    onError: (err) => toast.error(err.message),
  });

  const deleteConfig = trpc.provider.delete.useMutation({
    onSuccess: () => {
      utils.provider.listUserConfigs.invalidate();
      toast.success(t("deleteConfirm").slice(0, -1));
    },
  });

  const [open, setOpen] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [configJson, setConfigJson] = useState("{}");
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [useJsonMode, setUseJsonMode] = useState(false);

  const selectedProviderInfo = builtInProviders?.find(
    (p) => p.id === selectedProvider
  );

  const handleSelectProvider = (providerId: string) => {
    setSelectedProvider(providerId);
    const provider = builtInProviders?.find((p) => p.id === providerId);
    if (provider) {
      const initial: Record<string, string> = {};
      for (const field of provider.configFields) {
        initial[field.key] = field.defaultValue != null ? String(field.defaultValue) : "";
      }
      setFormValues(initial);
      // Generate initial JSON from defaults
      const jsonObj: Record<string, unknown> = {};
      for (const field of provider.configFields) {
        if (initial[field.key]) jsonObj[field.key] = initial[field.key];
        else if (field.defaultValue != null) jsonObj[field.key] = field.defaultValue;
      }
      setConfigJson(JSON.stringify(jsonObj, null, 2));
      setUseJsonMode(false);
    }
  };

  const handleFormChange = (key: string, value: string) => {
    const next = { ...formValues, [key]: value };
    setFormValues(next);
    // Sync to JSON
    const jsonObj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(next)) {
      if (v) jsonObj[k] = v;
    }
    setConfigJson(JSON.stringify(jsonObj, null, 2));
  };

  const handleConfigJson = (value: string) => {
    setConfigJson(value);
    try {
      const parsed = JSON.parse(value);
      setJsonError(null);
      // Sync form values from JSON
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        next[k] = typeof v === "string" ? v : JSON.stringify(v);
      }
      setFormValues(next);
    } catch {
      setJsonError("Invalid JSON");
    }
  };

  const renderConfigField = (field: ConfigField) => {
    const value = formValues[field.key] ?? "";
    if (field.type === "select" && field.options) {
      return (
        <select
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          value={value}
          onChange={(e) => handleFormChange(field.key, e.target.value)}
        >
          {field.options.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      );
    }
    if (field.type === "boolean") {
      return (
        <input
          type="checkbox"
          checked={value === "true"}
          onChange={(e) => handleFormChange(field.key, e.target.checked ? "true" : "false")}
          className="h-5 w-5 rounded border-input"
        />
      );
    }
    return (
      <Input
        type={field.type === "password" ? "password" : "text"}
        value={value}
        onChange={(e) => handleFormChange(field.key, e.target.value)}
        placeholder={field.placeholder}
      />
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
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
  };

  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">{t("title")}</h1>
          <p className="text-muted-foreground">{t("desc")}</p>
        </div>
        <Dialog
          open={open}
          onOpenChange={(v) => {
            setOpen(v);
            if (!v) {
              setSelectedProvider(null);
              setLabel("");
              setConfigJson("{}");
              setFormValues({});
              setJsonError(null);
              setUseJsonMode(false);
            }
          }}
        >
          <DialogTrigger asChild>
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              {t("addProvider")}
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>{t("addProvider")}</DialogTitle>
            </DialogHeader>

            {!selectedProvider ? (
              <div className="grid gap-3 max-h-[60vh] overflow-y-auto">
                {builtInProviders?.map((provider) => (
                  <Card
                    key={provider.id}
                    className="cursor-pointer transition-colors hover:bg-accent/50"
                    onClick={() => handleSelectProvider(provider.id)}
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
                        {provider.capabilities.map((cap: Capability) => (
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
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label>{c("settings")}</Label>
                  <p className="text-sm font-medium">{selectedProviderInfo?.name}</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="label">{t("providerLabel")}</Label>
                  <Input
                    id="label"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder={selectedProviderInfo?.name}
                  />
                </div>

                {/* Mode toggle */}
                <div className="flex items-center gap-2">
                  <Label>Configuration</Label>
                  <div className="ml-auto flex rounded-lg border p-0.5">
                    <button
                      type="button"
                      onClick={() => setUseJsonMode(false)}
                      className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                        !useJsonMode ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                      }`}
                    >
                      <FormInput className="h-3 w-3" />
                      Form
                    </button>
                    <button
                      type="button"
                      onClick={() => setUseJsonMode(true)}
                      className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                        useJsonMode ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                      }`}
                    >
                      <Code className="h-3 w-3" />
                      JSON
                    </button>
                  </div>
                </div>

                {useJsonMode ? (
                  <div className="space-y-2">
                    <Textarea
                      value={configJson}
                      onChange={(e) => handleConfigJson(e.target.value)}
                      className="font-mono text-sm"
                      rows={8}
                    />
                    {jsonError && (
                      <p className="text-xs text-destructive">{jsonError}</p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {selectedProviderInfo?.configFields.map((field) => (
                      <div key={field.key} className="space-y-1.5">
                        <Label>
                          {field.label}
                          {field.required && <span className="text-destructive"> *</span>}
                        </Label>
                        {renderConfigField(field)}
                        {field.help && (
                          <p className="text-xs text-muted-foreground">{field.help}</p>
                        )}
                      </div>
                    ))}
                    {selectedProviderInfo && selectedProviderInfo.configFields.length === 0 && (
                      <p className="text-sm text-muted-foreground">
                        This provider uses advanced JSON configuration. Switch to JSON mode to edit.
                      </p>
                    )}
                  </div>
                )}

                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setSelectedProvider(null)}
                  >
                    {c("back")}
                  </Button>
                  <Button
                    type="submit"
                    className="flex-1"
                    disabled={createConfig.isPending || !!jsonError}
                  >
                    {createConfig.isPending ? c("loading") : c("create")}
                  </Button>
                </div>
              </form>
            )}
          </DialogContent>
        </Dialog>
      </div>

      {userConfigs && userConfigs.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {userConfigs.map((config: { id: string; providerId: string; label: string; isDefault: boolean; config: unknown }) => {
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
                        {t("setDefault")}
                      </Badge>
                    )}
                  </div>
                  <CardDescription>
                    {providerInfo?.name ?? config.providerId}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-1">
                    {providerInfo?.capabilities.map((cap: Capability) => (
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
                    if (confirm(t("deleteConfirm"))) {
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
          <p className="text-lg text-muted-foreground">{t("noProviders")}</p>
          <p className="text-sm text-muted-foreground">{t("noProvidersDesc")}</p>
        </div>
      )}
    </div>
  );
}
