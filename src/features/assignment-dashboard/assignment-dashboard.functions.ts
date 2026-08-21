import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { assignmentDashboardRequestSchema } from "./assignment-dashboard.filters";

async function serverDeps() {
  const [{ requireStaffUser }, repository] = await Promise.all([
    import("@/lib/auth-middleware.server"),
    import("./assignment-dashboard.repository.server"),
  ]);
  return { requireStaffUser, repository };
}

export const getAssignmentDashboard = createServerFn({ method: "GET" })
  .validator(assignmentDashboardRequestSchema)
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await serverDeps();
    await requireStaffUser();
    return repository.findAssignmentDashboard(data);
  });

export const getDueTodayStats = createServerFn({ method: "GET" })
  .validator(z.object({ timezoneOffsetMinutes: z.number().int().min(-840).max(840) }))
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await serverDeps();
    await requireStaffUser();
    return repository.findDueTodayStats(data.timezoneOffsetMinutes);
  });

export const getOverdueStats = createServerFn({ method: "GET" })
  .validator(z.object({ timezoneOffsetMinutes: z.number().int().min(-840).max(840) }))
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await serverDeps();
    await requireStaffUser();
    return repository.findOverdueStats(data.timezoneOffsetMinutes);
  });

export const getAssignmentFilterOptions = createServerFn({ method: "GET" }).handler(async () => {
  const { requireStaffUser, repository } = await serverDeps();
  await requireStaffUser();
  return repository.findAssignmentFilterOptions();
});

export const getAssignmentsExport = createServerFn({ method: "GET" }).handler(async () => {
  const { requireStaffUser, repository } = await serverDeps();
  await requireStaffUser();
  const rows = await repository.findAllAssignmentsForExport();

  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Assignments");
  sheet.columns = [
    { header: "Title", key: "title", width: 32 },
    { header: "Client", key: "client", width: 22 },
    { header: "Writer Code", key: "writerCode", width: 14 },
    { header: "Writer Name", key: "writerName", width: 22 },
    { header: "Status", key: "status", width: 14 },
    { header: "Priority", key: "priority", width: 12 },
    { header: "Deadline", key: "deadline", width: 16 },
    { header: "Created At", key: "createdAt", width: 16 },
    { header: "Updated At", key: "updatedAt", width: 16 },
    { header: "Files", key: "fileCount", width: 8 },
    { header: "Assigned Word Count", key: "assignedWordCount", width: 18 },
    { header: "Verify Word Count", key: "verifiedWordCount", width: 16 },
    { header: "Price", key: "price", width: 12 },
    { header: "Paid", key: "paidAmount", width: 12 },
    { header: "Remaining Due", key: "remainingDue", width: 14 },
  ];
  for (const row of rows) {
    sheet.addRow({
      title: row.title,
      client: row.client.name,
      writerCode: row.writer?.writerCode ?? "",
      writerName: row.writer?.name ?? "",
      status: row.status,
      priority: row.priority,
      deadline: row.deadline ? row.deadline.slice(0, 10) : "",
      createdAt: row.createdAt.slice(0, 10),
      updatedAt: row.updatedAt.slice(0, 10),
      fileCount: row.fileCount,
      assignedWordCount: row.assignedWordCount ?? "",
      verifiedWordCount: row.verifiedWordCount ?? "",
      price: row.price ?? "",
      paidAmount: row.paidAmount,
      remainingDue: row.remainingDue ?? "",
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return { base64: Buffer.from(buffer).toString("base64"), rowCount: rows.length };
});
