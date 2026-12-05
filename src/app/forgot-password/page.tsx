"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, KeyRound, Mail } from "lucide-react";

import { ApiError, authApi } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n-context";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormControl, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { LanguageSelector } from "@/components/ui/LanguageSelector";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export default function ForgotPasswordPage() {
  const { t } = useLanguage();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | undefined>(undefined);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!email.trim() || !email.includes("@")) {
      setEmailError("Enter a valid email address.");
      setError("Enter a valid email address.");
      return;
    }
    setEmailError(undefined);
    setSubmitting(true);
    try {
      const res = await authApi.forgotPassword(email);
      setSuccess(res.detail);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to request password reset.");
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
              {t("auth.resetTitle")}
            </CardTitle>
            <div className="flex items-center gap-2">
              <LanguageSelector />
              <ThemeToggle />
            </div>
          </div>
          <CardDescription>{t("auth.resetDesc")}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {error && <Alert kind="error">{error}</Alert>}
          {success && <Alert kind="success">{success}</Alert>}

          <Form onSubmit={handleSubmit}>
            <FormItem controlId="forgot-email" error={emailError}>
              <FormLabel className="flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-muted-foreground" />
                {t("auth.emailLabel")}
              </FormLabel>
              <FormControl>
                <Input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setEmailError(undefined);
                  }}
                />
              </FormControl>
              <FormMessage />
            </FormItem>

            <Button type="submit" loading={submitting} className="w-full">
              {t("auth.sendResetLink")}
            </Button>
          </Form>

          <div className="flex justify-between text-xs text-muted-foreground">
            <Link href="/login" className="inline-flex items-center gap-1 font-medium text-teal hover:underline">
              <ArrowLeft className="h-3 w-3" />
              {t("auth.backToSignIn")}
            </Link>
            <Link href="/reset-password" className="font-medium text-teal hover:underline">
              {t("auth.haveResetToken")}
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
