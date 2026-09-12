import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { DEFAULT_CURRENCY, formatPrice, type CurrencyCode } from "@/lib/format";

const paymentDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const moneySchema = z.number().positive().max(10_000_000);

export type PaymentScheduleTimingStatus = "overdue" | "due_today" | "upcoming";
export type PaymentSchedulePaymentStatus = "unpaid" | "partial";

export interface UpcomingPaymentItem {
    scheduleId: string;
    assignmentId: string;
    title: string;
    clientName: string;
    assignmentStatus: string;
    currency: CurrencyCode;
    dueDate: string;
    amount: number;
    receivedAmount: number;
    remaining: number;
    note: string | null;
    timingStatus: PaymentScheduleTimingStatus;
    paymentStatus: PaymentSchedulePaymentStatus;
}

export interface UpcomingPaymentsDashboard {
    items: UpcomingPaymentItem[];
    currencyTotals: Array<{
        currency: CurrencyCode;
        amount: number;
        payments: number;
    }>;
    overdueCount: number;
    dueTodayCount: number;
    partialCount: number;
}

export interface PaymentScheduleAssignmentOption {
    assignmentId: string;
    title: string;
    clientName: string;
    currency: CurrencyCode;
    price: number;
    paidAmount: number;
    outstanding: number;
    scheduledRemaining: number;
    availableToSchedule: number;
}

function localDateKey(timezoneOffsetMinutes: number) {
    const local = new Date(Date.now() - timezoneOffsetMinutes * 60_000);
    return local.toISOString().slice(0, 10);
}

function asMoney(value: unknown) {
    return Number(value ?? 0);
}

async function paymentTotalsByAssignment(
    supabase: SupabaseClient,
    assignmentIds: string[],
) {
    const totals = new Map<string, number>();
    if (assignmentIds.length === 0) return totals;

    const { data, error } = await supabase
        .from("payments")
        .select("assignment_id, amount")
        .in("assignment_id", [...new Set(assignmentIds)]);

    if (error) throw error;

    for (const payment of data ?? []) {
        totals.set(
            payment.assignment_id,
            (totals.get(payment.assignment_id) ?? 0) + asMoney(payment.amount),
        );
    }

    return totals;
}

async function paymentsByScheduleItem(
    supabase: SupabaseClient,
    scheduleIds: string[],
) {
    const totals = new Map<string, number>();
    if (scheduleIds.length === 0) return totals;

    const { data, error } = await supabase
        .from("payments")
        .select("payment_schedule_item_id, amount")
        .in("payment_schedule_item_id", [...new Set(scheduleIds)]);

    if (error) throw error;

    for (const payment of data ?? []) {
        if (!payment.payment_schedule_item_id) continue;

        totals.set(
            payment.payment_schedule_item_id,
            (totals.get(payment.payment_schedule_item_id) ?? 0) + asMoney(payment.amount),
        );
    }

    return totals;
}

async function activeScheduleRemainingForAssignment(
    supabase: SupabaseClient,
    assignmentId: string,
    excludeScheduleId?: string,
) {
    let query = supabase
        .from("payment_schedule_items")
        .select("id, amount")
        .eq("assignment_id", assignmentId)
        .is("cancelled_at", null);

    if (excludeScheduleId) query = query.neq("id", excludeScheduleId);

    const { data: rows, error } = await query;
    if (error) throw error;

    const ids = (rows ?? []).map((row) => row.id);
    const paid = await paymentsByScheduleItem(supabase, ids);

    return (rows ?? []).reduce(
        (sum, row) => sum + Math.max(asMoney(row.amount) - (paid.get(row.id) ?? 0), 0),
        0,
    );
}

async function assignmentPaymentContext(
    supabase: SupabaseClient,
    assignmentId: string,
) {
    const { data: assignment, error: assignmentError } = await supabase
        .from("assignments")
        .select("id, client_id, title, status, price, currency")
        .eq("id", assignmentId)
        .maybeSingle();

    if (assignmentError) throw assignmentError;
    if (!assignment) throw new Error("Assignment not found");
    if (assignment.status === "cancelled") throw new Error("Cancelled assignments cannot be scheduled");

    const { data: client, error: clientError } = await supabase
        .from("clients")
        .select("id, name, email")
        .eq("id", assignment.client_id)
        .maybeSingle();

    if (clientError) throw clientError;

    return {
        assignment,
        client,
    };
}

async function ensureSchedulingCapacity(
    supabase: SupabaseClient,
    assignmentId: string,
    requestedRemaining: number,
    excludeScheduleId?: string,
) {
    const { assignment } = await assignmentPaymentContext(supabase, assignmentId);

    if (assignment.price == null) {
        throw new Error("Set the assignment total price before scheduling a payment");
    }

    const paidTotals = await paymentTotalsByAssignment(supabase, [assignmentId]);
    const outstanding = Math.max(
        asMoney(assignment.price) - (paidTotals.get(assignmentId) ?? 0),
        0,
    );

    if (outstanding <= 0) {
        throw new Error("This assignment is already fully paid");
    }

    const alreadyScheduled = await activeScheduleRemainingForAssignment(
        supabase,
        assignmentId,
        excludeScheduleId,
    );

    const available = Math.max(outstanding - alreadyScheduled, 0);

    if (requestedRemaining > available + 0.0001) {
        throw new Error(
            `Only ${formatPrice(available, (assignment.currency ?? DEFAULT_CURRENCY) as CurrencyCode)} remains available to schedule`,
        );
    }

    return {
        assignment,
        outstanding,
        alreadyScheduled,
        available,
    };
}

export const getAdminUpcomingPayments = createServerFn({ method: "GET" })
    .validator(
        z.object({
            timezoneOffsetMinutes: z.number().int().min(-840).max(840),
        }),
    )
    .handler(async ({ data }): Promise<UpcomingPaymentsDashboard> => {
        const [{ supabase }, { requireStaffUser }] = await Promise.all([
            import("@/lib/supabase.server"),
            import("@/lib/auth-middleware.server"),
        ]);
        await requireStaffUser();

        const { data: schedules, error: scheduleError } = await supabase
            .from("payment_schedule_items")
            .select("id, assignment_id, amount, due_date, note, created_at, updated_at")
            .is("cancelled_at", null)
            .order("due_date", { ascending: true })
            .order("created_at", { ascending: true });

        if (scheduleError) throw scheduleError;

        const rows = schedules ?? [];
        if (rows.length === 0) {
            return {
                items: [],
                currencyTotals: [],
                overdueCount: 0,
                dueTodayCount: 0,
                partialCount: 0,
            };
        }

        const assignmentIds = [...new Set(rows.map((row) => row.assignment_id))];

        const [{ data: assignments, error: assignmentError }, paidBySchedule] = await Promise.all([
            supabase
                .from("assignments")
                .select("id, client_id, title, status, price, currency")
                .in("id", assignmentIds)
                .neq("status", "cancelled"),
            paymentsByScheduleItem(
                supabase,
                rows.map((row) => row.id),
            ),
        ]);

        if (assignmentError) throw assignmentError;

        const assignmentMap = new Map((assignments ?? []).map((assignment) => [assignment.id, assignment]));
        const clientIds = [
            ...new Set((assignments ?? []).map((assignment) => assignment.client_id)),
        ];

        const { data: clients, error: clientError } =
            clientIds.length > 0
                ? await supabase.from("clients").select("id, name").in("id", clientIds)
                : { data: [], error: null };

        if (clientError) throw clientError;

        const clientMap = new Map((clients ?? []).map((client) => [client.id, client.name]));
        const today = localDateKey(data.timezoneOffsetMinutes);

        const items: UpcomingPaymentItem[] = rows.flatMap((row) => {
            const assignment = assignmentMap.get(row.assignment_id);
            if (!assignment || assignment.price == null) return [];

            const amount = asMoney(row.amount);
            const receivedAmount = paidBySchedule.get(row.id) ?? 0;
            const remaining = Math.max(amount - receivedAmount, 0);

            if (remaining <= 0) return [];

            const timingStatus: PaymentScheduleTimingStatus =
                row.due_date < today ? "overdue" : row.due_date === today ? "due_today" : "upcoming";

            return [
                {
                    scheduleId: row.id,
                    assignmentId: assignment.id,
                    title: assignment.title,
                    clientName: clientMap.get(assignment.client_id) ?? "Unknown client",
                    assignmentStatus: assignment.status,
                    currency: (assignment.currency ?? DEFAULT_CURRENCY) as CurrencyCode,
                    dueDate: row.due_date,
                    amount,
                    receivedAmount,
                    remaining,
                    note: row.note,
                    timingStatus,
                    paymentStatus: receivedAmount > 0 ? "partial" : "unpaid",
                },
            ];
        });

        const timingRank: Record<PaymentScheduleTimingStatus, number> = {
            overdue: 0,
            due_today: 1,
            upcoming: 2,
        };

        items.sort(
            (a, b) =>
                timingRank[a.timingStatus] - timingRank[b.timingStatus] ||
                a.dueDate.localeCompare(b.dueDate) ||
                b.remaining - a.remaining ||
                a.title.localeCompare(b.title),
        );

        const totals = new Map<CurrencyCode, { amount: number; payments: number }>();

        for (const item of items) {
            const current = totals.get(item.currency) ?? { amount: 0, payments: 0 };
            current.amount += item.remaining;
            current.payments += 1;
            totals.set(item.currency, current);
        }

        return {
            items,
            currencyTotals: [...totals.entries()]
                .map(([currency, total]) => ({ currency, ...total }))
                .sort((a, b) => a.currency.localeCompare(b.currency)),
            overdueCount: items.filter((item) => item.timingStatus === "overdue").length,
            dueTodayCount: items.filter((item) => item.timingStatus === "due_today").length,
            partialCount: items.filter((item) => item.paymentStatus === "partial").length,
        };
    });

export const getPaymentScheduleAssignments = createServerFn({ method: "GET" }).handler(
    async (): Promise<PaymentScheduleAssignmentOption[]> => {
        const [{ supabase }, { requireStaffUser }] = await Promise.all([
            import("@/lib/supabase.server"),
            import("@/lib/auth-middleware.server"),
        ]);
        await requireStaffUser();

        const { data: assignments, error } = await supabase
            .from("assignments")
            .select("id, client_id, title, status, price, currency")
            .neq("status", "cancelled")
            .not("price", "is", null)
            .order("created_at", { ascending: false });

        if (error) throw error;

        const rows = assignments ?? [];
        const assignmentIds = rows.map((assignment) => assignment.id);
        const clientIds = [...new Set(rows.map((assignment) => assignment.client_id))];

        const [paidTotals, clientsResult, scheduleResult] = await Promise.all([
            paymentTotalsByAssignment(supabase, assignmentIds),
            clientIds.length
                ? supabase.from("clients").select("id, name").in("id", clientIds)
                : Promise.resolve({ data: [], error: null }),
            assignmentIds.length
                ? supabase
                    .from("payment_schedule_items")
                    .select("id, assignment_id, amount")
                    .in("assignment_id", assignmentIds)
                    .is("cancelled_at", null)
                : Promise.resolve({ data: [], error: null }),
        ]);

        if (clientsResult.error) throw clientsResult.error;
        if (scheduleResult.error) throw scheduleResult.error;

        const scheduleRows = scheduleResult.data ?? [];
        const paidBySchedule = await paymentsByScheduleItem(
            supabase,
            scheduleRows.map((row) => row.id),
        );

        const scheduledMap = new Map<string, number>();

        for (const schedule of scheduleRows) {
            const remaining = Math.max(
                asMoney(schedule.amount) - (paidBySchedule.get(schedule.id) ?? 0),
                0,
            );

            scheduledMap.set(
                schedule.assignment_id,
                (scheduledMap.get(schedule.assignment_id) ?? 0) + remaining,
            );
        }

        const clientMap = new Map(
            (clientsResult.data ?? []).map((client) => [client.id, client.name]),
        );

        return rows
            .flatMap((assignment) => {
                if (assignment.price == null) return [];

                const price = asMoney(assignment.price);
                const paidAmount = paidTotals.get(assignment.id) ?? 0;
                const outstanding = Math.max(price - paidAmount, 0);
                const scheduledRemaining = scheduledMap.get(assignment.id) ?? 0;
                const availableToSchedule = Math.max(outstanding - scheduledRemaining, 0);

                if (outstanding <= 0) return [];

                return [
                    {
                        assignmentId: assignment.id,
                        title: assignment.title,
                        clientName: clientMap.get(assignment.client_id) ?? "Unknown client",
                        currency: (assignment.currency ?? DEFAULT_CURRENCY) as CurrencyCode,
                        price,
                        paidAmount,
                        outstanding,
                        scheduledRemaining,
                        availableToSchedule,
                    },
                ];
            })
            .sort(
                (a, b) =>
                    b.availableToSchedule - a.availableToSchedule ||
                    a.clientName.localeCompare(b.clientName) ||
                    a.title.localeCompare(b.title),
            );
    },
);

export const createPaymentScheduleItem = createServerFn({ method: "POST" })
    .validator(
        z.object({
            assignmentId: z.string().uuid(),
            amount: moneySchema,
            dueDate: paymentDateSchema,
            note: z.string().trim().max(500).nullable(),
        }),
    )
    .handler(async ({ data }) => {
        const [{ supabase }, { requireStaffUser }] = await Promise.all([
            import("@/lib/supabase.server"),
            import("@/lib/auth-middleware.server"),
        ]);
        const staff = await requireStaffUser();

        const { assignment } = await ensureSchedulingCapacity(
            supabase,
            data.assignmentId,
            data.amount,
        );

        const { data: created, error } = await supabase
            .from("payment_schedule_items")
            .insert({
                assignment_id: data.assignmentId,
                amount: data.amount,
                due_date: data.dueDate,
                note: data.note,
                created_by_staff_id: staff.id,
            })
            .select("id")
            .single();

        if (error) throw error;

        await supabase.from("timeline_events").insert({
            assignment_id: data.assignmentId,
            event_type: "payment_scheduled",
            description: `${staff.name} scheduled ${formatPrice(
                data.amount,
                (assignment.currency ?? DEFAULT_CURRENCY) as CurrencyCode,
            )} for ${data.dueDate}`,
            actor_type: "staff",
            actor_name: staff.name,
            visibility: "internal",
        });

        return { ok: true, id: created.id };
    });

export const updatePaymentScheduleItem = createServerFn({ method: "POST" })
    .validator(
        z.object({
            scheduleId: z.string().uuid(),
            amount: moneySchema,
            dueDate: paymentDateSchema,
            note: z.string().trim().max(500).nullable(),
        }),
    )
    .handler(async ({ data }) => {
        const [{ supabase }, { requireStaffUser }] = await Promise.all([
            import("@/lib/supabase.server"),
            import("@/lib/auth-middleware.server"),
        ]);
        const staff = await requireStaffUser();

        const { data: current, error: currentError } = await supabase
            .from("payment_schedule_items")
            .select("id, assignment_id, amount, cancelled_at")
            .eq("id", data.scheduleId)
            .maybeSingle();

        if (currentError) throw currentError;
        if (!current || current.cancelled_at) throw new Error("Scheduled payment not found");

        const paidMap = await paymentsByScheduleItem(supabase, [current.id]);
        const received = paidMap.get(current.id) ?? 0;

        if (data.amount + 0.0001 < received) {
            throw new Error(
                `Scheduled amount cannot be below the ${formatPrice(received)} already received against it`,
            );
        }

        const requestedRemaining = Math.max(data.amount - received, 0);

        const { assignment } = await ensureSchedulingCapacity(
            supabase,
            current.assignment_id,
            requestedRemaining,
            current.id,
        );

        const { error } = await supabase
            .from("payment_schedule_items")
            .update({
                amount: data.amount,
                due_date: data.dueDate,
                note: data.note,
                updated_at: new Date().toISOString(),
            })
            .eq("id", current.id)
            .is("cancelled_at", null);

        if (error) throw error;

        await supabase.from("timeline_events").insert({
            assignment_id: current.assignment_id,
            event_type: "payment_schedule_updated",
            description: `${staff.name} updated an expected payment to ${formatPrice(
                data.amount,
                (assignment.currency ?? DEFAULT_CURRENCY) as CurrencyCode,
            )} due ${data.dueDate}`,
            actor_type: "staff",
            actor_name: staff.name,
            visibility: "internal",
        });

        return { ok: true };
    });

export const cancelPaymentScheduleItem = createServerFn({ method: "POST" })
    .validator(
        z.object({
            scheduleId: z.string().uuid(),
        }),
    )
    .handler(async ({ data }) => {
        const [{ supabase }, { requireStaffUser }] = await Promise.all([
            import("@/lib/supabase.server"),
            import("@/lib/auth-middleware.server"),
        ]);
        const staff = await requireStaffUser();

        const { data: current, error: currentError } = await supabase
            .from("payment_schedule_items")
            .select("id, assignment_id, cancelled_at")
            .eq("id", data.scheduleId)
            .maybeSingle();

        if (currentError) throw currentError;
        if (!current) throw new Error("Scheduled payment not found");
        if (current.cancelled_at) return { ok: true };

        const { error } = await supabase
            .from("payment_schedule_items")
            .update({
                cancelled_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
            })
            .eq("id", current.id)
            .is("cancelled_at", null);

        if (error) throw error;

        await supabase.from("timeline_events").insert({
            assignment_id: current.assignment_id,
            event_type: "payment_schedule_cancelled",
            description: `${staff.name} cancelled an expected payment`,
            actor_type: "staff",
            actor_name: staff.name,
            visibility: "internal",
        });

        return { ok: true };
    });

export const recordScheduledPayment = createServerFn({ method: "POST" })
    .validator(
        z.object({
            scheduleId: z.string().uuid(),
            amount: moneySchema,
            note: z.string().trim().max(500).nullable(),
        }),
    )
    .handler(async ({ data }) => {
        const [{ supabase }, { requireStaffUser }, notifications] = await Promise.all([
            import("@/lib/supabase.server"),
            import("@/lib/auth-middleware.server"),
            import("@/lib/email-notifications.server"),
        ]);
        const staff = await requireStaffUser();

        const { data: schedule, error: scheduleError } = await supabase
            .from("payment_schedule_items")
            .select("id, assignment_id, amount, cancelled_at")
            .eq("id", data.scheduleId)
            .maybeSingle();

        if (scheduleError) throw scheduleError;
        if (!schedule || schedule.cancelled_at) throw new Error("Scheduled payment not found");

        const { assignment, client } = await assignmentPaymentContext(
            supabase,
            schedule.assignment_id,
        );

        if (assignment.price == null) throw new Error("Assignment price is not set");

        const [schedulePaidMap, assignmentPaidMap] = await Promise.all([
            paymentsByScheduleItem(supabase, [schedule.id]),
            paymentTotalsByAssignment(supabase, [assignment.id]),
        ]);

        const scheduleReceived = schedulePaidMap.get(schedule.id) ?? 0;
        const scheduleRemaining = Math.max(asMoney(schedule.amount) - scheduleReceived, 0);

        if (scheduleRemaining <= 0) throw new Error("This scheduled payment is already paid");

        if (data.amount > scheduleRemaining + 0.0001) {
            throw new Error(
                `Payment cannot exceed the ${formatPrice(
                    scheduleRemaining,
                    (assignment.currency ?? DEFAULT_CURRENCY) as CurrencyCode,
                )} remaining on this installment`,
            );
        }

        const assignmentOutstanding = Math.max(
            asMoney(assignment.price) - (assignmentPaidMap.get(assignment.id) ?? 0),
            0,
        );

        if (data.amount > assignmentOutstanding + 0.0001) {
            throw new Error(
                `Payment cannot exceed the ${formatPrice(
                    assignmentOutstanding,
                    (assignment.currency ?? DEFAULT_CURRENCY) as CurrencyCode,
                )} outstanding on this assignment`,
            );
        }

        const { error: paymentError } = await supabase.from("payments").insert({
            assignment_id: assignment.id,
            amount: data.amount,
            note: data.note,
            recorded_by: staff.name,
            payment_schedule_item_id: schedule.id,
        });

        if (paymentError) throw paymentError;

        const currency = (assignment.currency ?? DEFAULT_CURRENCY) as CurrencyCode;

        await supabase.from("timeline_events").insert({
            assignment_id: assignment.id,
            event_type: "payment_recorded",
            description: `${staff.name} recorded a scheduled payment of ${formatPrice(
                data.amount,
                currency,
            )}`,
            actor_type: "staff",
            actor_name: staff.name,
            visibility: "shared",
        });

        const emailSent = await notifications.notifyPaymentChange({
            kind: "recorded",
            assignmentId: assignment.id,
            clientName: client?.name ?? "Client",
            clientEmail: client?.email ?? null,
            assignmentTitle: assignment.title,
            amount: data.amount,
            currency,
            note: data.note,
        });

        return { ok: true, emailSent };
    });