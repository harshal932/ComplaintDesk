"use client";

import React, { useEffect, useState } from "react";
import { KeyRound, Languages, Monitor, Moon, Save, Sun, UserCog } from "lucide-react";
import { toast } from "sonner";

import { ApiError, authApi } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { LOCALE_OPTIONS, type AppLocale } from "@/lib/i18n";
import { useLanguage } from "@/lib/i18n-context";
import { useTheme } from "@/lib/theme-context";
import type { ThemePreference } from "@/lib/types";
import { AppShell } from "@/components/layout/AppShell";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { Alert } from "@/components/ui/Alert";
import { RoleBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormControl, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { NativeSelect } from "@/components/ui/select";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export default function AccountSettingsPage() {
  const { user, updateUserProfile } = useAuth();
  const { locale, setLocale, t } = useLanguage();
  const { preference, resolvedTheme, setPreference } = useTheme();

  const [name, setName] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [profileFeedback, setProfileFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordErrors, setPasswordErrors] = useState<{
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [passwordFeedback, setPasswordFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (user) {
      setName(user.name);
    }
  }, [user]);

  async function handleProfileSubmit(e: React.FormEvent) {
    e.preventDefault();
    setProfileFeedback(null);
    if (name.trim().length < 2) {
      setNameError("Name must be at least 2 characters.");
      setProfileFeedback({ kind: "error", text: "Name must be at least 2 characters." });
      return;
    }
    setNameError(undefined);
    setSavingProfile(true);
    try {
      const themeToSave: ThemePreference =
        preference === "system" ? resolvedTheme : preference;
      await updateUserProfile({ name: name.trim(), theme_preference: themeToSave });
      setProfileFeedback({ kind: "success", text: "Profile updated." });
      toast.success("Profile updated.");
    } catch (err) {
      setProfileFeedback({
        kind: "error",
        text: err instanceof ApiError ? err.message : "Failed to update profile.",
      });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPasswordFeedback(null);

    const nextPwdErrors: typeof passwordErrors = {};
    if (newPassword.length < 8) {
      nextPwdErrors.newPassword = "New password must be at least 8 characters.";
    }
    if (newPassword !== confirmPassword) {
      nextPwdErrors.confirmPassword = "New passwords do not match.";
    }
    if (Object.keys(nextPwdErrors).length > 0) {
      setPasswordErrors(nextPwdErrors);
      setPasswordFeedback({
        kind: "error",
        text: Object.values(nextPwdErrors)[0] ?? "Please fix highlighted fields.",
      });
      return;
    }
    setPasswordErrors({});

    setSavingPassword(true);
    try {
      await authApi.changePassword({
        current_password: user?.has_password ? currentPassword : undefined,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordFeedback({
        kind: "success",
        text: "Password updated and active sessions refreshed.",
      });
      toast.success("Password updated.");
    } catch (err) {
      setPasswordFeedback({
        kind: "error",
        text: err instanceof ApiError ? err.message : "Failed to update password.",
      });
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <ProtectedRoute>
      <AppShell
        title={t("settings.title")}
        breadcrumbs={[
          { label: user?.role === "customer" ? t("shell.dashboard") : "Admin", href: user?.role === "customer" ? "/dashboard" : "/admin" },
          { label: t("shell.settings") },
        ]}
      >
        <div className="mx-auto max-w-3xl space-y-6">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <UserCog className="h-4 w-4 text-teal" />
                  {t("settings.profileCardTitle")}
                </CardTitle>
                <CardDescription className="mt-1">{t("settings.profileCardDesc")}</CardDescription>
              </div>
              {user && <RoleBadge role={user.role} />}
            </CardHeader>

            <CardContent className="space-y-4">
              {profileFeedback && <Alert kind={profileFeedback.kind}>{profileFeedback.text}</Alert>}

              <Form onSubmit={handleProfileSubmit}>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormItem controlId="profile-name" error={nameError}>
                    <FormLabel>{t("auth.fullNameLabel")}</FormLabel>
                    <FormControl>
                      <Input
                        type="text"
                        required
                        minLength={2}
                        value={name}
                        onChange={(e) => {
                          setName(e.target.value);
                          setNameError(undefined);
                        }}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                  <FormItem controlId="profile-email">
                    <FormLabel>{t("auth.emailLabel")}</FormLabel>
                    <FormControl>
                      <Input
                        type="email"
                        disabled
                        value={user?.email || ""}
                      />
                    </FormControl>
                  </FormItem>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-3 rounded-lg border border-border bg-muted/40 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-foreground">
                        {t("settings.appearance")}
                      </span>
                      <ThemeToggle />
                    </div>
                    <RadioGroup
                      aria-label={t("settings.themePreference")}
                      value={preference}
                      onValueChange={(val) => setPreference(val as ThemePreference)}
                      className="grid grid-cols-3 gap-2"
                    >
                      <Label
                        htmlFor="theme-pref-system"
                        className="flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-2 text-xs font-medium hover:bg-secondary"
                      >
                        <RadioGroupItem value="system" id="theme-pref-system" />
                        <Monitor className="h-3.5 w-3.5 text-muted-foreground" />
                        <span>{t("settings.themeSystem")}</span>
                      </Label>
                      <Label
                        htmlFor="theme-pref-light"
                        className="flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-2 text-xs font-medium hover:bg-secondary"
                      >
                        <RadioGroupItem value="light" id="theme-pref-light" />
                        <Sun className="h-3.5 w-3.5 text-amber-500" />
                        <span>{t("settings.themeLight")}</span>
                      </Label>
                      <Label
                        htmlFor="theme-pref-dark"
                        className="flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-2 text-xs font-medium hover:bg-secondary"
                      >
                        <RadioGroupItem value="dark" id="theme-pref-dark" />
                        <Moon className="h-3.5 w-3.5 text-teal" />
                        <span>{t("settings.themeDark")}</span>
                      </Label>
                    </RadioGroup>
                  </div>

                  <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3.5">
                    <div className="space-y-1.5">
                      <Label
                        htmlFor="settings-language-select"
                        className="flex items-center gap-1.5 text-xs font-medium text-foreground"
                      >
                        <Languages className="h-3.5 w-3.5 text-teal" />
                        {t("settings.interfaceLanguage")}
                      </Label>
                      <NativeSelect
                        id="settings-language-select"
                        value={locale}
                        onChange={(e) => setLocale(e.target.value as AppLocale)}
                        className="h-8 text-xs"
                      >
                        {LOCALE_OPTIONS.map((opt) => (
                          <option key={opt.code} value={opt.code}>
                            {opt.nativeLabel} ({opt.englishLabel})
                          </option>
                        ))}
                      </NativeSelect>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      <p>
                        {t("settings.emailVerification")}{" "}
                        <strong className="text-foreground">
                          {user?.email_verified
                            ? t("settings.verified")
                            : t("settings.pendingStatus")}
                        </strong>
                      </p>
                      <p className="mt-1">
                        {t("settings.linkedMethods")}{" "}
                        <strong className="text-foreground">
                          {[
                            user?.has_password ? "Password" : null,
                            ...(user?.oauth_providers || []).map((p) =>
                              p === "google" ? "Google OAuth" : p,
                            ),
                          ]
                            .filter(Boolean)
                            .join(", ") || "—"}
                        </strong>
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button type="submit" size="sm" loading={savingProfile}>
                    <Save className="h-3.5 w-3.5" />
                    {t("settings.saveProfileBtn")}
                  </Button>
                </div>
              </Form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-teal" />
                {user?.has_password
                  ? t("settings.passwordCardTitle")
                  : t("settings.setPasswordCardTitle")}
              </CardTitle>
              <CardDescription>
                {user?.has_password
                  ? "Updating your password revokes other active sessions."
                  : "Your account uses OAuth; set a password to enable email/password fallback sign-in."}
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {passwordFeedback && (
                <Alert kind={passwordFeedback.kind}>{passwordFeedback.text}</Alert>
              )}

              <Form onSubmit={handlePasswordSubmit}>
                {user?.has_password && (
                  <FormItem controlId="current-password">
                    <FormLabel>{t("settings.currentPassword")}</FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        required
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                      />
                    </FormControl>
                  </FormItem>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormItem controlId="new-password" error={passwordErrors.newPassword}>
                    <FormLabel>{t("settings.newPassword")}</FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => {
                          setNewPassword(e.target.value);
                          setPasswordErrors((prev) => ({ ...prev, newPassword: undefined }));
                        }}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                  <FormItem controlId="confirm-new-password" error={passwordErrors.confirmPassword}>
                    <FormLabel>{t("settings.confirmNewPassword")}</FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          setPasswordErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                        }}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                </div>

                <div className="flex justify-end">
                  <Button type="submit" size="sm" loading={savingPassword}>
                    <KeyRound className="h-3.5 w-3.5" />
                    {user?.has_password
                      ? t("settings.passwordCardTitle")
                      : t("settings.setPasswordBtn")}
                  </Button>
                </div>
              </Form>
            </CardContent>
          </Card>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
