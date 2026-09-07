import type { ReactNode } from "react";
import { formatPrice, type CurrencyCode } from "@/lib/format";
import { cn } from "@/lib/utils";

export function PartnerPageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  );
}

export function MoneyList({
  values,
  empty = "—",
}: {
  values: Array<{ currency: CurrencyCode; amount: number }>;
  empty?: string;
}) {
  if (values.length === 0) return <span>{empty}</span>;
  return (
    <span className="flex flex-col gap-0.5">
      {values.map((value) => (
        <span key={value.currency}>{formatPrice(value.amount, value.currency)}</span>
      ))}
    </span>
  );
}

export function PartnerMetricCard({
  label,
  children,
  icon,
  tone = "purple",
  hint,
}: {
  label: string;
  children: ReactNode;
  icon: ReactNode;
  tone?: "purple" | "gold" | "green" | "black";
  hint?: string;
}) {
  const tones = {
    purple: "border-violet-200 bg-gradient-to-br from-white to-violet-50 text-violet-700",
    gold: "border-amber-200 bg-gradient-to-br from-white to-amber-50 text-amber-700",
    green: "border-emerald-200 bg-gradient-to-br from-white to-emerald-50 text-emerald-700",
    black: "border-zinc-300 bg-gradient-to-br from-white to-zinc-50 text-zinc-800",
  };
  return (
    <div className={cn("rounded-2xl border p-4 shadow-sm", tones[tone])}>
      <div className="flex items-start justify-between gap-3">
        <div className="text-xs font-medium text-muted-foreground">{label}</div>
        <div className="grid size-9 place-items-center rounded-xl bg-current/10">{icon}</div>
      </div>
      <div className="mt-2 text-xl font-bold text-foreground">{children}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

export function PartnerStatus({ status }: { status: string }) {
  const label =
    (
      {
        pending: "Open",
        in_progress: "In Progress",
        draft_ready: "In Checking",
        revision: "Revision",
        completed: "Delivered",
        cancelled: "Cancelled",
        scheduled: "Scheduled",
        paid: "Paid",
      } as Record<string, string>
    )[status] ?? status.replaceAll("_", " ");
  const style =
    status === "completed" || status === "delivered" || status === "paid"
      ? "bg-emerald-100 text-emerald-700"
      : status === "scheduled" || status === "draft_ready" || status === "revision"
        ? "bg-amber-100 text-amber-800"
        : status === "cancelled"
          ? "bg-rose-100 text-rose-700"
          : "bg-violet-100 text-violet-700";
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize",
        style,
      )}
    >
      {label}
    </span>
  );
}

export function PartnerEmpty({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-48 place-items-center rounded-2xl border border-dashed bg-white p-8 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}
