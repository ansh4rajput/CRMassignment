import type { CurrencyCode } from "@/lib/format";

export interface CommissionPartnerAdminRow {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  code: string;
  defaultCommissionRate: number;
  token: string;
  isActive: boolean;
  createdAt: string;
  clientIds: string[];
  unreadMessages: number;
}

export interface CommissionPartnerAdminListResult {
  partners: CommissionPartnerAdminRow[];
  /** Only clients that are not assigned to any Commission Partner. */
  clients: Array<{ id: string; name: string }>;
}

export interface CommissionPartnerClientSummary {
  id: string;
  name: string;
  assignedAt: string;
  assignmentCount: number;
}

export interface CommissionPartnerDetails {
  partner: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    code: string;
    defaultCommissionRate: number;
    isActive: boolean;
  };
  clients: CommissionPartnerClientSummary[];
}

export interface CommissionPartnerAssignmentRow {
  id: string;
  title: string;
  price: number | null;
  currency: CurrencyCode;
  status: string;
  commissionRate: number;
  createdAt: string;
}

export interface CommissionPartnerClientAssignmentsResult {
  client: { id: string; name: string };
  assignments: CommissionPartnerAssignmentRow[];
}

export interface CreateCommissionPartnerInput {
  name: string;
  email: string | null;
  phone: string | null;
  clientIds: string[];
  commissionRate: number;
}

export interface RecordCommissionPartnerPayoutInput {
  partnerId: string;
  amount: number;
  currency: CurrencyCode;
  status: "scheduled" | "paid";
  scheduledFor: string | null;
  reference: string | null;
  note: string | null;
}
