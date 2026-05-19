import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";
import { Key, User, Palette } from "lucide-react";

const SETTINGS_SECTIONS = [
  {
    href: "/settings/providers",
    title: "AI Providers",
    description: "Configure API keys and endpoints for AI model providers",
    icon: Key,
  },
  {
    href: "/settings/account",
    title: "Account",
    description: "Manage your account settings and preferences",
    icon: User,
  },
  {
    href: "/settings/appearance",
    title: "Appearance",
    description: "Customize theme, layout, and display options",
    icon: Palette,
  },
];

export default function SettingsPage() {
  return (
    <div className="p-8">
      <h1 className="mb-6 text-3xl font-bold">Settings</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SETTINGS_SECTIONS.map((section) => (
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
