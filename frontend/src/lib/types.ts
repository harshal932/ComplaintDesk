export type UserRole = "customer" | "support_agent" | "admin";

export type AuthPortalMode = "customer" | "admin";

export interface AdminRegisterResponse {
  detail: string;
  user: User;
}

export type ThemePreference = "system" | "light" | "dark";

export type ComplaintStatus =
  | "Pending"
  | "New"
  | "In Progress"
  | "Waiting for Customer"
  | "Resolved"
  | "Closed";

export type ProcessingState =
  | "Queued"
  | "Transcribing"
  | "Translating"
  | "Analyzing"
  | "Completed"
  | "Failed";

export type ComplaintPriority = "Low" | "Medium" | "High" | "Urgent";

export type ComplaintSentiment = "Positive" | "Neutral" | "Negative";

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  email_verified: boolean;
  theme_preference: ThemePreference;
  has_password: boolean;
  oauth_providers: string[];
  created_at: string;
  updated_at: string;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  csrf_token: string;
  user: User;
}

export interface StatusHistoryItem {
  id: string;
  complaint_id: string;
  changed_by_user_id: string;
  changed_by_name: string;
  previous_status: string | null;
  new_status: string;
  note: string | null;
  created_at: string;
}

export interface InternalNote {
  id: string;
  complaint_id: string;
  author_id: string;
  author_name: string;
  content: string;
  created_at: string;
}

export interface AuditLogItem {
  id: string;
  actor_user_id: string | null;
  actor_name: string;
  complaint_id: string | null;
  action: string;
  details: string | null;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  complaint_id: string | null;
  title: string;
  message: string;
  kind: string;
  is_read: boolean;
  created_at: string;
}

export interface NotificationsListResponse {
  unread_count: number;
  items: NotificationItem[];
}

export interface ComplaintSummary {
  id: string;
  customer_id: string;
  customer_name: string;
  customer_email: string;
  assigned_agent_id: string | null;
  assigned_agent_name: string | null;
  original_filename: string;
  customer_note: string | null;
  product: string | null;
  category: string | null;
  summary: string | null;
  priority: ComplaintPriority | null;
  sentiment: ComplaintSentiment | null;
  sentiment_score?: number | null;
  language?: string | null;
  confidence: number | null;
  needs_human_review: boolean;
  reviewed_by_user_id: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  processing_state: ProcessingState;
  processing_error: string | null;
  complaint_status: ComplaintStatus;
  age_hours: number;
  time_remaining_hours: number;
  sla_due_at: string;
  is_overdue: boolean;
  created_at: string;
  updated_at: string;
}

export interface AiSnapshot {
  product: string | null;
  category: string | null;
  summary: string | null;
  priority: ComplaintPriority | null;
  sentiment: ComplaintSentiment | null;
  sentiment_score?: number | null;
  priority_reason?: string | null;
  evidence_quote?: string | null;
  english_translation?: string | null;
  language: string | null;
  confidence: number | null;
  needs_human_review: boolean;
  analyzed_transcript_version?: number | null;
}

export interface TranscriptSegment {
  id: number;
  start: number;
  end: number;
  text: string;
}

export interface TranscriptEditItem {
  id: string;
  complaint_id: string;
  editor_user_id: string | null;
  editor_name: string;
  version_number: number;
  previous_transcript: string;
  new_transcript: string;
  edit_reason: string | null;
  created_at: string;
}

export interface EmailLogItem {
  id: string;
  complaint_id: string;
  sender_user_id: string | null;
  sender_name: string;
  recipient_email: string;
  email_kind: string;
  subject: string;
  body: string;
  included_sections?: string[] | null;
  status: string;
  error_message: string | null;
  created_at: string;
}

export interface CustomerReplyDraft {
  complaint_id: string;
  subject: string;
  body: string;
}

export interface EmailDispatchResponse {
  status: "sent" | "failed" | "smtp_not_configured";
  detail: string;
  smtp_configured: boolean;
  log: EmailLogItem;
}

export interface ComplaintDetail extends ComplaintSummary {
  audio_mime_type: string;
  audio_size_bytes: number;
  transcript: string | null;
  original_transcript?: string | null;
  english_translation?: string | null;
  transcript_segments?: TranscriptSegment[] | null;
  transcript_version?: number;
  analyzed_transcript_version?: number;
  is_analysis_outdated?: boolean;
  language: string | null;
  priority_reason?: string | null;
  evidence_quote?: string | null;
  correction_reason?: string | null;
  resolution_notes?: string | null;
  resolution_outcome?: string | null;
  ai_analyzed_at: string | null;
  original_ai_analysis?: AiSnapshot | null;
  status_history: StatusHistoryItem[];
  internal_notes: InternalNote[] | null;
  audit_logs: AuditLogItem[] | null;
  transcript_edits?: TranscriptEditItem[] | null;
  email_logs?: EmailLogItem[] | null;
  customer_complaints?: ComplaintSummary[] | null;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface ComplaintQueryParams {
  page?: number;
  page_size?: number;
  q?: string;
  product?: string;
  category?: string;
  priority?: ComplaintPriority | "";
  sentiment?: ComplaintSentiment | "";
  language?: string;
  status?: ComplaintStatus | "";
  processing_state?: ProcessingState | "";
  assigned_agent_id?: string;
  needs_human_review?: boolean | "";
  date_from?: string;
  date_to?: string;
  sort_by?: "created_at" | "priority" | "product" | "status";
  sort_dir?: "asc" | "desc";
}

export interface ProcessingStatusResponse {
  complaint_id: string;
  processing_state: ProcessingState;
  processing_error: string | null;
  complaint_status: ComplaintStatus;
  ai_analyzed_at: string | null;
}

export interface ComplaintTranslationResponse {
  complaint_id: string;
  source_language: string | null;
  target_language: string;
  translated_transcript: string | null;
  translated_summary: string | null;
}

export interface CustomerDashboardStats {
  total_complaints: number;
  pending_complaints: number;
  in_progress_complaints: number;
  resolved_complaints: number;
  processing_in_flight: number;
  processing_failed: number;
  recent_complaints: ComplaintSummary[];
}

export interface TimeSeriesPoint {
  date: string;
  count: number;
}

export interface CategoryCount {
  category: string;
  count: number;
}

export interface PriorityCount {
  priority: string;
  count: number;
}

export interface StatusCount {
  status: string;
  count: number;
}

export interface ProductCount {
  product: string;
  count: number;
}

export interface SentimentCount {
  sentiment: string;
  count: number;
}

export interface SentimentTrendPoint {
  date: string;
  positive: number;
  neutral: number;
  negative: number;
}

export interface LanguageCount {
  language: string;
  count: number;
}

export interface ThemeCount {
  theme: string;
  count: number;
}

export interface RecentActivityItem {
  complaint_id: string;
  previous_status: string | null;
  new_status: string;
  changed_by_name: string;
  note: string | null;
  product: string | null;
  created_at: string;
}

export interface DashboardStats {
  total_complaints: number;
  open_complaints?: number;
  new_complaints_today: number;
  pending_complaints: number;
  in_progress_complaints: number;
  resolved_complaints: number;
  urgent_and_high_complaints: number;
  needs_human_review_complaints: number;
  failed_processing_complaints: number;
  overdue_complaints: number;
  avg_resolution_hours: number | null;
  avg_sentiment_score?: number | null;
  complaints_over_time: TimeSeriesPoint[];
  sentiment_over_time?: SentimentTrendPoint[];
  by_category: CategoryCount[];
  by_priority: PriorityCount[];
  by_sentiment?: SentimentCount[];
  by_status: StatusCount[];
  by_product: ProductCount[];
  by_language?: LanguageCount[];
  top_themes?: ThemeCount[];
  recent_activity: RecentActivityItem[];
  recent_submissions: ComplaintSummary[];
  recent_failures: ComplaintSummary[];
}

export interface AdminUser extends User {
  complaint_count: number;
  assigned_count: number;
}

export interface AgentWorkload {
  id: string;
  name: string;
  email: string;
  is_active: boolean;
  assigned_count: number;
  pending_count: number;
  in_progress_count: number;
  overdue_count: number;
  resolved_count: number;
}

export interface AdminSettings {
  categories: string[];
  urgent_keywords: string[];
  sla_urgent_hours: number;
  sla_high_hours: number;
  sla_medium_hours: number;
  sla_low_hours: number;
  max_audio_size_bytes: number;
  human_review_confidence_threshold: number;
  notify_on_new_complaint: boolean;
  notify_on_urgent: boolean;
  notify_on_ai_failure: boolean;
  notify_on_human_review: boolean;
  notify_on_sla_breach: boolean;
  stt_provider: string;
  llm_provider: string;
  ai_credentials_configured: boolean;
  smtp_configured: boolean;
  smtp_protocol?: string;
  google_oauth_configured: boolean;
  updated_at: string | null;
}

export interface AdminSettingsUpdatePayload {
  categories: string[];
  urgent_keywords: string[];
  sla_urgent_hours: number;
  sla_high_hours: number;
  sla_medium_hours: number;
  sla_low_hours: number;
  max_audio_size_bytes: number;
  human_review_confidence_threshold: number;
  notify_on_new_complaint: boolean;
  notify_on_urgent: boolean;
  notify_on_ai_failure: boolean;
  notify_on_human_review: boolean;
  notify_on_sla_breach: boolean;
}
