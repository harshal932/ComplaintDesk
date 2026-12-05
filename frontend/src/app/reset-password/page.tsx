"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, KeyRound, Lock } from "lucide-react";

import { ApiError, authApi } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n-context";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormControl, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { LanguageSelector } from "@/components/ui/LanguageSelector";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

function ResetPasswordContent() {
  const { t } = useLanguage();
  const searchParams = useSearchParams();
  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    token?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    const queryToken = searchParams.get("token");
    if (queryToken) {
      setToken(queryToken);
    }
  }, [searchParams]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const nextFieldErrors: typeof fieldErrors = {};
    if (token.trim().length < 16) {
      nextFieldErrors.token = "Please enter a valid reset token.";
    }
    if (newPassword.length < 8) {
      nextFieldErrors.newPassword = "New password must be at least 8 characters long.";
    }
    if (newPassword !== confirmPassword) {
      nextFieldErrors.confirmPassword = "Passwords do not match.";
    }
    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setError(Object.values(nextFieldErrors)[0] ?? "Please fix highlighted fields.");
      return;
    }
    setFieldErrors({});

    setSubmitting(true);
    try {
      const res = await authApi.resetPassword(token.trim(), newPassword);
      setSuccess(res.detail);
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to reset password.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-8">
      <Card className="w-full max-w-md shadow-md">
        <CardHeader className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-lg">
              <KeyRound className="h-4 w-4 text-teal" />
              {t("auth.chooseNewPassword")}
            </CardTitle>
            <div className="flex items-center gap-2">
              <LanguageSelector />
              <ThemeToggle />
            </div>
          </div>
          <CardDescription>{t("auth.chooseNewPasswordDesc")}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {error && <Alert kind="error">{error}</Alert>}
          {success && (
            <div className="space-y-3">
              <Alert kind="success">{success}</Alert>
              <Button className="w-full" asChild>
                <Link href="/login">{t("auth.goToSignIn")}</Link>
              </Button>
            </div>
          )}

          {!success && (
            <Form onSubmit={handleSubmit}>
              <FormItem controlId="reset-token" error={fieldErrors.token}>
                <FormLabel className="flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
                  {t("auth.resetTokenLabel")}
                </FormLabel>
                <FormControl>
                  <Input
                    type="text"
                    required
                    value={token}
                    onChange={(e) => {
                      setToken(e.target.value);
                      setFieldErrors((prev) => ({ ...prev, token: undefined }));
                    }}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>

              <FormItem controlId="reset-new-password" error={fieldErrors.newPassword}>
                <FormLabel className="flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                  {t("auth.newPasswordMinLabel")}
                </FormLabel>
                <FormControl>
                  <Input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      setFieldErrors((prev) => ({ ...prev, newPassword: undefined }));
                    }}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>

              <FormItem controlId="reset-confirm-password" error={fieldErrors.confirmPassword}>
                <FormLabel>{t("auth.confirmNewPasswordLabel")}</FormLabel>
                <FormControl>
                  <Input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                    }}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>

              <Button type="submit" loading={submitting} className="w-full">
                {t("auth.updatePasswordBtn")}
              </Button>
            </Form>
          )}

          <p className="text-center text-xs text-muted-foreground">
            <Link href="/login" className="inline-flex items-center gap-1 font-medium text-teal hover:underline">
              <ArrowLeft className="h-3 w-3" />
              {t("auth.backToSignIn")}
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background">
          <p className="text-sm text-muted-foreground">Loading reset page...</p>
        </div>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
