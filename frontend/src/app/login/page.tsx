"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AudioWaveform, Lock, LogIn, Mail, ShieldCheck, User } from "lucide-react";
import { toast } from "sonner";

import { ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";
import type { AuthPortalMode } from "@/lib/types";
import { GoogleOAuthButton } from "@/components/auth/GoogleOAuthButton";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormControl, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { LanguageSelector } from "@/components/ui/LanguageSelector";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  oauth_cancelled: "Google sign-in was cancelled.",
  oauth_not_configured: "Google OAuth credentials are not configured on the backend.",
  oauth_invalid_state: "OAuth session verification failed. Please try signing in again.",
  oauth_email_unverified: "Your Google email must be verified before signing in.",
  oauth_exchange_failed: "Failed to complete Google authentication. Please try again.",
  oauth_invalid_token: "Google identity verification failed.",
  oauth_provider_error: "Google returned an authentication error.",
  account_disabled: "This account is currently disabled.",
};

function LoginFormContent() {
  const { user, isLoading, login, completeOAuthRefresh } = useAuth();
  const { t } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<AuthPortalMode>(
    searchParams.get("mode") === "admin" ? "admin" : "customer",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [notice, setNotice] = useState<string | null>(
    searchParams.get("registered") === "admin"
      ? "Admin account created successfully. Please sign in below using Admin Login."
      : null,
  );

  useEffect(() => {
    if (searchParams.get("mode") === "admin") {
      setMode("admin");
    }
    if (searchParams.get("registered") === "admin") {
      setNotice("Admin account created successfully. Please sign in below using Admin Login.");
    }
  }, [searchParams]);

  useEffect(() => {
    const oauthParam = searchParams.get("oauth");
    const oauthErr = searchParams.get("oauth_error");
    if (oauthErr) {
      setError(OAUTH_ERROR_MESSAGES[oauthErr] || "Authentication failed.");
      return;
    }
    if (oauthParam === "success" && !user) {
      void completeOAuthRefresh().then((signedInUser) => {
        if (signedInUser) {
          router.replace(signedInUser.role === "customer" ? "/dashboard" : "/admin");
        } else {
          setError("Could not establish session after Google sign-in.");
        }
      });
    }
  }, [searchParams, user, completeOAuthRefresh, router]);

  useEffect(() => {
    if (!isLoading && user) {
      router.replace(user.role === "customer" ? "/dashboard" : "/admin");
    }
  }, [isLoading, user, router]);

  function switchMode(nextMode: AuthPortalMode) {
    setMode(nextMode);
    setError(null);
    setFieldErrors({});
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const nextErrors: { email?: string; password?: string } = {};
    if (!email.trim() || !email.includes("@")) {
      nextErrors.email = "Enter a valid email address.";
    }
    if (!password) {
      nextErrors.password = "Password is required.";
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError(Object.values(nextErrors)[0] ?? "Please enter your credentials.");
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    try {
      const loggedIn =
        mode === "admin" ? await login(email, password, "admin") : await login(email, password);
      toast.success(`Signed in as ${loggedIn.name}`);
      router.replace(mode === "admin" || loggedIn.role !== "customer" ? "/admin" : "/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to sign in.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-8">
      <Card className="w-full max-w-md shadow-md">
        <CardHeader className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
                <AudioWaveform className="h-4 w-4 text-teal" />
              </span>
              <div>
                <span className="text-base font-semibold tracking-tight text-foreground">
                  {t("app.name")}
                </span>
                <span className="block text-[11px] text-muted-foreground">
                  {t("app.subtitle")}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <LanguageSelector />
              <ThemeToggle />
            </div>
          </div>

          <Tabs value={mode} onValueChange={(v) => switchMode(v as AuthPortalMode)}>
            <TabsList aria-label="Login type">
              <TabsTrigger value="customer" onClick={() => switchMode("customer")}>
                <User className="h-3.5 w-3.5" />
                {t("auth.customerLogin")}
              </TabsTrigger>
              <TabsTrigger value="admin" onClick={() => switchMode("admin")}>
                <ShieldCheck className="h-3.5 w-3.5" />
                {t("auth.adminLogin")}
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div>
            <CardTitle className="text-lg">
              {mode === "admin" ? t("auth.loginTitleAdmin") : t("auth.loginTitleCustomer")}
            </CardTitle>
            <CardDescription className="mt-1">
              {mode === "admin" ? t("auth.loginDescAdmin") : t("auth.loginDescCustomer")}
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {notice && <Alert kind="success">{notice}</Alert>}
          {error && <Alert kind="error">{error}</Alert>}

          <Form onSubmit={handleSubmit}>
            <FormItem controlId="login-email" error={fieldErrors.email}>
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
                    setFieldErrors((prev) => ({ ...prev, email: undefined }));
                  }}
                  placeholder="you@company.com"
                />
              </FormControl>
              <FormMessage />
            </FormItem>

            <FormItem controlId="login-password" error={fieldErrors.password}>
              <div className="flex items-center justify-between">
                <FormLabel className="flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                  {t("auth.passwordLabel")}
                </FormLabel>
                <Link href="/forgot-password" className="text-xs font-medium text-teal hover:underline">
                  {t("auth.forgotPassword")}
                </Link>
              </div>
              <FormControl>
                <Input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, password: undefined }));
                  }}
                />
              </FormControl>
              <FormMessage />
            </FormItem>

            <Button
              type="submit"
              variant={mode === "admin" ? "teal" : "default"}
              loading={submitting}
              className="w-full"
            >
              {mode === "admin" ? (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  {t("auth.signInAdmin")}
                </>
              ) : (
                <>
                  <LogIn className="h-4 w-4" />
                  {t("auth.signIn")}
                </>
              )}
            </Button>
          </Form>

          {mode === "customer" && (
            <>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <Separator className="flex-1" />
                <span>{t("auth.or")}</span>
                <Separator className="flex-1" />
              </div>

              <GoogleOAuthButton />
            </>
          )}

          <p className="text-center text-xs text-muted-foreground">
            {mode === "admin" ? (
              <>
                {t("auth.needAdminAccount")}{" "}
                <Link href="/signup?mode=admin" className="font-medium text-teal hover:underline">
                  {t("auth.adminReg")}
                </Link>
              </>
            ) : (
              <>
                {t("auth.needCustomerAccount")}{" "}
                <Link href="/signup" className="font-medium text-teal hover:underline">
                  {t("auth.signUpLink")}
                </Link>
              </>
            )}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background">
          <p className="text-sm text-muted-foreground">Loading sign in...</p>
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
