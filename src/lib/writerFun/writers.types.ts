import type { FileRow, MessageRow } from "@/lib/assignments.functions";

export const WRITER_STATUSES = ["active", "disabled"] as const;
export type WriterStatus = (typeof WRITER_STATUSES)[number];
export const ASSESSMENT_TYPES = ["dissertation", "ppt", "poster", "other"] as const;
export type AssessmentType = (typeof ASSESSMENT_TYPES)[number];

export interface WriterRow {
  id: string;
  writer_code: string;
  name: string;
  email: string;
  status: WriterStatus;
  created_at: string;
  updated_at: string;
  assignment_count: number;
}

export interface WriterDetail extends WriterRow {
  portalToken: string | null;
  assignments: WriterAssignmentSummary[];
}

export interface WriterAssignmentSummary {
  id: string;
  title: string;
  status: string;
  priority: string;
  deadline: string | null;
  created_at: string;
  assigned_at?: string;
  word_count?: number | null;
  assessment_type?: AssessmentType;
  client_name?: string | null;
  admin_unread_count: number;
  client_unread_count: number;
  unread_count: number;
}

export interface WriterOption {
  id: string;
  writer_code: string;
  name: string;
  email: string;
}

export interface WriterFileAccessItem extends FileRow {
  assigned_to_writer: boolean;
}

export interface AssignmentWriterAccess {
  assignment_id: string;
  assigned_writer_id: string | null;
  assigned_writer_name: string | null;
  priority: string;
  word_count: number | null;
  assessment_type: AssessmentType;
  writers: WriterOption[];
  files: WriterFileAccessItem[];
}

export interface WriterChatAttachment {
  id: string;
  file_name: string;
  file_size: number;
  mime_type: string | null;
}

export interface WriterChatMessage extends MessageRow {
  attachment: WriterChatAttachment | null;
  attachments: WriterChatAttachment[];
}

export interface WriterPortalHome {
  writer: Pick<WriterRow, "id" | "writer_code" | "name" | "email" | "status">;
  locked: boolean;
  assignments: WriterAssignmentSummary[];
}

export interface WriterPortalAssignment {
  writer: Pick<WriterRow, "id" | "writer_code" | "name" | "email" | "status">;
  assignment: {
    id: string;
    title: string;
    description: string | null;
    deadline: string | null;
    status: string;
    priority: string;
    word_count: number | null;
    assessment_type: AssessmentType;
    updated_at: string;
    client_name: string | null;
  };
  messages: WriterChatMessage[];
  // Admin-approved files and visible Client Requirements attachments.
  files: FileRow[];
  // Files uploaded by the writer.
  submissions: FileRow[];
}

export interface WriterDashboardStats {
  total: number;
  pending: number;
  inProgress: number;
  toBeContinued: number;
  completed: number;
}

export interface WriterDashboardAssignment {
  id: string;
  title: string;
  status: string;
  priority: string;
  deadline: string | null;
  created_at: string;
  word_count: number | null;
  assessment_type: AssessmentType;
  client_name: string | null;
}

export interface WordCountAssignmentItem {
  id: string;
  title: string;
  clientName: string | null;
  wordCount: number;
  assessmentType: AssessmentType;
  status: string;
  assignedAt: string;
  isCurrent: boolean;
  reportedWords?: number;
  verifiedWords?: number;
}

export interface WriterSubmissionWordCountItem {
  fileId: string;
  assignmentId: string;
  assignmentTitle: string;
  fileName: string;
  submissionType: "draft" | "revision" | "final";
  reportedWords: number;
  verifiedWords: number | null;
  countsTowardCompletedTotal: boolean;
  uploadedAt: string;
  verifiedAt: string | null;
}

export interface WriterReportedWordCountItem {
  fileId: string;
  assignmentId: string;
  assignmentTitle: string;
  clientName: string | null;
  fileName: string;
  submissionType: "draft" | "revision" | "final";
  reportedWords: number | null;
  verifiedWords: number | null;
  countsTowardCompletedTotal: boolean;
  uploadedAt: string;
  verifiedAt: string | null;
  canEdit: boolean;
}

export interface WriterReportedWordCountData {
  writer: Pick<WriterRow, "id" | "writer_code" | "name" | "email" | "status">;
  files: WriterReportedWordCountItem[];
  summary: {
    fileCount: number;
    reportedWords: number;
    verifiedWords: number;
    pendingCount: number;
  };
}

export interface WordCountTypeBreakdown {
  dissertation: number;
  ppt: number;
  poster: number;
  other: number;
}

export type MonthlyProgressStatus = "planned" | "ongoing" | "completed" | "delayed";

export interface MonthlyProgressDetail {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  assessmentType: AssessmentType;
  section: string;
  month: string;
  words: number;
  status: MonthlyProgressStatus;
  canAccessAssignment: boolean;
}

export interface WriterWordCountSummary {
  writerId: string;
  writerCode: string;
  writerName: string;
  assignedWords: number;
  completedWords: number;
  monthlyTrackedWords: number;
  assessmentCount: number;
  completedCount: number;
  breakdown: WordCountTypeBreakdown;
  completedWordsByType: WordCountTypeBreakdown;
  assignments: WordCountAssignmentItem[];
  monthlyProgress: MonthlyProgressDetail[];
}

export interface AdminWordCountReport {
  month: string;
  totalWords: number;
  completedWords: number;
  monthlyTrackedWords: number;
  totalAssessments: number;
  writers: WriterWordCountSummary[];
}

export interface WriterWordCountReport {
  month: string;
  writer: Pick<WriterRow, "id" | "writer_code" | "name" | "email" | "status">;
  assignedWords: number;
  completedWords: number;
  monthlyTrackedWords: number;
  inProgressWords: number;
  assessmentCount: number;
  breakdown: WordCountTypeBreakdown;
  assignments: WordCountAssignmentItem[];
  monthlyProgress: MonthlyProgressDetail[];
  submissions: WriterSubmissionWordCountItem[];
}

export interface WriterDashboardData {
  writer: Pick<WriterRow, "id" | "writer_code" | "name" | "email" | "status">;
  locked: boolean;
  stats: WriterDashboardStats;
  recentAssignments: WriterDashboardAssignment[];
}
