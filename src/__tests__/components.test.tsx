import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AiAnalysisCard } from "@/components/complaints/AiAnalysisCard";
import { AudioUploadForm } from "@/components/complaints/AudioUploadForm";
import { KpiCards } from "@/components/dashboard/KpiCards";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Form, FormControl, FormDescription, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { getAccessToken, setSessionTokens } from "@/lib/api-client";
import { ThemeProvider } from "@/lib/theme-context";
import type { ComplaintDetail, DashboardStats } from "@/lib/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/complaints",
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: null,
    updateUserProfile: vi.fn(),
  }),
}));

describe("Frontend security & workflow components", () => {
  it("stores access tokens strictly in memory and never in localStorage", () => {
    setSessionTokens("mem-access-token", "mem-csrf-token");
    expect(getAccessToken()).toBe("mem-access-token");
    expect(window.localStorage.length).toBe(0);
    setSessionTokens(null, null);
    expect(getAccessToken()).toBeNull();
  });

  it("validates unsupported audio extensions and shows microphone fallback in AudioUploadForm", () => {
    render(<AudioUploadForm />);
    const input = document.getElementById("audio-file-input") as HTMLInputElement;
    const badFile = new File(["hello"], "notes.txt", { type: "text/plain" });
    fireEvent.change(input, { target: { files: [badFile] } });
    expect(screen.getByRole("alert")).toHaveTextContent(/Unsupported format/i);

    fireEvent.click(screen.getByRole("button", { name: /Record Audio/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Audio recording is not supported/i);
  });

  it("renders unverified AI label, machine transcript warning, and human-review alert in AiAnalysisCard", () => {
    const sample: ComplaintDetail = {
      id: "11111111-1111-1111-1111-111111111111",
      customer_id: "22222222-2222-2222-2222-222222222222",
      customer_name: "Aria Chen",
      customer_email: "aria@portal.local",
      assigned_agent_id: null,
      assigned_agent_name: null,
      original_filename: "clip.wav",
      customer_note: null,
      audio_mime_type: "audio/wav",
      audio_size_bytes: 2048,
      product: "AeroCharge Pro",
      category: "Product Quality",
      summary: "Charger emitted smoke.",
      priority: "Urgent",
      sentiment: "Negative",
      language: "English",
      confidence: 0.65,
      needs_human_review: true,
      reviewed_by_user_id: null,
      reviewed_by_name: null,
      reviewed_at: null,
      processing_state: "Completed",
      processing_error: null,
      complaint_status: "Pending",
      age_hours: 5.5,
      time_remaining_hours: 0,
      sla_due_at: "2026-12-04T14:00:00Z",
      is_overdue: true,
      transcript: "My charger started smoking.",
      ai_analyzed_at: "2026-12-04T10:00:00Z",
      status_history: [],
      internal_notes: null,
      audit_logs: null,
      created_at: "2026-12-04T09:59:00Z",
      updated_at: "2026-12-04T10:00:00Z",
    };

    render(<AiAnalysisCard complaint={sample} retrying={false} onRetry={vi.fn()} />);
    expect(screen.getByText(/AI-Generated \(Unverified\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Machine-generated — may contain errors/i)).toBeInTheDocument();
    expect(screen.getByText(/Human Review Required/i)).toBeInTheDocument();
    expect(screen.getByText("65%")).toBeInTheDocument();
  });

  it("renders real numeric KPI cards including Failed AI Jobs and Overdue SLA", () => {
    const stats: DashboardStats = {
      total_complaints: 12,
      new_complaints_today: 2,
      pending_complaints: 4,
      in_progress_complaints: 5,
      resolved_complaints: 3,
      urgent_and_high_complaints: 6,
      needs_human_review_complaints: 2,
      failed_processing_complaints: 1,
      overdue_complaints: 3,
      avg_resolution_hours: 4.5,
      complaints_over_time: [],
      by_category: [],
      by_priority: [],
      by_status: [],
      by_product: [],
      recent_activity: [],
      recent_submissions: [],
      recent_failures: [],
    };
    render(<KpiCards stats={stats} />);
    expect(screen.getByText("Total Complaints")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText("New Today")).toBeInTheDocument();
    expect(screen.getByText("Avg Resolution")).toBeInTheDocument();
    expect(screen.getByText("4.5h")).toBeInTheDocument();
    expect(screen.getByText("Failed AI Jobs")).toBeInTheDocument();
    expect(screen.getByText("Overdue SLA")).toBeInTheDocument();
  });

  it("ThemeToggle toggles light and dark classes on document root and persists preference", () => {
    window.localStorage.clear();
    document.documentElement.classList.remove("dark");

    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    );

    const toggle = screen.getByRole("switch", { name: /Switch to dark theme/i });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    fireEvent.click(toggle);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(window.localStorage.getItem("complaintdesk_theme")).toBe("dark");

    const lightToggle = screen.getByRole("switch", { name: /Switch to light theme/i });
    expect(lightToggle).toHaveAttribute("aria-checked", "true");
    fireEvent.click(lightToggle);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(window.localStorage.getItem("complaintdesk_theme")).toBe("light");
  });

  it("Form primitives wire aria-invalid, aria-describedby, and validation messages accessibly", () => {
    render(
      <Form>
        <FormItem controlId="test-email" error="Valid work email required">
          <FormLabel>Work email</FormLabel>
          <FormControl>
            <Input type="email" />
          </FormControl>
          <FormDescription>Used for portal alerts</FormDescription>
          <FormMessage />
        </FormItem>
      </Form>,
    );

    const input = screen.getByLabelText("Work email");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", "test-email-description test-email-message");
    expect(screen.getByText("Used for portal alerts")).toBeInTheDocument();
    expect(screen.getByText("Valid work email required")).toBeInTheDocument();
  });
});
