"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { History, RotateCcw, Search, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";

import { ApiError, usersApi } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";
import type { AdminUser, AgentWorkload, ComplaintSummary, UserRole } from "@/lib/types";
import { AppShell } from "@/components/layout/AppShell";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { Alert } from "@/components/ui/Alert";
import { Badge, PriorityBadge, RoleBadge, StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default function AdminUsersPage() {
  const { user: currentUser } = useAuth();
  const { t, tRole } = useLanguage();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [workload, setWorkload] = useState<AgentWorkload[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<AdminUser | null>(null);

  const [searchQ, setSearchQ] = useState("");
  const [roleFilter, setRoleFilter] = useState<UserRole | "">("");
  const [activeFilter, setActiveFilter] = useState<"" | "true" | "false">("");

  const [agentName, setAgentName] = useState("");
  const [agentEmail, setAgentEmail] = useState("");
  const [agentPassword, setAgentPassword] = useState("");
  const [creatingAgent, setCreatingAgent] = useState(false);

  const [historyUser, setHistoryUser] = useState<AdminUser | null>(null);
  const [historyItems, setHistoryItems] = useState<ComplaintSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [userRows, workloadRows] = await Promise.all([
        usersApi.list({
          q: searchQ || undefined,
          role: roleFilter || undefined,
          is_active: activeFilter === "" ? "" : activeFilter === "true",
        }),
        usersApi.getAgentsWorkload(),
      ]);
      setUsers(userRows);
      setWorkload(workloadRows);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load user directory.");
    } finally {
      setLoading(false);
    }
  }, [searchQ, roleFilter, activeFilter]);

  useEffect(() => {
    if (!currentUser || currentUser.role !== "admin") return;
    const timer = setTimeout(() => {
      void loadAll();
    }, 150);
    return () => clearTimeout(timer);
  }, [currentUser, loadAll]);

  async function handleRoleChange(targetId: string, role: UserRole) {
    setError(null);
    setSuccess(null);
    setUpdatingId(targetId);
    try {
      const updated = await usersApi.updateRole(targetId, { role });
      setUsers((prev) => prev.map((u) => (u.id === targetId ? updated : u)));
      const msg = `Updated role for ${updated.email} to ${updated.role}.`;
      setSuccess(msg);
      toast.success(msg);
      const wl = await usersApi.getAgentsWorkload();
      setWorkload(wl);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update user role.");
    } finally {
      setUpdatingId(null);
    }
  }

  async function performToggleActive(target: AdminUser) {
    setError(null);
    setSuccess(null);
    setUpdatingId(target.id);
    try {
      const updated = await usersApi.updateRole(target.id, { is_active: !target.is_active });
      setUsers((prev) => prev.map((u) => (u.id === target.id ? updated : u)));
      setConfirmTarget(null);
      const msg = `${updated.email} is now ${updated.is_active ? "active" : "disabled"}.`;
      setSuccess(msg);
      toast.success(msg);
      const wl = await usersApi.getAgentsWorkload();
      setWorkload(wl);
    } catch (err) {
      setConfirmTarget(null);
      setError(err instanceof ApiError ? err.message : "Failed to update account status.");
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleCreateAgent(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setCreatingAgent(true);
    try {
      const created = await usersApi.createAgent({
        name: agentName.trim(),
        email: agentEmail.trim(),
        password: agentPassword,
      });
      setAgentName("");
      setAgentEmail("");
      setAgentPassword("");
      const msg = `Created support agent account for ${created.email}.`;
      setSuccess(msg);
      toast.success(msg);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create support agent.");
    } finally {
      setCreatingAgent(false);
    }
  }

  async function handleInspectHistory(u: AdminUser) {
    setHistoryUser(u);
    setHistoryLoading(true);
    setError(null);
    try {
      const items = await usersApi.getUserComplaints(u.id);
      setHistoryItems(items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load user complaint history.");
      setHistoryItems([]);
    } finally {
      setHistoryLoading(false);
    }
  }

  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <AppShell
        title={t("users.title")}
        breadcrumbs={[{ label: "Admin", href: "/admin" }, { label: t("nav.usersRoles") }]}
      >
        <div className="space-y-6">
          {error && <Alert kind="error">{error}</Alert>}
          {success && <Alert kind="success">{success}</Alert>}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-teal" />
                  {t("users.createAgentTitle")}
                </CardTitle>
                <CardDescription>{t("users.createAgentDesc")}</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateAgent} className="space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="new-agent-name">{t("users.fullName")}</Label>
                    <Input
                      id="new-agent-name"
                      type="text"
                      required
                      minLength={2}
                      value={agentName}
                      onChange={(e) => setAgentName(e.target.value)}
                      placeholder="Jordan Patel"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="new-agent-email">{t("users.workEmail")}</Label>
                    <Input
                      id="new-agent-email"
                      type="email"
                      required
                      value={agentEmail}
                      onChange={(e) => setAgentEmail(e.target.value)}
                      placeholder="jordan.agent@company.com"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="new-agent-password">{t("users.initialPassword")}</Label>
                    <Input
                      id="new-agent-password"
                      type="password"
                      required
                      minLength={8}
                      value={agentPassword}
                      onChange={(e) => setAgentPassword(e.target.value)}
                      placeholder="••••••••"
                    />
                  </div>
                  <Button type="submit" size="sm" loading={creatingAgent} className="w-full">
                    <UserPlus className="h-3.5 w-3.5" />
                    {t("users.createAgentBtn")}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-teal" />
                  {t("users.workloadTitle")}
                </CardTitle>
                <CardDescription>{t("users.workloadDesc")}</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {workload.length === 0 ? (
                  <p className="p-5 text-xs text-muted-foreground">{t("users.noAgents")}</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>{t("list.colAgent")}</TableHead>
                        <TableHead>{t("cust.totalSubmitted")}</TableHead>
                        <TableHead>{t("admin.kpiPending")}</TableHead>
                        <TableHead>{t("admin.kpiInProgress")}</TableHead>
                        <TableHead>{t("admin.kpiOverdueSla")}</TableHead>
                        <TableHead>{t("admin.kpiResolved")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {workload.map((row) => (
                        <TableRow key={row.id}>
                          <TableCell>
                            <p className="font-medium text-foreground">{row.name}</p>
                            <p className="text-[11px] text-muted-foreground">{row.email}</p>
                          </TableCell>
                          <TableCell className="tabular-nums font-medium text-foreground">
                            {row.assigned_count}
                          </TableCell>
                          <TableCell className="tabular-nums text-muted-foreground">
                            {row.pending_count}
                          </TableCell>
                          <TableCell className="tabular-nums font-medium text-teal">
                            {row.in_progress_count}
                          </TableCell>
                          <TableCell className="tabular-nums font-semibold text-destructive">
                            {row.overdue_count}
                          </TableCell>
                          <TableCell className="tabular-nums text-emerald-700 dark:text-emerald-400">
                            {row.resolved_count}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardContent className="p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="user-search-q">Search Users (Name or Email)</Label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="user-search-q"
                      type="text"
                      value={searchQ}
                      onChange={(e) => setSearchQ(e.target.value)}
                      placeholder={t("users.searchPlaceholder")}
                      className="pl-8"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="user-filter-role">{t("users.allRoles")}</Label>
                  <NativeSelect
                    id="user-filter-role"
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value as UserRole | "")}
                  >
                    <option value="">{t("users.allRoles")}</option>
                    <option value="customer">{tRole("customer")}</option>
                    <option value="support_agent">{tRole("support_agent")}</option>
                    <option value="admin">{tRole("admin")}</option>
                  </NativeSelect>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="user-filter-status">{t("list.colStatus")}</Label>
                  <NativeSelect
                    id="user-filter-status"
                    value={activeFilter}
                    onChange={(e) => setActiveFilter(e.target.value as "" | "true" | "false")}
                  >
                    <option value="">{t("users.allStatuses")}</option>
                    <option value="true">{t("users.active")}</option>
                    <option value="false">{t("users.disabled")}</option>
                  </NativeSelect>
                </div>
              </div>
              {(searchQ || roleFilter || activeFilter) && (
                <div className="mt-2.5 flex justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSearchQ("");
                      setRoleFilter("");
                      setActiveFilter("");
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {t("list.clearFilters")}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {loading ? (
            <Card>
              <CardContent className="space-y-3 p-5">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </CardContent>
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Current Role</TableHead>
                    <TableHead>Complaints</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Change Role</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((u) => {
                    const isSelf = currentUser?.id === u.id;
                    return (
                      <TableRow key={u.id}>
                        <TableCell className="font-medium text-foreground">{u.name}</TableCell>
                        <TableCell className="text-muted-foreground">{u.email}</TableCell>
                        <TableCell>
                          <RoleBadge role={u.role} />
                        </TableCell>
                        <TableCell className="tabular-nums text-muted-foreground">
                          {u.complaint_count} submitted
                          {u.assigned_count > 0 ? ` · ${u.assigned_count} assigned` : ""}
                        </TableCell>
                        <TableCell>
                          <Badge variant={u.is_active ? "success" : "destructive"}>
                            {u.is_active ? t("users.active") : t("users.disabled")}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <NativeSelect
                            aria-label={`Role for ${u.email}`}
                            disabled={isSelf || updatingId === u.id}
                            value={u.role}
                            onChange={(e) =>
                              void handleRoleChange(u.id, e.target.value as UserRole)
                            }
                            className="h-8 min-w-[140px] text-xs"
                          >
                            <option value="customer">{tRole("customer")}</option>
                            <option value="support_agent">{tRole("support_agent")}</option>
                            <option value="admin">{tRole("admin")}</option>
                          </NativeSelect>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void handleInspectHistory(u)}
                            >
                              <History className="h-3.5 w-3.5" />
                              {t("users.history")}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={isSelf || updatingId === u.id}
                              onClick={() => {
                                if (u.is_active) {
                                  setConfirmTarget(u);
                                } else {
                                  void performToggleActive(u);
                                }
                              }}
                            >
                              {u.is_active ? t("users.disable") : t("users.enable")}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
          )}
        </div>

        <Sheet open={historyUser !== null} onOpenChange={(open) => !open && setHistoryUser(null)}>
          <SheetContent side="right" className="w-full max-w-lg overflow-y-auto p-0">
            <SheetHeader>
              <SheetTitle>Complaint History for {historyUser?.name}</SheetTitle>
              <SheetDescription>{historyUser?.email}</SheetDescription>
            </SheetHeader>
            <div className="p-4">
              {historyLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : historyItems.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No complaints associated with this user.
                </p>
              ) : (
                <ul className="divide-y divide-border text-xs">
                  {historyItems.map((item) => (
                    <li key={item.id} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/admin/complaints/${item.id}`}
                          onClick={() => setHistoryUser(null)}
                          className="font-mono font-medium text-teal hover:underline"
                        >
                          {item.id.slice(0, 8)}
                        </Link>
                        <span className="text-[11px] text-muted-foreground">
                          {new Date(item.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="font-medium text-foreground">{item.product || "—"}</p>
                      <p className="line-clamp-2 text-muted-foreground">
                        {item.summary || item.original_filename}
                      </p>
                      <div className="flex items-center gap-1.5">
                        <PriorityBadge priority={item.priority} />
                        <StatusBadge status={item.complaint_status} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </SheetContent>
        </Sheet>

        <ConfirmDialog
          open={confirmTarget !== null}
          title={t("users.disableDialogTitle")}
          description={`Disabling ${confirmTarget?.email || "this account"} immediately prevents them from signing in or refreshing tokens.`}
          confirmLabel={t("users.disableDialogConfirm")}
          confirmVariant="danger"
          loading={updatingId !== null}
          onCancel={() => setConfirmTarget(null)}
          onConfirm={() => {
            if (confirmTarget) void performToggleActive(confirmTarget);
          }}
        />
      </AppShell>
    </ProtectedRoute>
  );
}
