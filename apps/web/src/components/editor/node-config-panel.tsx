"use client";

import { useEditorStore, useProviderStore, useUIStore } from "@/stores";
import { getNodeDefinition, type Capability } from "@alphatv/core";
import { useTranslations } from "next-intl";
import { Button, Input, Label, Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { X } from "lucide-react";

export function NodeConfigPanel() {
  const t = useTranslations("editor.config");
  const c = useTranslations("common");
  const { nodePanelOpen, nodePanelNodeId, closeNodePanel } = useUIStore();
  const { nodes, updateNodeData } = useEditorStore();
  const { builtInProviders, userConfigs } = useProviderStore();

  if (!nodePanelOpen || !nodePanelNodeId) return null;

  const node = nodes.find((n) => n.id === nodePanelNodeId);
  if (!node) return null;

  const def = getNodeDefinition(node.type);
  const requiredCapability = def.requiredCapability;
  const availableConfigs = userConfigs.filter((c) => {
    if (!requiredCapability) return true;
    const provider = builtInProviders.find((p) => p.id === c.providerId);
    return provider?.capabilities.includes(requiredCapability as Capability);
  });

  return (
    <div className="h-full border-l bg-card">
      <Card className="border-0 shadow-none">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-base">{node.data.label}</CardTitle>
          <Button variant="ghost" size="icon" onClick={closeNodePanel}>
            <X className="h-4 w-4" />
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>{t("label")}</Label>
            <Input
              value={node.data.label}
              onChange={(e) =>
                updateNodeData(node.id, { label: e.target.value })
              }
            />
          </div>

          {requiredCapability && (
            <div className="space-y-2">
              <Label>{t("provider")}</Label>
              {availableConfigs.length > 0 ? (
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={node.data.providerConfigId ?? ""}
                  onChange={(e) =>
                    updateNodeData(node.id, {
                      providerConfigId: e.target.value || undefined,
                      providerId: e.target.value
                        ? userConfigs.find((c) => c.id === e.target.value)?.providerId
                        : undefined,
                    })
                  }
                >
                  <option value="">{t("providerPlaceholder")}</option>
                  {availableConfigs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {t("noProvider")}.{" "}
                  <a href="/settings/providers" className="underline">
                    Settings
                  </a>
                  .
                </p>
              )}
            </div>
          )}

          <div className="space-y-2">
            <Label>{c("settings")}</Label>
            {Object.entries(def.defaultConfig).map(([key, defaultValue]) => (
              <div key={key} className="flex items-center gap-2">
                <Label className="w-24 text-xs capitalize">{t(key) !== `editor.config.${key}` ? t(key) : key}</Label>
                <Input
                  className="h-8 text-xs"
                  defaultValue={String(defaultValue)}
                  onChange={(e) => {
                    const config = {
                      ...(node.data.config as Record<string, unknown>),
                      [key]: e.target.value,
                    };
                    updateNodeData(node.id, { config });
                  }}
                />
              </div>
            ))}
          </div>

          <Button
            variant="destructive"
            size="sm"
            className="w-full"
            onClick={() => {
              useEditorStore.getState().removeNode(node.id);
              closeNodePanel();
            }}
          >
            {c("delete")}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
