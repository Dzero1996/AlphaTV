"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, useEffect } from "react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui";
import { Key, User, Palette, ArrowRight } from "lucide-react";

export default function SettingsPage() {
  const t = useTranslations("settings");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const SECTIONS = [
    {
      href: "/settings/providers",
      title: t("providers.title"),
      description: t("providers.desc"),
      icon: Key,
      color: "text-amber-500",
      bg: "bg-amber-500/10",
    },
    {
      href: "/settings/account",
      title: t("account.title"),
      description: t("account.desc"),
      icon: User,
      color: "text-blue-500",
      bg: "bg-blue-500/10",
    },
    {
      href: "/settings/appearance",
      title: t("appearance.title"),
      description: t("appearance.desc"),
      icon: Palette,
      color: "text-primary",
      bg: "bg-primary/10",
    },
  ];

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
          {t("subtitle") ?? "Manage your account and preferences"}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SECTIONS.map((section, i) => (
          <Link
            key={section.href}
            href={section.href}
            className={`transition-all duration-500 ${
              mounted ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
            }`}
            style={{ transitionDelay: `${i * 100}ms` }}
          >
            <Card className="group h-full border-border/40 transition-all duration-200 hover:border-border hover:bg-secondary/20">
              <CardHeader>
                <div
                  className={`mb-3 flex h-10 w-10 items-center justify-center rounded-xl ${section.bg} transition-transform duration-200 group-hover:scale-110`}
                >
                  <section.icon className={`h-5 w-5 ${section.color}`} />
                </div>
                <CardTitle className="font-heading text-lg font-semibold tracking-tight group-hover:text-primary transition-colors">
                  {section.title}
                </CardTitle>
                <CardDescription className="text-sm leading-relaxed">
                  {section.description}
                </CardDescription>
                <div className="mt-3 flex items-center gap-1 text-xs font-medium text-muted-foreground/40 transition-colors group-hover:text-primary">
                  Configure
                  <ArrowRight className="h-3 w-3" />
                </div>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
