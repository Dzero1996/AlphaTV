"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui";
import { Key, User, Palette } from "lucide-react";

export default function SettingsPage() {
  const t = useTranslations("settings");

  const SECTIONS = [
    {
      href: "/settings/providers",
      title: t("providers.title"),
      description: t("providers.desc"),
      icon: Key,
    },
    {
      href: "/settings/account",
      title: t("account.title"),
      description: t("account.desc"),
      icon: User,
    },
    {
      href: "/settings/appearance",
      title: t("appearance.title"),
      description: t("appearance.desc"),
      icon: Palette,
    },
  ];

  return (
    <div className="p-8">
      <h1 className="mb-6 text-3xl font-bold">{t("title")}</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SECTIONS.map((section) => (
          <Link key={section.href} href={section.href}>
            <Card className="h-full transition-colors hover:bg-accent/50">
              <CardHeader>
                <section.icon className="mb-2 h-6 w-6 text-primary" />
                <CardTitle className="text-lg">{section.title}</CardTitle>
                <CardDescription>{section.description}</CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
