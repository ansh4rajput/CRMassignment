import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { CURRENCIES, type CurrencyCode } from "@/lib/format";

const uuidSchema = z.string().uuid();
const commissionRateSchema = z.number().min(0).max(100);
const currencySchema = z.enum(
  CURRENCIES.map((currency) => currency.code) as [CurrencyCode, ...CurrencyCode[]],
);

const partnerIdSchema = z.object({ partnerId: uuidSchema });
const partnerClientSchema = z.object({
  partnerId: uuidSchema,
  clientId: uuidSchema,
});
const partnerAssignmentSchema = z.object({
  partnerId: uuidSchema,
  assignmentId: uuidSchema,
});

async function serverDeps() {
  const [{ requireStaffUser }, repository] = await Promise.all([
    import("@/lib/auth-middleware.server"),
    import("./partner-admin.repository.server"),
  ]);
  return { requireStaffUser, repository };
}

export const listCommissionPartners = createServerFn({ method: "GET" }).handler(async () => {
  const { requireStaffUser, repository } = await serverDeps();
  await requireStaffUser();
  return repository.findCommissionPartners();
});

export const getCommissionPartnerDetails = createServerFn({ method: "GET" })
  .validator(partnerIdSchema)
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await serverDeps();
    await requireStaffUser();
    return repository.findCommissionPartnerDetails(data.partnerId);
  });

export const getCommissionPartnerClientAssignments = createServerFn({ method: "GET" })
  .validator(partnerClientSchema)
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await serverDeps();
    await requireStaffUser();
    return repository.findCommissionPartnerClientAssignments(data.partnerId, data.clientId);
  });

export const createCommissionPartner = createServerFn({ method: "POST" })
  .validator(
    z.object({
      name: z.string().trim().min(1).max(120),
      email: z.string().trim().email().max(200).nullable(),
      phone: z.string().trim().max(50).nullable(),
      clientIds: z.array(uuidSchema).max(500).default([]),
      commissionRate: commissionRateSchema,
    }),
  )
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await serverDeps();
    await requireStaffUser();
    return repository.createCommissionPartner(data);
  });

export const updateCommissionPartnerAccess = createServerFn({ method: "POST" })
  .validator(
    z.object({
      partnerId: uuidSchema,
      isActive: z.boolean(),
      // Keep this temporarily so your current partners.index.tsx keeps working.
      clientIds: z.array(uuidSchema).max(500).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await serverDeps();
    await requireStaffUser();
    return repository.updateCommissionPartnerAccess(data.partnerId, data.isActive);
  });

export const updateCommissionPartnerAssignmentRate = createServerFn({ method: "POST" })
  .validator(
    partnerAssignmentSchema.extend({
      commissionRate: commissionRateSchema,
    }),
  )
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await serverDeps();
    await requireStaffUser();
    return repository.updateCommissionPartnerAssignmentRate(
      data.partnerId,
      data.assignmentId,
      data.commissionRate,
    );
  });

export const removeCommissionPartnerAssignment = createServerFn({ method: "POST" })
  .validator(partnerAssignmentSchema)
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await serverDeps();
    await requireStaffUser();
    return repository.removeCommissionPartnerAssignment(data.partnerId, data.assignmentId);
  });

export const removeCommissionPartnerClient = createServerFn({ method: "POST" })
  .validator(partnerClientSchema)
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await serverDeps();
    await requireStaffUser();
    return repository.removeCommissionPartnerClient(data.partnerId, data.clientId);
  });

export const recordCommissionPartnerPayout = createServerFn({ method: "POST" })
  .validator(
    z.object({
      partnerId: uuidSchema,
      amount: z.number().positive().max(999_999_999_999),
      currency: currencySchema,
      status: z.enum(["scheduled", "paid"]),
      scheduledFor: z.string().date().nullable(),
      reference: z.string().trim().max(200).nullable(),
      note: z.string().trim().max(500).nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await serverDeps();
    await requireStaffUser();
    return repository.recordCommissionPartnerPayout(data);
  });

export type {
  CommissionPartnerAdminListResult,
  CommissionPartnerAdminRow,
  CommissionPartnerAssignmentRow,
  CommissionPartnerClientAssignmentsResult,
  CommissionPartnerClientSummary,
  CommissionPartnerDetails,
} from "./partner-admin.types";
