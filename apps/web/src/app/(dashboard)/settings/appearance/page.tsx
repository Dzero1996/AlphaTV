"use client";

import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import { Sun, Moon, Monitor } from "lucide-react";

export default function AppearancePage() {
  const t = useTranslations("settings.appearance");
  const { theme, setTheme } = useTheme();
  const locale = useLocale();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  const THEMES = [
    { value: "light" as const, label: t("light"), icon: Sun, description: t("lightDesc") },
    { value: "dark" as const, label: t("dark"), icon: Moon, description: t("darkDesc") },
    { value: "system" as const, label: t("system"), icon: Monitor, description: t("systemDesc") },
  ];

  const LANGUAGES = [
    { value: "en" as const, label: t("english") },
    { value: "zh" as const, label: t("chinese") },
  ];

  const handleLocaleChange = (newLocale: string) => {
    document.cookie = `NEXT_LOCALE=${newLocale};path=/;max-age=31536000`;
    router.refresh();
  };

  return (
    <div className="p-8">
      <h1 className="mb-6 text-3xl font-bold">{t("title")}</h1>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("theme")}</CardTitle>
            <CardDescription>{t("themeDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {THEMES.map((opt) => {
              const isActive = mounted && theme === opt.value;
              return (
                <button
                  key={opt.value}
                  onClick={() => setTheme(opt.value)}
                  className={`flex w-full items-center gap-4 rounded-lg border p-4 text-left transition-colors hover:bg-accent ${
                    isActive ? "border-primary bg-accent ring-1 ring-primary" : "border-border"
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-md ${
                      isActive ? "bg-primary text-primary-foreground" : "bg-muted"
                    }`}
                  >
                    <opt.icon className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="font-medium">{opt.label}</p>
                    <p className="text-sm text-muted-foreground">{opt.description}</p>
                  </div>
                  {isActive && (
                    <div className="ml-auto">
                      <span className="rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">
                        {t("active")}
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("language")}</CardTitle>
            <CardDescription>{t("languageDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {LANGUAGES.map((opt) => {
              const isActive = locale === opt.value;
              return (
                <button
                  key={opt.value}
                  onClick={() => handleLocaleChange(opt.value)}
                  className={`flex w-full items-center gap-4 rounded-lg border p-4 text-left transition-colors hover:bg-accent ${
                    isActive ? "border-primary bg-accent ring-1 ring-primary" : "border-border"
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-md ${
                      isActive ? "bg-primary text-primary-foreground" : "bg-muted"
                    }`}
                  >
                    <span className="text-sm font-bold">{opt.value.toUpperCase()}</span>
                  </div>
                  <div>
                    <p className="font-medium">{opt.label}</p>
                  </div>
                  {isActive && (
                    <div className="ml-auto">
                      <span className="rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">
                        {t("active")}
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("preview")}</CardTitle>
            <CardDescription>{t("previewDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4 rounded-lg border p-6">
              <div className="space-y-2">
                <div className="h-4 w-3/4 rounded bg-foreground/80" />
                <div className="h-3 w-full rounded bg-foreground/20" />
                <div className="h-3 w-5/6 rounded bg-foreground/20" />
              </div>
              <div className="flex gap-2">
                <span className="rounded-md bg-primary px-3 py-1 text-xs text-primary-foreground">
                  {t("previewPrimary")}
                </span>
                <span className="rounded-md bg-secondary px-3 py-1 text-xs text-secondary-foreground">
                  {t("previewSecondary")}
                </span>
                <span className="rounded-md bg-muted px-3 py-1 text-xs text-muted-foreground">
                  {t("previewMuted")}
                </span>
              </div>
              <div className="flex gap-2">
                <div className="h-8 w-24 rounded-md border bg-card" />
                <div className="h-8 w-24 rounded-md bg-primary" />
                <div className="h-8 w-24 rounded-md bg-secondary" />
                <div className="h-8 w-24 rounded-md bg-destructive" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
