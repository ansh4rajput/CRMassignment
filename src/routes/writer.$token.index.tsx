import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, LockKeyhole } from "lucide-react";
import { toast } from "sonner";
import {
  getWriterPortalHome,
  logoutWriterPortal,
  unlockWriterPortal,
} from "@/lib/writerFun/writer-portal.functions";

import {
  WriterDashboardCards,
  type WriterDashboardView,
} from "@/components/writers/writer-dashboard-cards";
import { WriterAssignmentSummaryDialog } from "@/components/writers/writer-assignment-summary-dialog";
import { WriterNeedsAttention } from "@/components/writers/writer-needs-attention";
import { WriterRecentAssignments } from "@/components/writers/writer-recent-assignments";
import { WriterShell } from "@/components/writers/writer-shell";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/writer/$token/")({
  ssr: false,

  head: () => ({
    meta: [
      {
        title: "Writer Dashboard — Assignment CRM",
      },
      {
        name: "robots",
        content: "noindex, nofollow",
      },
    ],
  }),

  component: WriterPortalPage,
});

function WriterPortalPage() {
  const { token } = Route.useParams();

  const getPortal = useServerFn(getWriterPortalHome);
  const unlockPortal = useServerFn(unlockWriterPortal);
  const logoutPortal = useServerFn(logoutWriterPortal);

  const [password, setPassword] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [locking, setLocking] = useState(false);

  /**
   * Controls the assignment popup opened from:
   *
   * Total Assignments
   * Open
   * In Progress
   * To be continued
   * Completed
   */
  const [dashboardView, setDashboardView] = useState<WriterDashboardView | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["writer-portal", token],

    queryFn: () =>
      getPortal({
        data: {
          token,
        },
      }),

    retry: false,

    refetchOnWindowFocus: "always",

    refetchInterval: 60_000,
  });

  /**
   * Dashboard statistics.
   *
   * Cancelled assignments are not included in the dashboard totals.
   */
  const dashboardStats = useMemo(() => {
    const assignments = data?.assignments ?? [];

    const activeAssignments = assignments.filter((assignment) => assignment.status !== "cancelled");

    return {
      total: activeAssignments.length,

      pending: activeAssignments.filter((assignment) => assignment.status === "pending").length,

      inProgress: activeAssignments.filter((assignment) =>
        ["in_progress", "draft_ready", "revision"].includes(assignment.status),
      ).length,

      toBeContinued: activeAssignments.filter(
        (assignment) => assignment.status === "to_be_continued",
      ).length,

      completed: activeAssignments.filter((assignment) => assignment.status === "completed").length,
    };
  }, [data?.assignments]);

  /**
   * Dashboard shows maximum five recent assignments.
   *
   * The server returns assignments by the time they were assigned to this Writer,
   * so a newly reassigned older assignment still appears here.
   */
  const recentAssignments = useMemo(() => {
    return (data?.assignments ?? [])
      .filter((assignment) => assignment.status !== "cancelled")
      .slice(0, 5);
  }, [data?.assignments]);

  async function handleUnlock(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!password.trim()) {
      toast.error("Please enter your access password");
      return;
    }

    setUnlocking(true);

    try {
      await unlockPortal({
        data: {
          token,
          password,
        },
      });

      setPassword("");

      await refetch();

      toast.success("Writer portal unlocked");
    } catch (unlockError) {
      toast.error(
        unlockError instanceof Error ? unlockError.message : "Unable to unlock the Writer portal",
      );
    } finally {
      setUnlocking(false);
    }
  }

  async function handleLock() {
    setLocking(true);

    try {
      await logoutPortal();

      await refetch();

      toast.success("Writer portal locked");
    } catch (lockError) {
      toast.error(
        lockError instanceof Error ? lockError.message : "Unable to lock the Writer portal",
      );
    } finally {
      setLocking(false);
    }
  }

  /**
   * Loading screen
   */
  if (isLoading) {
    return (
      <div className="grid min-h-screen place-items-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />

          <p className="text-sm text-muted-foreground">Loading Writer portal...</p>
        </div>
      </div>
    );
  }

  /**
   * Invalid / expired / disabled Writer link
   */
  if (error || !data) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
          <div className="mx-auto grid size-12 place-items-center rounded-xl bg-destructive/10 text-destructive">
            <LockKeyhole className="size-5" />
          </div>

          <h1 className="mt-5 text-xl font-semibold">Writer link unavailable</h1>

          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {error instanceof Error
              ? error.message
              : "This Writer link is invalid, expired, or disabled."}
          </p>
        </div>
      </div>
    );
  }

  /**
   * Password screen
   */
  if (data.locked) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4 py-8">
        <form
          className="w-full max-w-sm space-y-5 rounded-2xl border border-border bg-card p-6 shadow-sm"
          onSubmit={handleUnlock}
        >
          <div className="mx-auto grid size-12 place-items-center rounded-xl bg-primary text-primary-foreground">
            <LockKeyhole className="size-5" />
          </div>

          <div className="text-center">
            <div className="font-mono text-xs text-muted-foreground">{data.writer.writer_code}</div>

            <h1 className="mt-1 text-xl font-semibold">Welcome, {data.writer.name}</h1>

            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Enter the access password supplied by the administrator.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="writer-access-password">Access password</Label>

            <Input
              id="writer-access-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              autoComplete="current-password"
              required
              disabled={unlocking}
              className="h-11 rounded-xl"
            />
          </div>

          <Button
            type="submit"
            className="h-11 w-full rounded-full"
            disabled={unlocking || !password.trim()}
          >
            {unlocking && <Loader2 className="mr-2 size-4 animate-spin" />}

            {unlocking ? "Opening portal..." : "Open Writer portal"}
          </Button>
        </form>
      </div>
    );
  }

  /**
   * Writer dashboard
   */
  return (
    <WriterShell
      token={token}
      writerName={data.writer.name}
      writerCode={data.writer.writer_code}
      onLock={handleLock}
    >
      <div className="space-y-8">
        {/* Dashboard heading */}
        <div>
          <p className="text-sm font-medium text-primary">Welcome back, {data.writer.name}</p>

          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Dashboard</h1>

          <p className="mt-2 text-sm text-muted-foreground">
            View an overview of your assigned work and open your recent assignments.
          </p>

          {locking && (
            <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" />
              Locking portal...
            </div>
          )}
        </div>

        {/* Interactive statistics */}
        <WriterDashboardCards
          stats={dashboardStats}
          activeView={dashboardView}
          onSelect={setDashboardView}
        />

        {/* Needs attention */}
        <WriterNeedsAttention token={token} assignments={data.assignments} />

        {/* Recent assignments */}
        <WriterRecentAssignments token={token} assignments={recentAssignments} />
      </div>

      {/* Assignment popup opened by dashboard stat cards */}
      <WriterAssignmentSummaryDialog
        open={dashboardView !== null}
        view={dashboardView ?? "total"}
        token={token}
        assignments={data.assignments}
        onClose={() => setDashboardView(null)}
      />
    </WriterShell>
  );
}
