"use client";

import { useState, useEffect } from "react";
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

export default function ProvidersPage() {
  const t = useTranslations("settings.providers");
  const c = useTranslations("common");
  const [mounted, setMounted] = useState(false);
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

  useEffect(() => {
    setMounted(true);
  }, []);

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
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        next[k] = typeof v === "string" ? v : JSON.stringify(v);
      }
      setFormValues(next);
    } catch {
      setJsonError(t("invalidJson"));
    }
  };

  const renderConfigField = (field: ConfigField) => {
    const value = formValues[field.key] ?? "";
    if (field.type === "select" && field.options) {
      return (
        <select
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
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
          className="h-5 w-5 rounded border-input accent-primary"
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
          <p className="mt-1 text-sm text-muted-foreground">{t("desc")}</p>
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
                    className="cursor-pointer border-border/40 transition-all duration-200 hover:border-border hover:bg-secondary/20"
                    onClick={() => handleSelectProvider(provider.id)}
                  >
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-base font-heading font-semibold">
                          {provider.name}
                        </CardTitle>
                        <Badge variant="secondary">{provider.category}</Badge>
                      </div>
                      <CardDescription>{provider.description}</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="flex flex-wrap gap-1">
                        {provider.capabilities.map((cap: Capability) => (
                          <Badge key={cap} variant="outline" className="text-xs">
                            {t(`capabilities.${cap}`)}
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

                <div className="flex items-center gap-2">
                  <Label>{t("configuration")}</Label>
                  <div className="ml-auto flex rounded-lg border border-border/40 p-0.5">
                    <button
                      type="button"
                      onClick={() => setUseJsonMode(false)}
                      className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-all duration-200 ${
                        !useJsonMode
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <FormInput className="h-3 w-3" />
                      {t("form")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setUseJsonMode(true)}
                      className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-all duration-200 ${
                        useJsonMode
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Code className="h-3 w-3" />
                      {t("json")}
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
                        {t("advancedJsonNote")}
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

      {/* Provider configs */}
      {userConfigs && userConfigs.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {userConfigs.map(
            (
              config: {
                id: string;
                providerId: string;
                label: string;
                isDefault: boolean;
                config: unknown;
              },
              i: number
            ) => {
              const providerInfo = builtInProviders?.find(
                (p) => p.id === config.providerId
              );
              return (
                <Card
                  key={config.id}
                  className="group relative border-border/40 transition-all duration-200 hover:border-border"
                  style={{
                    animationDelay: `${i * 60}ms`,
                    animation: mounted ? "slideUp 0.4s ease-out both" : "none",
                  }}
                >
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-base font-heading font-semibold">
                        {config.label}
                      </CardTitle>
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
                          {t(`capabilities.${cap}`)}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="absolute right-2 top-2 h-8 w-8 opacity-0 transition-all duration-200 group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => {
                      if (confirm(t("deleteConfirm"))) {
                        deleteConfig.mutate({ id: config.id });
                      }
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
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
            <Key className="h-6 w-6 text-muted-foreground/40" />
          </div>
          <p className="mt-4 font-heading text-lg font-semibold">
            {t("noProviders")}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("noProvidersDesc")}
          </p>
        </div>
      )}
    </div>
  );
}
