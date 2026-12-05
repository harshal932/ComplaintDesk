import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import AdminAnalyticsPage from "@/app/admin/analytics/page";
import AdminComplaintsPage from "@/app/admin/complaints/page";
import AdminComplaintDetailPage from "@/app/admin/complaints/[id]/page";
import AdminDashboardPage from "@/app/admin/page";
import AdminSettingsPage from "@/app/admin/settings/page";
import AdminUsersPage from "@/app/admin/users/page";
import ComplaintDetailPage from "@/app/complaints/[id]/page";
import ComplaintsListPage from "@/app/complaints/page";
import CustomerDashboardPage from "@/app/dashboard/page";
import ForgotPasswordPage from "@/app/forgot-password/page";
import LoginPage from "@/app/login/page";
import HomePage from "@/app/page";
import AccountSettingsPage from "@/app/settings/page";
import SignupPage from "@/app/signup/page";
import { AppShell } from "@/components/layout/AppShell";
import { LanguageProvider } from "@/lib/i18n-context";
import { ThemeProvider } from "@/lib/theme-context";
import type {
  AdminSettings,
  AdminUser,
  AgentWorkload,
  ComplaintDetail,
  ComplaintSummary,
  CustomerDashboardStats,
  DashboardStats,
  User,
} from "@/lib/types";

const mockReplace = vi.fn();
const mockPush = vi.fn();
let mockParams: { id: string } = { id: "c1111111-1111-1111-1111-111111111111" };

const ADMIN_USER: User = {
  id: "u-admin",
  name: "Maya Patel",
  email: "admin@portal.local",
  role: "admin",
  is_active: true,
  email_verified: true,
  theme_preference: "system",
  has_password: true,
  oauth_providers: [],
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
};

const CUSTOMER_USER: User = {
  id: "u-cust",
  name: "Aria Chen",
  email: "customer@portal.local",
  role: "customer",
  is_active: true,
  email_verified: true,
  theme_preference: "system",
  has_password: true,
  oauth_providers: [],
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
};

const AGENT_USER: User = {
  id: "u-agent",
  name: "Liam Carter",
  email: "agent@portal.local",
  role: "support_agent",
  is_active: true,
  email_verified: true,
  theme_preference: "system",
  has_password: true,
  oauth_providers: [],
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
};

const mockAuthState: {
  user: User | null;
  isLoading: boolean;
  login: ReturnType<typeof vi.fn>;
  register: ReturnType<typeof vi.fn>;
  logout: ReturnType<typeof vi.fn>;
  refreshUser: ReturnType<typeof vi.fn>;
  completeOAuthRefresh: ReturnType<typeof vi.fn>;
  updateUserProfile: ReturnType<typeof vi.fn>;
} = {
  user: null,
  isLoading: false,
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  refreshUser: vi.fn(),
  completeOAuthRefresh: vi.fn(),
  updateUserProfile: vi.fn(),
};

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  usePathname: () => "/complaints",
  useParams: () => mockParams,
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => mockAuthState,
}));

const mockComplaintsApi = {
  list: vi.fn(),
  exportCsv: vi.fn(),
  getDetail: vi.fn(),
  updateCustomerNote: vi.fn(),
  cancelComplaint: vi.fn(),
  getProcessingStatus: vi.fn(),
  fetchAuthorizedAudioUrl: vi.fn(),
  reviewAnalysis: vi.fn(),
  updateStatus: vi.fn(),
  assign: vi.fn(),
  addNote: vi.fn(),
  retryProcessing: vi.fn(),
  translate: vi.fn(),
  editTranscript: vi.fn(),
  reanalyze: vi.fn(),
  draftReply: vi.fn(),
  sendReply: vi.fn(),
  shareTranscript: vi.fn(),
  exportTranscriptFile: vi.fn(),
  uploadWithProgress: vi.fn(),
};

const mockDashboardApi = {
  getCustomerStats: vi.fn(),
  getStats: vi.fn(),
  getAuditLogs: vi.fn(),
  getAdminSettings: vi.fn(),
  updateAdminSettings: vi.fn(),
};

const mockUsersApi = {
  list: vi.fn(),
  listAgents: vi.fn(),
  getAgentsWorkload: vi.fn(),
  createAgent: vi.fn(),
  getUserComplaints: vi.fn(),
  updateRole: vi.fn(),
};

const mockAuthApi = {
  registerAdmin: vi.fn(),
  forgotPassword: vi.fn(),
  resetPassword: vi.fn(),
  changePassword: vi.fn(),
  getGoogleOAuthStatus: vi.fn(),
  getGoogleOAuthStartUrl: () => "/api/v1/auth/oauth/google/login",
};

const mockNotificationsApi = {
  list: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
};

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client");
  return {
    ...actual,
    authApi: {
      ...actual.authApi,
      registerAdmin: (...args: unknown[]) => mockAuthApi.registerAdmin(...args),
      forgotPassword: (...args: unknown[]) => mockAuthApi.forgotPassword(...args),
      resetPassword: (...args: unknown[]) => mockAuthApi.resetPassword(...args),
      changePassword: (...args: unknown[]) => mockAuthApi.changePassword(...args),
      getGoogleOAuthStatus: (...args: unknown[]) => mockAuthApi.getGoogleOAuthStatus(...args),
      getGoogleOAuthStartUrl: () => mockAuthApi.getGoogleOAuthStartUrl(),
    },
    complaintsApi: {
      list: (...args: unknown[]) => mockComplaintsApi.list(...args),
      exportCsv: (...args: unknown[]) => mockComplaintsApi.exportCsv(...args),
      getDetail: (...args: unknown[]) => mockComplaintsApi.getDetail(...args),
      updateCustomerNote: (...args: unknown[]) => mockComplaintsApi.updateCustomerNote(...args),
      cancelComplaint: (...args: unknown[]) => mockComplaintsApi.cancelComplaint(...args),
      getProcessingStatus: (...args: unknown[]) => mockComplaintsApi.getProcessingStatus(...args),
      fetchAuthorizedAudioUrl: (...args: unknown[]) =>
        mockComplaintsApi.fetchAuthorizedAudioUrl(...args),
      reviewAnalysis: (...args: unknown[]) => mockComplaintsApi.reviewAnalysis(...args),
      updateStatus: (...args: unknown[]) => mockComplaintsApi.updateStatus(...args),
      assign: (...args: unknown[]) => mockComplaintsApi.assign(...args),
      addNote: (...args: unknown[]) => mockComplaintsApi.addNote(...args),
      retryProcessing: (...args: unknown[]) => mockComplaintsApi.retryProcessing(...args),
      translate: (...args: unknown[]) => mockComplaintsApi.translate(...args),
      editTranscript: (...args: unknown[]) => mockComplaintsApi.editTranscript(...args),
      reanalyze: (...args: unknown[]) => mockComplaintsApi.reanalyze(...args),
      draftReply: (...args: unknown[]) => mockComplaintsApi.draftReply(...args),
      sendReply: (...args: unknown[]) => mockComplaintsApi.sendReply(...args),
      shareTranscript: (...args: unknown[]) => mockComplaintsApi.shareTranscript(...args),
      exportTranscriptFile: (...args: unknown[]) => mockComplaintsApi.exportTranscriptFile(...args),
      uploadWithProgress: (...args: unknown[]) => mockComplaintsApi.uploadWithProgress(...args),
    },
    dashboardApi: {
      getCustomerStats: (...args: unknown[]) => mockDashboardApi.getCustomerStats(...args),
      getStats: (...args: unknown[]) => mockDashboardApi.getStats(...args),
      getAuditLogs: (...args: unknown[]) => mockDashboardApi.getAuditLogs(...args),
      getAdminSettings: (...args: unknown[]) => mockDashboardApi.getAdminSettings(...args),
      updateAdminSettings: (...args: unknown[]) => mockDashboardApi.updateAdminSettings(...args),
    },
    notificationsApi: {
      list: (...args: unknown[]) => mockNotificationsApi.list(...args),
      markRead: (...args: unknown[]) => mockNotificationsApi.markRead(...args),
      markAllRead: (...args: unknown[]) => mockNotificationsApi.markAllRead(...args),
    },
    usersApi: {
      list: (...args: unknown[]) => mockUsersApi.list(...args),
      listAgents: (...args: unknown[]) => mockUsersApi.listAgents(...args),
      getAgentsWorkload: (...args: unknown[]) => mockUsersApi.getAgentsWorkload(...args),
      createAgent: (...args: unknown[]) => mockUsersApi.createAgent(...args),
      getUserComplaints: (...args: unknown[]) => mockUsersApi.getUserComplaints(...args),
      updateRole: (...args: unknown[]) => mockUsersApi.updateRole(...args),
    },
  };
});

function renderWithTheme(ui: React.ReactElement) {
  return render(
    <ThemeProvider>
      <LanguageProvider>{ui}</LanguageProvider>
    </ThemeProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.removeItem("complaintdesk_lang");
  window.localStorage.removeItem("complaintdesk_sidebar_collapsed");
  mockAuthState.user = null;
  mockAuthState.isLoading = false;
  mockParams = { id: "c1111111-1111-1111-1111-111111111111" };
  mockAuthApi.getGoogleOAuthStatus.mockResolvedValue({ configured: false });
  mockNotificationsApi.list.mockResolvedValue({ unread_count: 0, items: [] });
  global.URL.createObjectURL = vi.fn(() => "blob:http://localhost/test-audio");
  global.URL.revokeObjectURL = vi.fn();
});

describe("End-to-end frontend page workflows", () => {
  it("LoginPage redirects admin to /admin, renders theme toggle switch, and shows OAuth status", async () => {
    mockAuthState.login.mockResolvedValueOnce(ADMIN_USER);
    renderWithTheme(<LoginPage />);

    expect(screen.getByRole("switch", { name: /Switch to dark theme/i })).toBeInTheDocument();
    expect(await screen.findByText(/Google OAuth is disabled/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: "admin@portal.local" },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: "AdminPass123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Sign in/i }));

    await waitFor(() => {
      expect(mockAuthState.login).toHaveBeenCalledWith("admin@portal.local", "AdminPass123!");
      expect(mockReplace).toHaveBeenCalledWith("/admin");
    });
  });

  it("SignupPage renders theme toggle switch and rejects passwords shorter than 8 characters", async () => {
    renderWithTheme(<SignupPage />);

    expect(screen.getByRole("switch", { name: /Switch to dark theme/i })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Full name/i), { target: { value: "Aria" } });
    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: "aria@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/^Password/i), { target: { value: "short" } });
    fireEvent.submit(screen.getByRole("button", { name: /Create Account/i }).closest("form")!);

    expect(await screen.findByRole("alert")).toHaveTextContent(/at least 8 characters/i);
    expect(mockAuthState.register).not.toHaveBeenCalled();
  });

  it("ForgotPasswordPage submits reset request cleanly", async () => {
    mockAuthApi.forgotPassword.mockResolvedValueOnce({
      detail: "If an account exists for that email, password reset instructions have been sent.",
    });
    renderWithTheme(<ForgotPasswordPage />);

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: "aria@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Send Reset Link/i }));

    expect(await screen.findByText(/password reset instructions have been sent/i)).toBeInTheDocument();
  });

  it("CustomerDashboardPage renders customer complaint counts, search bar, and omits add-complaint CTA and admin nav", async () => {
    mockAuthState.user = CUSTOMER_USER;
    const customerStats: CustomerDashboardStats = {
      total_complaints: 2,
      pending_complaints: 1,
      in_progress_complaints: 1,
      resolved_complaints: 0,
      processing_in_flight: 1,
      processing_failed: 0,
      recent_complaints: [
        {
          id: "c1111111-1111-1111-1111-111111111111",
          customer_id: CUSTOMER_USER.id,
          customer_name: CUSTOMER_USER.name,
          customer_email: CUSTOMER_USER.email,
          assigned_agent_id: null,
          assigned_agent_name: null,
          original_filename: "order.wav",
          customer_note: null,
          product: "AeroCharge Pro 65W",
          category: "Product Quality",
          summary: "Overheated during charging.",
          priority: "Urgent",
          sentiment: "Negative",
          confidence: 0.92,
          needs_human_review: true,
          reviewed_by_user_id: null,
          reviewed_by_name: null,
          reviewed_at: null,
          processing_state: "Transcribing",
          processing_error: null,
          complaint_status: "Pending",
          age_hours: 1.2,
          time_remaining_hours: 2.8,
          sla_due_at: "2026-12-04T14:00:00Z",
          is_overdue: false,
          created_at: "2026-12-04T10:00:00Z",
          updated_at: "2026-12-04T10:00:00Z",
        },
      ],
    };
    mockDashboardApi.getCustomerStats.mockResolvedValueOnce(customerStats);
    mockDashboardApi.getCustomerStats.mockResolvedValueOnce({
      ...customerStats,
      recent_complaints: [],
    });

    renderWithTheme(<CustomerDashboardPage />);

    expect(await screen.findByText("AeroCharge Pro 65W")).toBeInTheDocument();
    expect(screen.getByText("Transcribing")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Submit Audio Complaint/i })).not.toBeInTheDocument();
    const dashboardBanner = screen.getByRole("banner");
    const dashboardMain = screen.getByRole("main");
    expect(within(dashboardBanner).queryByRole("link", { name: /Record Audio/i })).not.toBeInTheDocument();
    expect(within(dashboardBanner).queryByRole("link", { name: /Submit Complaint/i })).not.toBeInTheDocument();
    expect(within(dashboardMain).getByRole("link", { name: /Record Audio/i })).toHaveAttribute(
      "href",
      "/submit",
    );
    expect(within(dashboardMain).getByRole("link", { name: /Submit Complaint/i })).toHaveAttribute(
      "href",
      "/submit",
    );
    expect(screen.queryByText(/Users & Roles/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Staff Dashboard/i)).not.toBeInTheDocument();

    const searchInput = screen.getByLabelText(/Search complaints/i);
    fireEvent.change(searchInput, { target: { value: "battery" } });
    fireEvent.submit(searchInput.closest("form")!);

    await waitFor(() => {
      expect(mockDashboardApi.getCustomerStats).toHaveBeenLastCalledWith("battery");
    });
  });

  it("ComplaintsListPage loads complaints, applies search filters, and clears filters", async () => {
    mockAuthState.user = CUSTOMER_USER;
    const rows: ComplaintSummary[] = [
      {
        id: "c1111111-1111-1111-1111-111111111111",
        customer_id: CUSTOMER_USER.id,
        customer_name: CUSTOMER_USER.name,
        customer_email: CUSTOMER_USER.email,
        assigned_agent_id: AGENT_USER.id,
        assigned_agent_name: AGENT_USER.name,
        original_filename: "charger.wav",
        customer_note: null,
        product: "AeroCharge Pro 65W",
        category: "Product Quality",
        summary: "Overheated during charging.",
        priority: "Urgent",
        sentiment: "Negative",
        confidence: 0.94,
        needs_human_review: true,
        reviewed_by_user_id: null,
        reviewed_by_name: null,
        reviewed_at: null,
        processing_state: "Completed",
        processing_error: null,
        complaint_status: "In Progress",
        age_hours: 6.0,
        time_remaining_hours: 0,
        sla_due_at: "2026-12-02T14:00:00Z",
        is_overdue: true,
        created_at: "2026-12-02T10:00:00Z",
        updated_at: "2026-12-02T11:00:00Z",
      },
    ];
    mockComplaintsApi.list.mockResolvedValue({
      items: rows,
      total: 1,
      page: 1,
      page_size: 10,
      total_pages: 1,
    });

    renderWithTheme(<ComplaintsListPage />);

    expect(await screen.findByText("AeroCharge Pro 65W")).toBeInTheDocument();
    expect(screen.getByText(/Overdue \(6h\)/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Search \(ID, product, summary\)/i), {
      target: { value: "AeroCharge" },
    });

    await waitFor(() => {
      expect(mockComplaintsApi.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: "AeroCharge", page: 1 }),
      );
    });

    fireEvent.click(screen.getByRole("button", { name: /Clear filters/i }));
    await waitFor(() => {
      expect(mockComplaintsApi.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: "", page: 1 }),
      );
    });
  });

  it("AdminComplaintsPage supports inline agent assignment and CSV export button", async () => {
    mockAuthState.user = ADMIN_USER;
    const row: ComplaintSummary = {
      id: "c1111111-1111-1111-1111-111111111111",
      customer_id: CUSTOMER_USER.id,
      customer_name: CUSTOMER_USER.name,
      customer_email: CUSTOMER_USER.email,
      assigned_agent_id: null,
      assigned_agent_name: null,
      original_filename: "charger.wav",
      customer_note: null,
      product: "AeroCharge Pro 65W",
      category: "Product Quality",
      summary: "Overheated during charging.",
      priority: "Urgent",
      sentiment: "Negative",
      confidence: 0.94,
      needs_human_review: true,
      reviewed_by_user_id: null,
      reviewed_by_name: null,
      reviewed_at: null,
      processing_state: "Completed",
      processing_error: null,
      complaint_status: "Pending",
      age_hours: 1.5,
      time_remaining_hours: 2.5,
      sla_due_at: "2026-12-02T14:00:00Z",
      is_overdue: false,
      created_at: "2026-12-02T10:00:00Z",
      updated_at: "2026-12-02T11:00:00Z",
    };
    mockComplaintsApi.list.mockResolvedValueOnce({
      items: [row],
      total: 1,
      page: 1,
      page_size: 10,
      total_pages: 1,
    });
    mockUsersApi.listAgents.mockResolvedValueOnce([AGENT_USER]);
    mockComplaintsApi.assign.mockResolvedValueOnce({
      ...row,
      assigned_agent_id: AGENT_USER.id,
      assigned_agent_name: AGENT_USER.name,
    });

    renderWithTheme(<AdminComplaintsPage />);

    expect(await screen.findByRole("button", { name: /Export Filtered CSV/i })).toBeInTheDocument();
    const select = await screen.findByLabelText(/Assign agent for c1111111/i);
    fireEvent.change(select, { target: { value: AGENT_USER.id } });

    await waitFor(() => {
      expect(mockComplaintsApi.assign).toHaveBeenCalledWith(row.id, AGENT_USER.id);
    });
  });

  it("AdminComplaintDetailPage allows staff to review AI fields, update status, and add notes", async () => {
    mockAuthState.user = ADMIN_USER;
    const baseDetail: ComplaintDetail = {
      id: "c1111111-1111-1111-1111-111111111111",
      customer_id: CUSTOMER_USER.id,
      customer_name: CUSTOMER_USER.name,
      customer_email: CUSTOMER_USER.email,
      assigned_agent_id: AGENT_USER.id,
      assigned_agent_name: AGENT_USER.name,
      original_filename: "crash.wav",
      customer_note: null,
      audio_mime_type: "audio/wav",
      audio_size_bytes: 4096,
      product: "CloudSync Desktop",
      category: "Technical Issue",
      summary: "Client crashes on Windows 11 sign-in.",
      priority: "High",
      sentiment: "Negative",
      language: "English",
      confidence: 0.89,
      needs_human_review: true,
      reviewed_by_user_id: null,
      reviewed_by_name: null,
      reviewed_at: null,
      processing_state: "Completed",
      processing_error: null,
      complaint_status: "Pending",
      age_hours: 2.0,
      time_remaining_hours: 22.0,
      sla_due_at: "2026-12-03T22:00:00Z",
      is_overdue: false,
      transcript: "CloudSync Desktop crashes after login.",
      ai_analyzed_at: "2026-12-03T10:00:00Z",
      status_history: [
        {
          id: "h-1",
          complaint_id: "c1111111-1111-1111-1111-111111111111",
          changed_by_user_id: CUSTOMER_USER.id,
          changed_by_name: CUSTOMER_USER.name,
          previous_status: null,
          new_status: "Pending",
          note: "Complaint audio submitted.",
          created_at: "2026-12-03T09:59:00Z",
        },
      ],
      internal_notes: [],
      audit_logs: [],
      created_at: "2026-12-03T09:59:00Z",
      updated_at: "2026-12-03T10:00:00Z",
    };

    mockComplaintsApi.getDetail.mockResolvedValueOnce(baseDetail);
    mockComplaintsApi.fetchAuthorizedAudioUrl.mockResolvedValueOnce({
      url: "blob:http://localhost/audio-1",
      mimeType: "audio/wav",
    });
    mockUsersApi.listAgents.mockResolvedValueOnce([AGENT_USER]);

    const updatedDetail: ComplaintDetail = {
      ...baseDetail,
      complaint_status: "In Progress",
      status_history: [
        ...baseDetail.status_history,
        {
          id: "h-2",
          complaint_id: baseDetail.id,
          changed_by_user_id: ADMIN_USER.id,
          changed_by_name: ADMIN_USER.name,
          previous_status: "Pending",
          new_status: "In Progress",
          note: "Investigating crash dump",
          created_at: "2026-12-03T12:00:00Z",
        },
      ],
    };
    mockComplaintsApi.updateStatus.mockResolvedValueOnce(updatedDetail);
    mockComplaintsApi.reviewAnalysis.mockResolvedValueOnce({
      ...updatedDetail,
      reviewed_by_user_id: ADMIN_USER.id,
      reviewed_by_name: ADMIN_USER.name,
      reviewed_at: "2026-12-03T12:02:00Z",
      needs_human_review: false,
    });
    mockComplaintsApi.addNote.mockResolvedValueOnce({
      id: "n-1",
      complaint_id: baseDetail.id,
      author_id: ADMIN_USER.id,
      author_name: ADMIN_USER.name,
      content: "Reproduced crash on Win11",
      created_at: "2026-12-03T12:05:00Z",
    });

    renderWithTheme(<AdminComplaintDetailPage />);

    expect(await screen.findByText("CloudSync Desktop")).toBeInTheDocument();
    expect(await screen.findByLabelText(/Audio playback for crash.wav/i)).toHaveAttribute(
      "src",
      "blob:http://localhost/audio-1",
    );

    fireEvent.change(screen.getByLabelText(/Update Complaint Status/i), {
      target: { value: "In Progress" },
    });
    fireEvent.change(screen.getByLabelText(/Status Change Note/i), {
      target: { value: "Investigating crash dump" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Update Status/i }));

    expect(await screen.findByText("Pending → In Progress")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Save Verified Review/i }));
    expect(await screen.findByText(/Staff-Reviewed by Maya Patel/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Add internal staff note/i), {
      target: { value: "Reproduced crash on Win11" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Add Internal Note/i }));

    expect(await screen.findByText("Reproduced crash on Win11")).toBeInTheDocument();
  });

  it("ComplaintDetailPage opens confirmation dialog before cancelling a Pending complaint", async () => {
    mockAuthState.user = CUSTOMER_USER;
    mockComplaintsApi.getDetail.mockResolvedValueOnce({
      id: "c1111111-1111-1111-1111-111111111111",
      customer_id: CUSTOMER_USER.id,
      customer_name: CUSTOMER_USER.name,
      customer_email: CUSTOMER_USER.email,
      assigned_agent_id: null,
      assigned_agent_name: null,
      original_filename: "crash.wav",
      customer_note: null,
      audio_mime_type: "audio/wav",
      audio_size_bytes: 4096,
      product: "CloudSync Desktop",
      category: "Technical Issue",
      summary: "Client crashes on Windows 11 sign-in.",
      priority: "High",
      sentiment: "Negative",
      language: "English",
      confidence: 0.89,
      needs_human_review: false,
      reviewed_by_user_id: null,
      reviewed_by_name: null,
      reviewed_at: null,
      processing_state: "Completed",
      processing_error: null,
      complaint_status: "Pending",
      age_hours: 0.5,
      time_remaining_hours: 23.5,
      sla_due_at: "2026-12-03T22:00:00Z",
      is_overdue: false,
      transcript: "CloudSync Desktop crashes after login.",
      ai_analyzed_at: "2026-12-03T10:00:00Z",
      status_history: [],
      internal_notes: null,
      audit_logs: null,
      created_at: "2026-12-03T09:59:00Z",
      updated_at: "2026-12-03T10:00:00Z",
    });
    mockComplaintsApi.fetchAuthorizedAudioUrl.mockResolvedValueOnce({
      url: "blob:http://localhost/audio-2",
      mimeType: "audio/wav",
    });
    mockComplaintsApi.cancelComplaint.mockResolvedValueOnce({ detail: "Cancelled" });

    renderWithTheme(<ComplaintDetailPage />);

    expect(await screen.findByText("CloudSync Desktop")).toBeInTheDocument();
    expect(screen.queryByText(/Internal Staff Notes/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Cancel Complaint/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Yes, cancel complaint/i }));

    await waitFor(() => {
      expect(mockComplaintsApi.cancelComplaint).toHaveBeenCalledWith(
        "c1111111-1111-1111-1111-111111111111",
      );
      expect(mockReplace).toHaveBeenCalledWith("/complaints");
    });
  });

  it("AdminDashboardPage blocks customers and renders real KPIs/charts for admins", async () => {
    mockAuthState.user = CUSTOMER_USER;
    const { rerender } = renderWithTheme(<AdminDashboardPage />);
    expect(screen.getByRole("alert")).toHaveTextContent(/does not permit viewing this page/i);

    mockAuthState.user = ADMIN_USER;
    const stats: DashboardStats = {
      total_complaints: 3,
      new_complaints_today: 2,
      pending_complaints: 1,
      in_progress_complaints: 1,
      resolved_complaints: 1,
      urgent_and_high_complaints: 2,
      needs_human_review_complaints: 2,
      failed_processing_complaints: 1,
      overdue_complaints: 1,
      avg_resolution_hours: 6.5,
      complaints_over_time: [
        { date: "2026-12-03", count: 1 },
        { date: "2026-12-04", count: 2 },
      ],
      by_category: [{ category: "Product Quality", count: 2 }],
      by_priority: [{ priority: "Urgent", count: 1 }],
      by_status: [
        { status: "Pending", count: 1 },
        { status: "In Progress", count: 1 },
        { status: "Resolved", count: 1 },
      ],
      by_product: [{ product: "AeroCharge Pro 65W", count: 2 }],
      recent_activity: [
        {
          complaint_id: "c1111111-1111-1111-1111-111111111111",
          previous_status: "Pending",
          new_status: "In Progress",
          changed_by_name: "Liam Carter",
          note: "Investigating",
          product: "AeroCharge Pro 65W",
          created_at: "2026-12-04T10:00:00Z",
        },
      ],
      recent_submissions: [],
      recent_failures: [],
    };
    mockDashboardApi.getStats.mockResolvedValueOnce(stats);

    rerender(
      <ThemeProvider>
        <AdminDashboardPage />
      </ThemeProvider>,
    );

    expect(await screen.findByText("Complaints Over Time")).toBeInTheDocument();
    expect(screen.getByText("Status Distribution")).toBeInTheDocument();
    expect(screen.getByText("Recurring Products")).toBeInTheDocument();
    expect(screen.getByText("Pending → In Progress")).toBeInTheDocument();
    expect(
      within(screen.getByRole("banner")).queryByRole("button", { name: /Export/i }),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByRole("banner")).queryByLabelText(/Filter from date/i),
    ).not.toBeInTheDocument();
    expect(within(screen.getByRole("main")).getByLabelText(/Filter from date/i)).toBeInTheDocument();
    expect(within(screen.getByRole("main")).getByLabelText(/Filter to date/i)).toBeInTheDocument();
    expect(within(screen.getByRole("main")).getByLabelText(/Filter dashboard status/i)).toBeInTheDocument();
    expect(within(screen.getByRole("main")).getByLabelText(/Window:/i)).toBeInTheDocument();
    expect(within(screen.getByRole("main")).queryByLabelText(/Filter dashboard category/i)).not.toBeInTheDocument();
    expect(within(screen.getByRole("main")).queryByLabelText(/Filter dashboard priority/i)).not.toBeInTheDocument();
    expect(within(screen.getByRole("main")).queryByLabelText(/Filter dashboard sentiment/i)).not.toBeInTheDocument();
    expect(within(screen.getByRole("main")).queryByLabelText(/Filter dashboard language/i)).not.toBeInTheDocument();
    expect(within(screen.getByRole("main")).queryByLabelText(/Filter dashboard product/i)).not.toBeInTheDocument();
    expect(within(screen.getByRole("main")).queryByLabelText(/Trend granularity/i)).not.toBeInTheDocument();
  });

  it("AdminUsersPage lists users, shows agent workload, creates support agents, and updates roles", async () => {
    mockAuthState.user = ADMIN_USER;
    const adminDir: AdminUser = { ...ADMIN_USER, complaint_count: 0, assigned_count: 1 };
    const custDir: AdminUser = { ...CUSTOMER_USER, complaint_count: 2, assigned_count: 0 };
    const agentWorkload: AgentWorkload = {
      id: AGENT_USER.id,
      name: AGENT_USER.name,
      email: AGENT_USER.email,
      is_active: true,
      assigned_count: 3,
      pending_count: 1,
      in_progress_count: 1,
      overdue_count: 1,
      resolved_count: 1,
    };

    mockUsersApi.list.mockResolvedValue([adminDir, custDir]);
    mockUsersApi.getAgentsWorkload.mockResolvedValue([agentWorkload]);
    mockUsersApi.updateRole.mockResolvedValueOnce({ ...custDir, role: "support_agent" });
    mockUsersApi.createAgent.mockResolvedValueOnce({
      ...AGENT_USER,
      id: "u-new-agent",
      email: "jordan@portal.local",
      name: "Jordan Agent",
      complaint_count: 0,
      assigned_count: 0,
    });

    renderWithTheme(<AdminUsersPage />);

    expect(await screen.findByText("customer@portal.local")).toBeInTheDocument();
    expect(screen.getByText("2 submitted")).toBeInTheDocument();
    expect(screen.getByText("Liam Carter")).toBeInTheDocument();

    const roleSelect = screen.getByLabelText("Role for customer@portal.local");
    fireEvent.change(roleSelect, { target: { value: "support_agent" } });

    await waitFor(() => {
      expect(mockUsersApi.updateRole).toHaveBeenCalledWith(CUSTOMER_USER.id, {
        role: "support_agent",
      });
    });

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: "Jordan Agent" } });
    fireEvent.change(screen.getByLabelText(/Work Email/i), {
      target: { value: "jordan@portal.local" },
    });
    fireEvent.change(screen.getByLabelText(/Initial Password/i), {
      target: { value: "StrongAgentPass123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create Support Agent/i }));

    await waitFor(() => {
      expect(mockUsersApi.createAgent).toHaveBeenCalledWith({
        name: "Jordan Agent",
        email: "jordan@portal.local",
        password: "StrongAgentPass123!",
      });
    });
  });

  it("AdminAnalyticsPage blocks non-admins and renders workload + audit logs for admins", async () => {
    mockAuthState.user = AGENT_USER;
    const { rerender } = renderWithTheme(<AdminAnalyticsPage />);
    expect(screen.getByRole("alert")).toHaveTextContent(/does not permit viewing this page/i);

    mockAuthState.user = ADMIN_USER;
    mockDashboardApi.getStats.mockResolvedValueOnce({
      total_complaints: 5,
      new_complaints_today: 1,
      pending_complaints: 2,
      in_progress_complaints: 2,
      resolved_complaints: 1,
      urgent_and_high_complaints: 2,
      needs_human_review_complaints: 1,
      failed_processing_complaints: 0,
      overdue_complaints: 1,
      avg_resolution_hours: 8.2,
      complaints_over_time: [{ date: "2026-12-04", count: 1 }],
      by_category: [{ category: "Delivery", count: 3 }],
      by_priority: [{ priority: "High", count: 2 }],
      by_status: [{ status: "Pending", count: 2 }],
      by_product: [{ product: "SoundPod", count: 2 }],
      recent_activity: [],
      recent_submissions: [],
      recent_failures: [],
    });
    mockUsersApi.getAgentsWorkload.mockResolvedValueOnce([
      {
        id: AGENT_USER.id,
        name: AGENT_USER.name,
        email: AGENT_USER.email,
        is_active: true,
        assigned_count: 4,
        pending_count: 2,
        in_progress_count: 1,
        overdue_count: 1,
        resolved_count: 1,
      },
    ]);
    mockDashboardApi.getAuditLogs.mockResolvedValueOnce([
      {
        id: "audit-1",
        actor_user_id: ADMIN_USER.id,
        actor_name: ADMIN_USER.name,
        complaint_id: null,
        action: "settings.updated",
        details: "Updated urgent SLA to 2h.",
        created_at: "2026-12-04T11:00:00Z",
      },
    ]);

    rerender(
      <ThemeProvider>
        <AdminAnalyticsPage />
      </ThemeProvider>,
    );

    expect(await screen.findByText(/Support Agent Workload/i)).toBeInTheDocument();
    expect(screen.getAllByText("settings.updated").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Updated urgent SLA to 2h.")).toBeInTheDocument();
  });

  it("AdminSettingsPage blocks non-admins and saves database-backed operational rules", async () => {
    mockAuthState.user = CUSTOMER_USER;
    const { rerender } = renderWithTheme(<AdminSettingsPage />);
    expect(screen.getByRole("alert")).toHaveTextContent(/does not permit viewing this page/i);

    mockAuthState.user = ADMIN_USER;
    const currentSettings: AdminSettings = {
      categories: ["Delivery", "Payment", "Other"],
      urgent_keywords: ["fire", "fraud"],
      sla_urgent_hours: 4,
      sla_high_hours: 24,
      sla_medium_hours: 72,
      sla_low_hours: 120,
      max_audio_size_bytes: 26214400,
      human_review_confidence_threshold: 0.7,
      notify_on_new_complaint: true,
      notify_on_urgent: true,
      notify_on_ai_failure: true,
      notify_on_human_review: true,
      notify_on_sla_breach: true,
      stt_provider: "gemini",
      llm_provider: "gemini",
      ai_credentials_configured: true,
      smtp_configured: false,
      google_oauth_configured: true,
      updated_at: "2026-12-04T10:00:00Z",
    };
    mockDashboardApi.getAdminSettings.mockResolvedValueOnce(currentSettings);
    mockDashboardApi.updateAdminSettings.mockResolvedValueOnce({
      ...currentSettings,
      sla_urgent_hours: 2,
    });

    rerender(
      <ThemeProvider>
        <AdminSettingsPage />
      </ThemeProvider>,
    );

    const urgentInput = await screen.findByLabelText(/Urgent SLA \(hours\)/i);
    expect(urgentInput).toHaveValue(4);
    expect(screen.getByText("Configured")).toBeInTheDocument();

    fireEvent.change(urgentInput, { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: /Save Settings/i }));

    await waitFor(() => {
      expect(mockDashboardApi.updateAdminSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          categories: ["Delivery", "Payment", "Other"],
          urgent_keywords: ["fire", "fraud"],
          sla_urgent_hours: 2,
        }),
      );
    });
    expect(await screen.findByText(/Operational settings saved/i)).toBeInTheDocument();
  });

  it("AccountSettingsPage updates display name and toggles theme switch", async () => {
    mockAuthState.user = CUSTOMER_USER;
    mockAuthState.updateUserProfile.mockResolvedValue({
      ...CUSTOMER_USER,
      name: "Aria Updated",
      theme_preference: "dark",
    });

    renderWithTheme(<AccountSettingsPage />);

    const switches = screen.getAllByRole("switch");
    expect(switches.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(switches[0]!);
    await waitFor(() => {
      expect(mockAuthState.updateUserProfile).toHaveBeenCalledWith({
        theme_preference: "dark",
      });
    });

    fireEvent.change(screen.getByLabelText(/Full name/i), {
      target: { value: "Aria Updated" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Profile/i }));

    await waitFor(() => {
      expect(mockAuthState.updateUserProfile).toHaveBeenCalledWith({
        name: "Aria Updated",
        theme_preference: "dark",
      });
    });
  });

  it("SignupPage switches to Admin Registration, submits code, and redirects to Admin Login", async () => {
    mockAuthApi.registerAdmin.mockResolvedValueOnce({
      detail: "Admin account created.",
      user: { ...ADMIN_USER, email: "hr@example.com", name: "HR Director" },
    });

    renderWithTheme(<SignupPage />);

    expect(screen.getByRole("tab", { name: /Customer Registration/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.click(screen.getByRole("tab", { name: /Admin Registration/i }));

    expect(screen.getByLabelText(/Admin registration code/i)).toBeInTheDocument();
    expect(screen.queryByText(/Sign up with Google/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Full name/i), { target: { value: "HR Director" } });
    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: "hr@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/^Password/i), { target: { value: "StrongHrPass123!" } });
    fireEvent.change(screen.getByLabelText(/Confirm password/i), {
      target: { value: "StrongHrPass123!" },
    });
    fireEvent.change(screen.getByLabelText(/Admin registration code/i), {
      target: { value: "SECRET-CODE-FROM-USER" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create Admin Account/i }));

    await waitFor(() => {
      expect(mockAuthApi.registerAdmin).toHaveBeenCalledWith({
        name: "HR Director",
        email: "hr@example.com",
        password: "StrongHrPass123!",
        admin_code: "SECRET-CODE-FROM-USER",
      });
      expect(mockReplace).toHaveBeenCalledWith("/login?mode=admin&registered=admin");
    });
  });

  it("SignupPage distinguishes missing backend ADMIN_REGISTRATION_CODE (503) from invalid code (403)", async () => {
    const { ApiError } = await import("@/lib/api-client");
    mockAuthApi.registerAdmin.mockRejectedValueOnce(
      new ApiError("Admin registration is not configured on the backend.", 503),
    );

    renderWithTheme(<SignupPage />);
    fireEvent.click(screen.getByRole("tab", { name: /Admin Registration/i }));

    fireEvent.change(screen.getByLabelText(/Full name/i), { target: { value: "HR Director" } });
    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: "hr@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/^Password/i), { target: { value: "StrongHrPass123!" } });
    fireEvent.change(screen.getByLabelText(/Confirm password/i), {
      target: { value: "StrongHrPass123!" },
    });
    const codeInput = screen.getByLabelText(/Admin registration code/i);
    fireEvent.change(codeInput, { target: { value: "ANY-CODE" } });
    fireEvent.click(screen.getByRole("button", { name: /Create Admin Account/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /ADMIN_REGISTRATION_CODE is not configured on the backend server/i,
    );
    expect(codeInput).not.toHaveAttribute("aria-invalid", "true");

    mockAuthApi.registerAdmin.mockRejectedValueOnce(
      new ApiError("Invalid admin registration code.", 403),
    );
    fireEvent.click(screen.getByRole("button", { name: /Create Admin Account/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Invalid admin registration code\./i);
    expect(codeInput).toHaveAttribute("aria-invalid", "true");
  });

  it("LoginPage switches to Admin Login and redirects HR admin to /admin", async () => {
    mockAuthState.login.mockResolvedValueOnce({ ...ADMIN_USER, email: "hr@example.com" });

    renderWithTheme(<LoginPage />);

    expect(screen.getByRole("tab", { name: /Customer Login/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.click(screen.getByRole("tab", { name: /Admin Login/i }));

    expect(screen.getByRole("heading", { name: /Sign in to Admin Portal/i })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: "hr@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: "StrongHrPass123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Sign in to Admin Portal/i }));

    await waitFor(() => {
      expect(mockAuthState.login).toHaveBeenCalledWith(
        "hr@example.com",
        "StrongHrPass123!",
        "admin",
      );
      expect(mockReplace).toHaveBeenCalledWith("/admin");
    });
  });

  it("AppShell top-right header displays logged-in user name dropdown with Settings and Logout", async () => {
    mockAuthState.user = ADMIN_USER;
    mockAuthState.logout.mockResolvedValueOnce(undefined);
    const { rerender } = renderWithTheme(
      <AppShell title="Operations">
        <div>Body</div>
      </AppShell>,
    );

    const header = screen.getByRole("banner");
    expect(within(header).queryByText("Admin")).not.toBeInTheDocument();
    expect(within(header).queryByText("Customer")).not.toBeInTheDocument();

    const trigger = within(header).getByRole("button", { name: /Maya Patel/i });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.keyDown(trigger, { key: "Enter", code: "Enter" });

    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: /^Settings$/i })).toHaveAttribute(
      "href",
      "/settings",
    );
    expect(within(menu).getByRole("menuitem", { name: /System Settings/i })).toHaveAttribute(
      "href",
      "/admin/settings",
    );

    fireEvent.click(within(menu).getByRole("menuitem", { name: /Logout/i }));
    await waitFor(() => {
      expect(mockAuthState.logout).toHaveBeenCalled();
      expect(mockReplace).toHaveBeenCalledWith("/login");
    });

    mockAuthState.user = null;
    rerender(
      <ThemeProvider>
        <AppShell title="Operations">
          <div>Body</div>
        </AppShell>
      </ThemeProvider>,
    );
    const loggedOutHeader = screen.getByRole("banner");
    expect(within(loggedOutHeader).getByRole("link", { name: /Login/i })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("ComplaintsListPage opens ComplaintQuickViewDialog when Quick View is clicked", async () => {
    mockAuthState.user = ADMIN_USER;
    mockUsersApi.listAgents.mockResolvedValueOnce([]);
    const row: ComplaintSummary = {
      id: "c2222222-2222-2222-2222-222222222222",
      customer_id: CUSTOMER_USER.id,
      customer_name: CUSTOMER_USER.name,
      customer_email: CUSTOMER_USER.email,
      assigned_agent_id: null,
      assigned_agent_name: null,
      original_filename: "speaker.wav",
      customer_note: null,
      product: "SoundWave Mini",
      category: "Product Quality",
      summary: "Bluetooth pairing drops after 5 minutes.",
      priority: "High",
      sentiment: "Negative",
      confidence: 0.9,
      needs_human_review: false,
      reviewed_by_user_id: null,
      reviewed_by_name: null,
      reviewed_at: null,
      processing_state: "Completed",
      processing_error: null,
      complaint_status: "Pending",
      age_hours: 1.5,
      time_remaining_hours: 22.5,
      sla_due_at: "2026-12-06T10:00:00Z",
      is_overdue: false,
      created_at: "2026-12-05T08:00:00Z",
      updated_at: "2026-12-05T08:00:00Z",
    };
    const detail: ComplaintDetail = {
      ...row,
      audio_mime_type: "audio/wav",
      audio_size_bytes: 2048,
      transcript: "My SoundWave Mini disconnects from Bluetooth repeatedly.",
      language: "en",
      ai_analyzed_at: "2026-12-05T08:01:00Z",
      status_history: [],
      internal_notes: [],
      audit_logs: [],
    };
    mockComplaintsApi.list.mockResolvedValue({
      items: [row],
      total: 1,
      page: 1,
      page_size: 10,
      total_pages: 1,
    });
    mockComplaintsApi.getDetail.mockResolvedValueOnce(detail);

    renderWithTheme(<AdminComplaintsPage />);

    const quickViewBtn = await screen.findByRole("button", { name: /Quick view c2222222/i });
    fireEvent.click(quickViewBtn);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Bluetooth pairing drops after 5 minutes.")).toBeInTheDocument();
    expect(
      within(dialog).getByText("My SoundWave Mini disconnects from Bluetooth repeatedly."),
    ).toBeInTheDocument();
  });

  it("AccountSettingsPage renders Theme preference RadioGroup options", () => {
    mockAuthState.user = CUSTOMER_USER;
    renderWithTheme(<AccountSettingsPage />);

    const group = screen.getByRole("radiogroup", { name: /Theme preference/i });
    expect(within(group).getByRole("radio", { name: /System/i })).toBeInTheDocument();
    expect(within(group).getByRole("radio", { name: /Light/i })).toBeInTheDocument();
    const darkOption = within(group).getByRole("radio", { name: /Dark/i });
    expect(darkOption).toBeInTheDocument();
    fireEvent.click(darkOption);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("AdminDashboardPage switches to Manage Complaints tab with embedded queue controls", async () => {
    mockAuthState.user = ADMIN_USER;
    mockDashboardApi.getStats.mockResolvedValueOnce({
      total_complaints: 1,
      new_complaints_today: 1,
      pending_complaints: 1,
      in_progress_complaints: 0,
      resolved_complaints: 0,
      urgent_and_high_complaints: 1,
      needs_human_review_complaints: 0,
      failed_processing_complaints: 0,
      overdue_complaints: 0,
      avg_resolution_hours: null,
      complaints_over_time: [],
      by_category: [],
      by_priority: [],
      by_status: [],
      by_product: [],
      recent_activity: [],
      recent_submissions: [],
      recent_failures: [],
    });
    mockUsersApi.listAgents.mockResolvedValueOnce([]);
    mockComplaintsApi.list.mockResolvedValueOnce({
      items: [],
      total: 0,
      page: 1,
      page_size: 10,
      total_pages: 1,
    });

    renderWithTheme(<AdminDashboardPage />);

    const manageTab = await screen.findByRole("tab", { name: /Manage Complaints/i });
    fireEvent.mouseDown(manageTab, { button: 0 });
    fireEvent.click(manageTab);

    expect(await screen.findByText(/Search & Filters/i)).toBeInTheDocument();
  });

  it("switches UI language across both Customer Dashboard and Admin Dashboard portals", async () => {
    mockAuthState.user = CUSTOMER_USER;
    mockDashboardApi.getCustomerStats.mockResolvedValueOnce({
      total_complaints: 1,
      pending_complaints: 1,
      in_progress_complaints: 0,
      resolved_complaints: 0,
      processing_in_flight: 0,
      processing_failed: 0,
      recent_complaints: [],
    });

    const { rerender } = renderWithTheme(<CustomerDashboardPage />);
    expect(await screen.findByRole("heading", { name: /My Complaint Dashboard/i })).toBeInTheDocument();

    const langTrigger = within(screen.getByRole("banner")).getByRole("button", {
      name: /Select interface language/i,
    });
    fireEvent.keyDown(langTrigger, { key: "Enter", code: "Enter" });
    const langMenu = await screen.findByRole("menu");
    fireEvent.click(within(langMenu).getByRole("menuitem", { name: /हिन्दी/i }));

    expect(await screen.findByRole("heading", { name: /मेरा शिकायत डैशबोर्ड/i })).toBeInTheDocument();
    expect(window.localStorage.getItem("complaintdesk_lang")).toBe("hi");

    mockAuthState.user = ADMIN_USER;
    mockDashboardApi.getStats.mockResolvedValueOnce({
      total_complaints: 1,
      new_complaints_today: 1,
      pending_complaints: 1,
      in_progress_complaints: 0,
      resolved_complaints: 0,
      urgent_and_high_complaints: 0,
      needs_human_review_complaints: 0,
      failed_processing_complaints: 0,
      overdue_complaints: 0,
      avg_resolution_hours: null,
      complaints_over_time: [],
      by_category: [],
      by_priority: [],
      by_status: [],
      by_product: [],
      recent_activity: [],
      recent_submissions: [],
      recent_failures: [],
    });

    rerender(
      <ThemeProvider>
        <LanguageProvider>
          <AdminDashboardPage />
        </LanguageProvider>
      </ThemeProvider>,
    );

    expect(await screen.findByRole("heading", { name: /संचालन डैशबोर्ड/i })).toBeInTheDocument();
    expect(screen.getByText("कुल शिकायतें")).toBeInTheDocument();
  });

  it("HomePage renders SaaS workspace preview tabs and switches copy to Marathi", async () => {
    renderWithTheme(<HomePage />);

    expect(await screen.findByRole("tab", { name: /Audio Intake/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /AI Triage/i }));
    fireEvent.click(screen.getByRole("tab", { name: /Operations Queue/i }));

    const langTrigger = within(screen.getByRole("banner")).getByRole("button", {
      name: /Select interface language/i,
    });
    fireEvent.keyDown(langTrigger, { key: "Enter", code: "Enter" });
    const langMenu = await screen.findByRole("menu");
    fireEvent.click(within(langMenu).getByRole("menuitem", { name: /मराठी/i }));

    expect(await screen.findByText(/ध्वनी तक्रारींचे/i)).toBeInTheDocument();
    expect(window.localStorage.getItem("complaintdesk_lang")).toBe("mr");
  });

  it("AdminComplaintDetailPage renders waveform slider, 3-step pipeline, and non-destructive translation", async () => {
    mockAuthState.user = ADMIN_USER;
    const originalTranscript = "Original English caller complaint recording transcript.";
    mockComplaintsApi.getDetail.mockResolvedValueOnce({
      id: "c1111111-1111-1111-1111-111111111111",
      customer_id: CUSTOMER_USER.id,
      customer_name: CUSTOMER_USER.name,
      customer_email: CUSTOMER_USER.email,
      assigned_agent_id: null,
      assigned_agent_name: null,
      original_filename: "billing-issue.wav",
      customer_note: "Charged twice on invoice #9021",
      audio_mime_type: "audio/wav",
      audio_size_bytes: 8192,
      product: "Billing Portal",
      category: "Billing",
      summary: "Duplicate charge reported by customer.",
      priority: "High",
      sentiment: "Negative",
      language: "English",
      confidence: 0.94,
      needs_human_review: false,
      reviewed_by_user_id: null,
      reviewed_by_name: null,
      reviewed_at: null,
      processing_state: "Completed",
      processing_error: null,
      complaint_status: "Pending",
      age_hours: 1.2,
      time_remaining_hours: 22.8,
      sla_due_at: "2026-12-03T22:00:00Z",
      is_overdue: false,
      transcript: originalTranscript,
      ai_analyzed_at: "2026-12-03T10:00:00Z",
      status_history: [],
      internal_notes: [],
      audit_logs: [],
      created_at: "2026-12-03T09:59:00Z",
      updated_at: "2026-12-03T10:00:00Z",
    } satisfies ComplaintDetail);
    mockComplaintsApi.fetchAuthorizedAudioUrl.mockResolvedValueOnce({
      url: "blob:http://localhost/audio-wave",
      mimeType: "audio/wav",
    });
    mockUsersApi.listAgents.mockResolvedValueOnce([]);
    mockComplaintsApi.translate.mockResolvedValueOnce({
      complaint_id: "c1111111-1111-1111-1111-111111111111",
      source_language: "English",
      target_language: "Marathi",
      translated_summary: "ग्राहकाने दुहेरी शुल्काची तक्रार केली आहे.",
      translated_transcript: "मूळ इंग्रजी कॉलर तक्रार रेकॉर्डिंग ट्रान्सक्रिप्ट.",
    });

    renderWithTheme(<AdminComplaintDetailPage />);

    expect(await screen.findByText(/1\. Audio Recording/i)).toBeInTheDocument();
    expect(screen.getByText(/2\. Original Transcript/i)).toBeInTheDocument();
    expect(screen.getByText(/3\. AI Summary & Triage/i)).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: /Audio waveform timeline/i })).toBeInTheDocument();

    const langSelect = screen.getByLabelText(/Target translation language/i);
    fireEvent.change(langSelect, { target: { value: "Marathi" } });
    fireEvent.click(screen.getByRole("button", { name: /^Translate$/i }));

    await waitFor(() => {
      expect(mockComplaintsApi.translate).toHaveBeenCalledWith(
        "c1111111-1111-1111-1111-111111111111",
        "Marathi",
      );
    });
    expect(await screen.findByText("Translated Summary")).toBeInTheDocument();
    expect(screen.getByText("ग्राहकाने दुहेरी शुल्काची तक्रार केली आहे.")).toBeInTheDocument();
    expect(screen.getByText("Translated Transcript")).toBeInTheDocument();
    expect(screen.getByText(originalTranscript)).toBeInTheDocument();
  });

  it("AppShell toggles collapsible desktop sidebar state and persists it", async () => {
    mockAuthState.user = ADMIN_USER;
    renderWithTheme(
      <AppShell title="Operations">
        <div>Main content</div>
      </AppShell>,
    );

    const collapseBtn = await screen.findByRole("button", { name: /Collapse sidebar/i });
    const sidebar = document.querySelector('[data-slot="sidebar"]');
    expect(sidebar).toHaveAttribute("data-collapsed", "false");

    fireEvent.click(collapseBtn);

    expect(sidebar).toHaveAttribute("data-collapsed", "true");
    expect(window.localStorage.getItem("complaintdesk_sidebar_collapsed")).toBe("true");
    const expandBtn = screen.getByRole("button", { name: /Expand sidebar/i });
    fireEvent.click(expandBtn);
    expect(sidebar).toHaveAttribute("data-collapsed", "false");
  });

  it("AdminComplaintDetailPage supports explainable AI, synced transcript editing, reanalysis, and Draft Reply", async () => {
    mockAuthState.user = ADMIN_USER;
    const baseDetail: ComplaintDetail = {
      id: "c1111111-1111-1111-1111-111111111111",
      customer_id: CUSTOMER_USER.id,
      customer_name: CUSTOMER_USER.name,
      customer_email: CUSTOMER_USER.email,
      assigned_agent_id: null,
      assigned_agent_name: null,
      original_filename: "hindi-billing.wav",
      customer_note: "Order #7741",
      audio_mime_type: "audio/wav",
      audio_size_bytes: 8192,
      product: "AeroPay Wallet",
      category: "Payment",
      summary: "Duplicate charge reported in Hindi audio.",
      priority: "High",
      priority_reason: "Duplicate payment impact reported.",
      sentiment: "Negative",
      sentiment_score: -0.82,
      evidence_quote: "charged twice",
      language: "Hindi",
      confidence: 0.93,
      needs_human_review: false,
      reviewed_by_user_id: null,
      reviewed_by_name: null,
      reviewed_at: null,
      processing_state: "Completed",
      processing_error: null,
      complaint_status: "Pending",
      age_hours: 1.0,
      time_remaining_hours: 11.0,
      sla_due_at: "2026-12-03T22:00:00Z",
      is_overdue: false,
      transcript: "मेरा पेमेंट दो बार कट गया है।",
      original_transcript: "मेरा पेमेंट दो बार कट गया है।",
      english_translation: "My payment was charged twice on AeroPay Wallet.",
      transcript_segments: [
        { id: 0, start: 0.0, end: 2.5, text: "मेरा पेमेंट दो बार कट गया है।" },
      ],
      transcript_version: 1,
      analyzed_transcript_version: 1,
      is_analysis_outdated: false,
      ai_analyzed_at: "2026-12-03T10:00:00Z",
      status_history: [],
      internal_notes: [],
      audit_logs: [],
      transcript_edits: [],
      email_logs: [],
      created_at: "2026-12-03T09:59:00Z",
      updated_at: "2026-12-03T10:00:00Z",
    };

    mockComplaintsApi.getDetail.mockResolvedValue(baseDetail);
    mockComplaintsApi.fetchAuthorizedAudioUrl.mockResolvedValueOnce({
      url: "blob:http://localhost/audio-sync",
      mimeType: "audio/wav",
    });
    mockUsersApi.listAgents.mockResolvedValueOnce([]);
    mockComplaintsApi.editTranscript.mockResolvedValueOnce({
      ...baseDetail,
      transcript: "मेरा पेमेंट तीन बार कट गया है।",
      transcript_version: 2,
      analyzed_transcript_version: 1,
      is_analysis_outdated: true,
    });
    mockComplaintsApi.reanalyze.mockResolvedValueOnce({
      ...baseDetail,
      transcript: "मेरा पेमेंट तीन बार कट गया है।",
      transcript_version: 2,
      analyzed_transcript_version: 2,
      is_analysis_outdated: false,
      summary: "Triple charge reported in updated transcript.",
    });
    mockComplaintsApi.draftReply.mockResolvedValueOnce({
      complaint_id: baseDetail.id,
      subject: "Update on AeroPay Wallet payment complaint",
      body: "Hello Aria Chen, we are processing your duplicate charge refund.",
    });

    renderWithTheme(<AdminComplaintDetailPage />);

    expect(await screen.findByText(/Duplicate payment impact reported\./i)).toBeInTheDocument();
    expect(screen.getByText(/Canonical English Translation/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Playback speed 1\.5x/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Edit Transcript/i }));
    fireEvent.change(screen.getByLabelText(/Edit canonical transcript/i), {
      target: { value: "मेरा पेमेंट तीन बार कट गया है।" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Transcript v2/i }));

    await waitFor(() => {
      expect(mockComplaintsApi.editTranscript).toHaveBeenCalledWith(
        baseDetail.id,
        "मेरा पेमेंट तीन बार कट गया है।",
        undefined,
      );
    });
    expect(await screen.findByText(/Transcript edited after AI analysis/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Re-run Analysis/i }));
    expect(await screen.findByText(/Triple charge reported in updated transcript\./i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Draft Reply/i }));
    await waitFor(() => {
      expect(mockComplaintsApi.draftReply).toHaveBeenCalledWith(baseDetail.id);
    });
    expect(await screen.findByDisplayValue("Update on AeroPay Wallet payment complaint")).toBeInTheDocument();
  });

  it("AdminDashboardPage displays platform sentiment breakdown and navigates on click", async () => {
    mockAuthState.user = ADMIN_USER;
    mockDashboardApi.getStats.mockResolvedValueOnce({
      total_complaints: 5,
      open_complaints: 4,
      new_complaints_today: 2,
      pending_complaints: 2,
      in_progress_complaints: 2,
      resolved_complaints: 1,
      urgent_and_high_complaints: 3,
      needs_human_review_complaints: 1,
      failed_processing_complaints: 0,
      overdue_complaints: 1,
      avg_resolution_hours: 3.5,
      avg_sentiment_score: -0.45,
      complaints_over_time: [],
      sentiment_over_time: [],
      by_category: [{ category: "Payment", count: 3 }],
      by_priority: [{ priority: "High", count: 3 }],
      by_sentiment: [
        { sentiment: "Negative", count: 4 },
        { sentiment: "Neutral", count: 1 },
        { sentiment: "Positive", count: 0 },
      ],
      by_status: [],
      by_product: [],
      by_language: [{ language: "Hindi", count: 2 }],
      top_themes: [{ theme: "Payment · AeroPay", count: 2 }],
      recent_activity: [],
      recent_submissions: [],
      recent_failures: [],
    });

    renderWithTheme(<AdminDashboardPage />);

    expect(await screen.findByText(/Platform Overall Sentiment/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Hindi/i }));
    expect(mockPush).toHaveBeenCalledWith("/admin/complaints?language=Hindi");
  });
});
