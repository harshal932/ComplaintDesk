import type {
  AdminRegisterResponse,
  AdminSettings,
  AdminSettingsUpdatePayload,
  AdminUser,
  AgentWorkload,
  AuditLogItem,
  AuthPortalMode,
  AuthTokenResponse,
  ComplaintDetail,
  ComplaintPriority,
  ComplaintQueryParams,
  ComplaintSentiment,
  ComplaintSummary,
  ComplaintStatus,
  ComplaintTranslationResponse,
  CustomerDashboardStats,
  CustomerReplyDraft,
  DashboardStats,
  EmailDispatchResponse,
  InternalNote,
  NotificationsListResponse,
  NotificationItem,
  PaginatedResponse,
  ProcessingStatusResponse,
  ThemePreference,
  User,
  UserRole,
} from "./types";

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/$/, "");
const API_PREFIX = `${API_BASE}/api/v1`;

function getApiPrefix(): string {
  if (typeof window !== "undefined") {
    return API_PREFIX;
  }
  const vercelUrl = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "";
  const serverOrigin = (
    process.env.BACKEND_URL ||
    process.env.INTERNAL_API_ORIGIN ||
    API_BASE ||
    vercelUrl ||
    "http://localhost:8000"
  ).replace(/\/$/, "");
  return `${serverOrigin}/api/v1`;
}

// Authentication tokens kept strictly in memory (never localStorage)
let inMemoryAccessToken: string | null = null;
let inMemoryCsrfToken: string | null = null;
let refreshPromise: Promise<AuthTokenResponse | null> | null = null;

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function setSessionTokens(accessToken: string | null, csrfToken: string | null): void {
  inMemoryAccessToken = accessToken;
  inMemoryCsrfToken = csrfToken;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function readCsrfCookie(): string | null {
  if (typeof document === "undefined") {
    return null;
  }
  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith("csrf_token="));
  if (!match) {
    return null;
  }
  return decodeURIComponent(match.split("=").slice(1).join("="));
}

function getEffectiveCsrfToken(): string | null {
  return inMemoryCsrfToken || readCsrfCookie();
}

async function parseErrorDetail(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { detail?: unknown };
    if (typeof data.detail === "string") {
      return data.detail;
    }
  } catch {
    // Non-JSON error body
  }
  return `Request failed with status ${res.status}.`;
}

export async function refreshSessionTokens(): Promise<AuthTokenResponse | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    const csrf = getEffectiveCsrfToken();
    if (!csrf) {
      setSessionTokens(null, null);
      return null;
    }

    try {
      const res = await fetch(`${getApiPrefix()}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: {
          "X-CSRF-Token": csrf,
        },
      });
      if (!res.ok) {
        setSessionTokens(null, null);
        return null;
      }
      const data = (await res.json()) as AuthTokenResponse;
      setSessionTokens(data.access_token, data.csrf_token);
      return data;
    } catch {
      setSessionTokens(null, null);
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  retryOnUnauthorized = true,
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (inMemoryAccessToken) {
    headers.set("Authorization", `Bearer ${inMemoryAccessToken}`);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${getApiPrefix()}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });

  if (res.status === 401 && retryOnUnauthorized) {
    const refreshed = await refreshSessionTokens();
    if (refreshed) {
      return apiFetch<T>(path, options, false);
    }
  }

  if (!res.ok) {
    throw new ApiError(await parseErrorDetail(res), res.status);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

function buildComplaintQueryString(params: ComplaintQueryParams): string {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      sp.set(key, String(value));
    }
  });
  return sp.toString();
}

export const authApi = {
  async register(name: string, email: string, password: string): Promise<AuthTokenResponse> {
    const data = await apiFetch<AuthTokenResponse>(
      "/auth/register",
      {
        method: "POST",
        body: JSON.stringify({ name, email, password }),
      },
      false,
    );
    setSessionTokens(data.access_token, data.csrf_token);
    return data;
  },

  async registerAdmin(payload: {
    name: string;
    email: string;
    password: string;
    admin_code: string;
  }): Promise<AdminRegisterResponse> {
    return apiFetch<AdminRegisterResponse>(
      "/auth/register-admin",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      false,
    );
  },

  async login(
    email: string,
    password: string,
    portal?: AuthPortalMode,
  ): Promise<AuthTokenResponse> {
    const body = portal ? { email, password, portal } : { email, password };
    const data = await apiFetch<AuthTokenResponse>(
      "/auth/login",
      {
        method: "POST",
        body: JSON.stringify(body),
      },
      false,
    );
    setSessionTokens(data.access_token, data.csrf_token);
    return data;
  },

  async logout(): Promise<void> {
    const csrf = getEffectiveCsrfToken();
    try {
      await fetch(`${getApiPrefix()}/auth/logout`, {
        method: "POST",
        credentials: "include",
        headers: csrf ? { "X-CSRF-Token": csrf } : {},
      });
    } finally {
      setSessionTokens(null, null);
    }
  },

  async me(): Promise<User> {
    return apiFetch<User>("/auth/me");
  },

  async updateProfile(payload: {
    name?: string;
    theme_preference?: ThemePreference;
  }): Promise<User> {
    return apiFetch<User>("/auth/profile", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  async changePassword(payload: {
    current_password?: string;
    new_password: string;
  }): Promise<AuthTokenResponse> {
    const data = await apiFetch<AuthTokenResponse>("/auth/change-password", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setSessionTokens(data.access_token, data.csrf_token);
    return data;
  },

  async forgotPassword(email: string): Promise<{ detail: string }> {
    return apiFetch<{ detail: string }>(
      "/auth/forgot-password",
      {
        method: "POST",
        body: JSON.stringify({ email }),
      },
      false,
    );
  },

  async resetPassword(token: string, newPassword: string): Promise<{ detail: string }> {
    return apiFetch<{ detail: string }>(
      "/auth/reset-password",
      {
        method: "POST",
        body: JSON.stringify({ token, new_password: newPassword }),
      },
      false,
    );
  },

  async getGoogleOAuthStatus(): Promise<{ configured: boolean }> {
    return apiFetch<{ configured: boolean }>("/auth/oauth/google/status", {}, false);
  },

  getGoogleOAuthStartUrl(): string {
    return `${API_PREFIX}/auth/oauth/google/login`;
  },
};

export const complaintsApi = {
  uploadWithProgress(
    file: File,
    onProgress: (percent: number) => void,
    customerNote?: string,
  ): Promise<ComplaintDetail> {
    const sendRequest = (retried: boolean): Promise<ComplaintDetail> =>
      new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", `${API_PREFIX}/complaints`);
        xhr.withCredentials = true;
        if (inMemoryAccessToken) {
          xhr.setRequestHeader("Authorization", `Bearer ${inMemoryAccessToken}`);
        }

        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable && event.total > 0) {
            onProgress(Math.round((event.loaded / event.total) * 100));
          }
        };

        xhr.onload = async () => {
          if (xhr.status === 401 && !retried) {
            const refreshed = await refreshSessionTokens();
            if (refreshed) {
              sendRequest(true).then(resolve).catch(reject);
              return;
            }
          }

          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              resolve(JSON.parse(xhr.responseText) as ComplaintDetail);
            } catch {
              reject(new ApiError("Invalid server response after upload.", xhr.status));
            }
            return;
          }

          let detail = `Upload failed with status ${xhr.status}.`;
          try {
            const parsed = JSON.parse(xhr.responseText) as { detail?: unknown };
            if (typeof parsed.detail === "string") {
              detail = parsed.detail;
            }
          } catch {
            // ignore
          }
          reject(new ApiError(detail, xhr.status));
        };

        xhr.onerror = () => {
          reject(new ApiError("Network error while uploading audio file.", 0));
        };

        const formData = new FormData();
        formData.append("file", file);
        if (customerNote && customerNote.trim()) {
          formData.append("customer_note", customerNote.trim());
        }
        xhr.send(formData);
      });

    return sendRequest(false);
  },

  async list(params: ComplaintQueryParams): Promise<PaginatedResponse<ComplaintSummary>> {
    const qs = buildComplaintQueryString(params);
    return apiFetch<PaginatedResponse<ComplaintSummary>>(`/complaints${qs ? `?${qs}` : ""}`);
  },

  async exportCsv(params: ComplaintQueryParams): Promise<Blob> {
    const qs = buildComplaintQueryString(params);
    const attempt = async (retry: boolean): Promise<Response> => {
      const headers = new Headers();
      if (inMemoryAccessToken) {
        headers.set("Authorization", `Bearer ${inMemoryAccessToken}`);
      }
      const res = await fetch(`${getApiPrefix()}/complaints/export${qs ? `?${qs}` : ""}`, {
        method: "GET",
        headers,
        credentials: "include",
      });
      if (res.status === 401 && retry) {
        const refreshed = await refreshSessionTokens();
        if (refreshed) return attempt(false);
      }
      return res;
    };
    const res = await attempt(true);
    if (!res.ok) {
      throw new ApiError(await parseErrorDetail(res), res.status);
    }
    return res.blob();
  },

  async getDetail(id: string): Promise<ComplaintDetail> {
    return apiFetch<ComplaintDetail>(`/complaints/${encodeURIComponent(id)}`);
  },

  async updateCustomerNote(id: string, customerNote: string | null): Promise<ComplaintDetail> {
    return apiFetch<ComplaintDetail>(`/complaints/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ customer_note: customerNote }),
    });
  },

  async cancelComplaint(id: string): Promise<{ detail: string }> {
    return apiFetch<{ detail: string }>(`/complaints/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },

  async getProcessingStatus(id: string): Promise<ProcessingStatusResponse> {
    return apiFetch<ProcessingStatusResponse>(
      `/complaints/${encodeURIComponent(id)}/processing-status`,
    );
  },

  async fetchAuthorizedAudioUrl(id: string): Promise<{ url: string; mimeType: string }> {
    const attempt = async (retry: boolean): Promise<Response> => {
      const headers = new Headers();
      if (inMemoryAccessToken) {
        headers.set("Authorization", `Bearer ${inMemoryAccessToken}`);
      }
      const res = await fetch(`${getApiPrefix()}/complaints/${encodeURIComponent(id)}/audio`, {
        method: "GET",
        headers,
        credentials: "include",
      });
      if (res.status === 401 && retry) {
        const refreshed = await refreshSessionTokens();
        if (refreshed) {
          return attempt(false);
        }
      }
      return res;
    };

    const res = await attempt(true);
    if (!res.ok) {
      throw new ApiError(await parseErrorDetail(res), res.status);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    return { url, mimeType: blob.type || "audio/wav" };
  },

  async reviewAnalysis(
    id: string,
    payload: {
      product: string;
      category: string;
      summary: string;
      priority: ComplaintPriority;
      sentiment?: ComplaintSentiment;
      language?: string;
      needs_human_review: boolean;
      note?: string;
      correction_reason?: string;
      resolution_notes?: string;
      resolution_outcome?: string;
    },
  ): Promise<ComplaintDetail> {
    return apiFetch<ComplaintDetail>(`/complaints/${encodeURIComponent(id)}/review`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  async updateStatus(
    id: string,
    status: ComplaintStatus,
    note?: string,
    resolutionNotes?: string,
    resolutionOutcome?: string,
  ): Promise<ComplaintDetail> {
    return apiFetch<ComplaintDetail>(`/complaints/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      body: JSON.stringify({
        status,
        note: note || null,
        resolution_notes: resolutionNotes ?? null,
        resolution_outcome: resolutionOutcome ?? null,
      }),
    });
  },

  async assign(
    id: string,
    assignedAgentId: string | null,
    note?: string,
  ): Promise<ComplaintDetail> {
    return apiFetch<ComplaintDetail>(`/complaints/${encodeURIComponent(id)}/assign`, {
      method: "PATCH",
      body: JSON.stringify({ assigned_agent_id: assignedAgentId, note: note || null }),
    });
  },

  async addNote(id: string, content: string): Promise<InternalNote> {
    return apiFetch<InternalNote>(`/complaints/${encodeURIComponent(id)}/notes`, {
      method: "POST",
      body: JSON.stringify({ content }),
    });
  },

  async retryProcessing(id: string): Promise<ComplaintDetail> {
    return apiFetch<ComplaintDetail>(`/complaints/${encodeURIComponent(id)}/retry`, {
      method: "POST",
    });
  },

  async translate(id: string, targetLanguage: string): Promise<ComplaintTranslationResponse> {
    return apiFetch<ComplaintTranslationResponse>(
      `/complaints/${encodeURIComponent(id)}/translate`,
      {
        method: "POST",
        body: JSON.stringify({ target_language: targetLanguage }),
      },
    );
  },

  async editTranscript(
    id: string,
    transcript: string,
    editReason?: string,
  ): Promise<ComplaintDetail> {
    return apiFetch<ComplaintDetail>(`/complaints/${encodeURIComponent(id)}/transcript`, {
      method: "PATCH",
      body: JSON.stringify({ transcript, edit_reason: editReason || null }),
    });
  },

  async reanalyze(id: string): Promise<ComplaintDetail> {
    return apiFetch<ComplaintDetail>(`/complaints/${encodeURIComponent(id)}/reanalyze`, {
      method: "POST",
    });
  },

  async draftReply(id: string): Promise<CustomerReplyDraft> {
    return apiFetch<CustomerReplyDraft>(`/complaints/${encodeURIComponent(id)}/draft-reply`, {
      method: "POST",
    });
  },

  async sendReply(
    id: string,
    payload: {
      recipient_email: string;
      subject: string;
      body: string;
      confirm_send: boolean;
    },
  ): Promise<EmailDispatchResponse> {
    return apiFetch<EmailDispatchResponse>(`/complaints/${encodeURIComponent(id)}/send-reply`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async shareTranscript(
    id: string,
    payload: {
      recipient_email: string;
      content_mode: "original" | "english" | "both";
      include_summary: boolean;
      include_analysis: boolean;
      subject: string;
      body: string;
      confirm_sensitive_disclosure: boolean;
    },
  ): Promise<EmailDispatchResponse> {
    return apiFetch<EmailDispatchResponse>(
      `/complaints/${encodeURIComponent(id)}/share-transcript`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    );
  },

  async exportTranscriptFile(
    id: string,
    options: {
      format: "txt" | "pdf";
      version: "original" | "english" | "both";
      include_summary: boolean;
      include_analysis: boolean;
    },
  ): Promise<Blob> {
    const sp = new URLSearchParams({
      format: options.format,
      version: options.version,
      include_summary: String(options.include_summary),
      include_analysis: String(options.include_analysis),
    });
    const attempt = async (retry: boolean): Promise<Response> => {
      const headers = new Headers();
      if (inMemoryAccessToken) {
        headers.set("Authorization", `Bearer ${inMemoryAccessToken}`);
      }
      const res = await fetch(
        `${getApiPrefix()}/complaints/${encodeURIComponent(id)}/export-transcript?${sp.toString()}`,
        {
          method: "GET",
          headers,
          credentials: "include",
        },
      );
      if (res.status === 401 && retry) {
        const refreshed = await refreshSessionTokens();
        if (refreshed) return attempt(false);
      }
      return res;
    };
    const res = await attempt(true);
    if (!res.ok) {
      throw new ApiError(await parseErrorDetail(res), res.status);
    }
    return res.blob();
  },
};

export const dashboardApi = {
  async getCustomerStats(q?: string): Promise<CustomerDashboardStats> {
    const qs = q && q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
    return apiFetch<CustomerDashboardStats>(`/dashboard/customer${qs}`);
  },

  async getStats(
    paramsOrDays:
      | number
      | {
          days?: number;
          date_from?: string;
          date_to?: string;
          granularity?: "daily" | "weekly" | "monthly";
          product?: string;
          category?: string;
          priority?: string;
          sentiment?: string;
          status?: string;
          language?: string;
        } = 14,
  ): Promise<DashboardStats> {
    const sp = new URLSearchParams();
    if (typeof paramsOrDays === "number") {
      sp.set("days", String(paramsOrDays));
    } else {
      Object.entries(paramsOrDays).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== "") {
          sp.set(key, String(value));
        }
      });
    }
    const qs = sp.toString();
    return apiFetch<DashboardStats>(`/dashboard/stats${qs ? `?${qs}` : ""}`);
  },

  async getAuditLogs(
    paramsOrLimit: number | { limit?: number; action?: string } = 50,
  ): Promise<AuditLogItem[]> {
    const sp = new URLSearchParams();
    if (typeof paramsOrLimit === "number") {
      sp.set("limit", String(paramsOrLimit));
    } else {
      sp.set("limit", String(paramsOrLimit.limit ?? 50));
      if (paramsOrLimit.action && paramsOrLimit.action.trim()) {
        sp.set("action", paramsOrLimit.action.trim());
      }
    }
    return apiFetch<AuditLogItem[]>(`/dashboard/audit-logs?${sp.toString()}`);
  },

  async getAdminSettings(): Promise<AdminSettings> {
    return apiFetch<AdminSettings>("/dashboard/settings");
  },

  async updateAdminSettings(payload: AdminSettingsUpdatePayload): Promise<AdminSettings> {
    return apiFetch<AdminSettings>("/dashboard/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },
};

export const notificationsApi = {
  async list(): Promise<NotificationsListResponse> {
    return apiFetch<NotificationsListResponse>("/notifications");
  },

  async markRead(id: string): Promise<NotificationItem> {
    return apiFetch<NotificationItem>(`/notifications/${encodeURIComponent(id)}/read`, {
      method: "PATCH",
    });
  },

  async markAllRead(): Promise<{ detail: string }> {
    return apiFetch<{ detail: string }>("/notifications/read-all", {
      method: "POST",
    });
  },
};

export const usersApi = {
  async list(
    roleOrParams?: UserRole | { q?: string; role?: UserRole | ""; is_active?: boolean | "" },
  ): Promise<AdminUser[]> {
    const sp = new URLSearchParams();
    if (typeof roleOrParams === "string") {
      sp.set("role", roleOrParams);
    } else if (roleOrParams) {
      if (roleOrParams.q && roleOrParams.q.trim()) {
        sp.set("q", roleOrParams.q.trim());
      }
      if (roleOrParams.role) {
        sp.set("role", roleOrParams.role);
      }
      if (roleOrParams.is_active !== undefined && roleOrParams.is_active !== "") {
        sp.set("is_active", String(roleOrParams.is_active));
      }
    }
    const qs = sp.toString();
    return apiFetch<AdminUser[]>(`/users${qs ? `?${qs}` : ""}`);
  },

  async listAgents(): Promise<User[]> {
    return apiFetch<User[]>("/users/agents");
  },

  async getAgentsWorkload(): Promise<AgentWorkload[]> {
    return apiFetch<AgentWorkload[]>("/users/agents/workload");
  },

  async createAgent(payload: {
    name: string;
    email: string;
    password: string;
  }): Promise<AdminUser> {
    return apiFetch<AdminUser>("/users/agents", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async getUserComplaints(userId: string): Promise<ComplaintSummary[]> {
    return apiFetch<ComplaintSummary[]>(`/users/${encodeURIComponent(userId)}/complaints`);
  },

  async updateRole(
    userId: string,
    payload: { role?: UserRole; is_active?: boolean },
  ): Promise<AdminUser> {
    return apiFetch<AdminUser>(`/users/${encodeURIComponent(userId)}/role`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
};
