"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AudioWaveform, KeyRound, Lock, Mail, ShieldCheck, User, UserPlus } from "lucide-react";
import { toast } from "sonner";

import { ApiError, authApi } from "@/lib/api-client";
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

function SignupFormContent() {
  const { user, isLoading, register } = useAuth();
  const { t } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [mode, setMode] = useState<AuthPortalMode>(
    searchParams.get("mode") === "admin" ? "admin" : "customer",
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [adminCode, setAdminCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
    adminCode?: string;
  }>({});

  useEffect(() => {
    if (searchParams.get("mode") === "admin") {
      setMode("admin");
    }
  }, [searchParams]);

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
    const nextFieldErrors: typeof fieldErrors = {};
    if (name.trim().length < 2) {
      nextFieldErrors.name = "Name must be at least 2 characters long.";
    }
    if (!email.trim() || !email.includes("@")) {
      nextFieldErrors.email = "Enter a valid email address.";
    }
    if (password.length < 8) {
      nextFieldErrors.password = "Password must be at least 8 characters long.";
    }
    if (confirmPassword && password !== confirmPassword) {
      nextFieldErrors.confirmPassword = "Passwords do not match.";
    }
    if (mode === "admin" && !adminCode.trim()) {
      nextFieldErrors.adminCode = "Admin registration code is required.";
    }
    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setError(Object.values(nextFieldErrors)[0] ?? "Please fix highlighted fields.");
      return;
    }
    setFieldErrors({});

    setSubmitting(true);
    try {
      if (mode === "admin") {
        await authApi.registerAdmin({
          name: name.trim(),
          email: email.trim(),
          password,
          admin_code: adminCode.trim(),
        });
        toast.success("Admin account created. Please sign in via Admin Login.");
        router.replace("/login?mode=admin&registered=admin");
      } else {
        await register(name, email, password);
        toast.success("Welcome to ComplaintDesk!");
        router.replace("/dashboard");
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 503) {
          setError(
            "Admin registration is currently unavailable because ADMIN_REGISTRATION_CODE is not configured on the backend server.",
          );
        } else if (err.status === 403 && mode === "admin") {
          setFieldErrors({
            adminCode: "The entered code does not match the server's configured registration code.",
          });
          setError(err.message);
        } else if (err.status === 409) {
          setFieldErrors({ email: err.message });
          setError(err.message);
        } else {
          setError(err.message);
        }
      } else {
        setError("Registration failed.");
      }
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

          <Tabs
            value={mode}
            onValueChange={(value) => switchMode(value as AuthPortalMode)}
            aria-label="Registration type"
          >
            <TabsList aria-label="Registration type">
              <TabsTrigger value="customer" onClick={() => switchMode("customer")}>
                <UserPlus className="h-3.5 w-3.5" />
                {t("auth.customerReg")}
              </TabsTrigger>
              <TabsTrigger value="admin" onClick={() => switchMode("admin")}>
                <ShieldCheck className="h-3.5 w-3.5" />
                {t("auth.adminReg")}
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div>
            <CardTitle className="text-lg">
              {mode === "admin" ? t("auth.signupTitleAdmin") : t("auth.signupTitleCustomer")}
            </CardTitle>
            <CardDescription className="mt-1">
              {mode === "admin" ? t("auth.signupDescAdmin") : t("auth.signupDescCustomer")}
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {error && <Alert kind="error">{error}</Alert>}

          <Form onSubmit={handleSubmit}>
            <FormItem controlId="register-name" error={fieldErrors.name}>
              <FormLabel className="flex items-center gap-1.5">
                <User className="h-3.5 w-3.5 text-muted-foreground" />
                {t("auth.fullNameLabel")}
              </FormLabel>
              <FormControl>
                <Input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, name: undefined }));
                  }}
                  placeholder="Jane Doe"
                />
              </FormControl>
              <FormMessage />
            </FormItem>

            <FormItem controlId="register-email" error={fieldErrors.email}>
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

            <FormItem controlId="register-password" error={fieldErrors.password}>
              <FormLabel className="flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                {t("auth.passwordMinLabel")}
              </FormLabel>
              <FormControl>
                <Input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, password: undefined }));
                  }}
                />
              </FormControl>
              <FormMessage />
            </FormItem>

            <FormItem controlId="register-confirm-password" error={fieldErrors.confirmPassword}>
              <FormLabel>{t("auth.confirmPasswordLabel")}</FormLabel>
              <FormControl>
                <Input
                  type="password"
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

            {mode === "admin" && (
              <FormItem controlId="register-admin-code" error={fieldErrors.adminCode}>
                <FormLabel className="flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-teal" />
                  {t("auth.adminCodeLabel")}
                </FormLabel>
                <FormControl>
                  <Input
                    type="password"
                    required
                    autoComplete="off"
                    value={adminCode}
                    onChange={(e) => {
                      setAdminCode(e.target.value);
                      setFieldErrors((prev) => ({ ...prev, adminCode: undefined }));
                    }}
                    placeholder={t("auth.adminCodePlaceholder")}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}

            <Button type="submit" variant={mode === "admin" ? "teal" : "default"} loading={submitting} className="w-full">
              {mode === "admin" ? (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  {t("auth.createAdminAccount")}
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4" />
                  {t("auth.createAccount")}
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

              <GoogleOAuthButton label={t("auth.signUpGoogle")} />
            </>
          )}

          <p className="text-center text-xs text-muted-foreground">
            {mode === "admin" ? (
              <>
                {t("auth.alreadyAdmin")}{" "}
                <Link href="/login?mode=admin" className="font-medium text-teal hover:underline">
                  {t("auth.adminLogin")}
                </Link>
              </>
            ) : (
              <>
                {t("auth.alreadyRegistered")}{" "}
                <Link href="/login" className="font-medium text-teal hover:underline">
                  {t("auth.signIn")}
                </Link>
              </>
            )}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export function SignupForm() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background">
          <p className="text-sm text-muted-foreground">Loading registration...</p>
        </div>
      }
    >
      <SignupFormContent />
    </Suspense>
  );
}
