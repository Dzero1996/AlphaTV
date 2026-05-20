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
      <div
        className={`mb-8 transition-all duration-500 ${
          mounted ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
        }`}
      >
        <h1 className="font-heading text-3xl font-bold tracking-tight">
          {t("title")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("themeDesc")}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Theme selector */}
        <Card className="border-border/40">
          <CardHeader>
            <CardTitle className="font-heading text-lg font-semibold">
              {t("theme")}
            </CardTitle>
            <CardDescription>{t("themeDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {THEMES.map((opt) => {
              const isActive = mounted && theme === opt.value;
              return (
                <button
                  key={opt.value}
                  onClick={() => setTheme(opt.value)}
                  className={`flex w-full items-center gap-4 rounded-lg border p-4 text-left transition-all duration-200 hover:bg-secondary/50 ${
                    isActive
                      ? "border-primary/50 bg-primary/5 ring-1 ring-primary/20"
                      : "border-border/40"
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-lg transition-colors duration-200 ${
                      isActive
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    <opt.icon className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="font-medium text-sm">{opt.label}</p>
                    <p className="text-xs text-muted-foreground">{opt.description}</p>
                  </div>
                  {isActive && (
                    <div className="ml-auto">
                      <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                        {t("active")}
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </CardContent>
        </Card>

        {/* Language selector */}
        <Card className="border-border/40">
          <CardHeader>
            <CardTitle className="font-heading text-lg font-semibold">
              {t("language")}
            </CardTitle>
            <CardDescription>{t("languageDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {LANGUAGES.map((opt) => {
              const isActive = locale === opt.value;
              return (
                <button
                  key={opt.value}
                  onClick={() => handleLocaleChange(opt.value)}
                  className={`flex w-full items-center gap-4 rounded-lg border p-4 text-left transition-all duration-200 hover:bg-secondary/50 ${
                    isActive
                      ? "border-primary/50 bg-primary/5 ring-1 ring-primary/20"
                      : "border-border/40"
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-lg font-heading text-sm font-bold transition-colors duration-200 ${
                      isActive
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {opt.value.toUpperCase()}
                  </div>
                  <div>
                    <p className="font-medium text-sm">{opt.label}</p>
                  </div>
                  {isActive && (
                    <div className="ml-auto">
                      <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                        {t("active")}
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </CardContent>
        </Card>

        {/* Preview card */}
        <Card className="border-border/40 lg:col-span-2">
          <CardHeader>
            <CardTitle className="font-heading text-lg font-semibold">
              {t("preview")}
            </CardTitle>
            <CardDescription>{t("previewDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4 rounded-xl border border-border/40 p-6">
              <div className="space-y-2">
                <div className="h-4 w-3/4 rounded bg-foreground/80" />
                <div className="h-3 w-full rounded bg-foreground/15" />
                <div className="h-3 w-5/6 rounded bg-foreground/15" />
              </div>
              <div className="flex gap-2">
                <span className="rounded-lg bg-primary px-3 py-1 text-xs font-medium text-primary-foreground">
                  {t("previewPrimary")}
                </span>
                <span className="rounded-lg bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
                  {t("previewSecondary")}
                </span>
                <span className="rounded-lg bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
                  {t("previewMuted")}
                </span>
              </div>
              <div className="flex gap-2">
                <div className="h-8 w-24 rounded-lg border border-border/40 bg-card" />
                <div className="h-8 w-24 rounded-lg bg-primary" />
                <div className="h-8 w-24 rounded-lg bg-secondary" />
                <div className="h-8 w-24 rounded-lg bg-destructive" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
