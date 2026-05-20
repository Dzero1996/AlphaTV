"use client";

import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { useTranslations } from "next-intl";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Button,
  Input,
  Label,
  Skeleton,
  Avatar,
  AvatarImage,
  AvatarFallback,
} from "@/components/ui";
import { User, Mail, Calendar } from "lucide-react";
import { toast } from "sonner";

export default function AccountPage() {
  const t = useTranslations("settings.account");
  const c = useTranslations("common");
  const [mounted, setMounted] = useState(false);
  const { data: profile, isLoading } = trpc.user.getProfile.useQuery();
  const utils = trpc.useUtils();

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");

  const updateMutation = trpc.user.updateProfile.useMutation({
    onSuccess: () => {
      utils.user.getProfile.invalidate();
      setEditing(false);
      toast.success(t("profileUpdated"));
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  if (isLoading) {
    return (
      <div className="p-8">
        <h1 className="mb-6 font-heading text-3xl font-bold tracking-tight">
          {t("title")}
        </h1>
        <Card className="border-border/40">
          <CardContent className="space-y-4 p-6">
            <Skeleton className="h-16 w-16 rounded-full" />
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-64" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!profile) return null;

  const initials = (profile.name ?? profile.email)
    .split(/[@\s]/)
    .filter((s: string) => s.length > 0)
    .slice(0, 2)
    .map((s: string) => s[0]!.toUpperCase())
    .join("");

  const handleStartEdit = () => {
    setName(profile.name ?? "");
    setEditing(true);
  };

  const handleSave = () => {
    if (!name.trim()) return;
    updateMutation.mutate({ name: name.trim() });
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
          {t("profileDesc")}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-border/40">
          <CardHeader>
            <CardTitle className="font-heading text-lg font-semibold">
              {t("profile")}
            </CardTitle>
            <CardDescription>{t("profileDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center gap-4">
              <Avatar className="h-16 w-16 ring-2 ring-border/40">
                <AvatarImage src={profile.image ?? undefined} />
                <AvatarFallback className="bg-primary/10 text-primary font-medium text-lg">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <div>
                <p className="font-heading text-lg font-semibold">
                  {profile.name ?? c("unnamed")}
                </p>
                <p className="text-sm text-muted-foreground">{profile.email}</p>
              </div>
            </div>

            {editing ? (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="name">{t("displayName")}</Label>
                  <Input
                    id="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t("displayNamePlaceholder")}
                    maxLength={100}
                  />
                </div>
                <div className="flex gap-2">
                  <Button
                    onClick={handleSave}
                    disabled={!name.trim() || updateMutation.isPending}
                  >
                    {updateMutation.isPending ? t("saving") : c("save")}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setEditing(false)}
                    disabled={updateMutation.isPending}
                  >
                    {c("cancel")}
                  </Button>
                </div>
              </div>
            ) : (
              <Button variant="outline" onClick={handleStartEdit}>
                {t("editProfile")}
              </Button>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/40">
          <CardHeader>
            <CardTitle className="font-heading text-lg font-semibold">
              {t("accountDetails")}
            </CardTitle>
            <CardDescription>{t("accountDetailsDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3 rounded-lg border border-border/40 p-3">
              <Mail className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="text-sm font-medium">{t("email")}</p>
                <p className="text-sm text-muted-foreground">{profile.email}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-lg border border-border/40 p-3">
              <User className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="text-sm font-medium">{t("userId")}</p>
                <p className="font-mono text-xs text-muted-foreground">{profile.id}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-lg border border-border/40 p-3">
              <Calendar className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="text-sm font-medium">{t("memberSince")}</p>
                <p className="text-sm text-muted-foreground">
                  {new Date(profile.createdAt).toLocaleDateString(undefined, {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
