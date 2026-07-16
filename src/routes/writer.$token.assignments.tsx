import {
  type FormEvent,
  useMemo,
  useState,
} from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  FolderKanban,
  Loader2,
  LockKeyhole,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";

import {
  getWriterPortalHome,
  logoutWriterPortal,
  unlockWriterPortal,
} from "@/lib/writerFun/writer-portal.functions";

import { WriterAssignmentCard } from "@/components/writers/writer-assignment-card";
import { WriterShell } from "@/components/writers/writer-shell";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute(
  "/writer/$token/assignments",
)({
  ssr: false,

  head: () => ({
    meta: [
      {
        title: "My Assignments — Writer Portal",
      },
      {
        name: "robots",
        content: "noindex, nofollow",
      },
    ],
  }),

  component: WriterAssignmentsPage,
});

function WriterAssignmentsPage() {
  const { token } = Route.useParams();

  const getPortal = useServerFn(getWriterPortalHome);
  const unlockPortal = useServerFn(unlockWriterPortal);
  const logoutPortal = useServerFn(logoutWriterPortal);

  const [password, setPassword] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [locking, setLocking] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] =
    useState("all");
  const [priorityFilter, setPriorityFilter] =
    useState("all");

  const {
    data,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["writer-portal", token],

    queryFn: () =>
      getPortal({
        data: {
          token,
        },
      }),

    retry: false,
  });

  const filteredAssignments = useMemo(() => {
    const assignments = data?.assignments ?? [];
    const searchValue = search.trim().toLowerCase();

    return assignments.filter((assignment) => {
      const matchesSearch =
        !searchValue ||
        assignment.title
          .toLowerCase()
          .includes(searchValue) ||
        (assignment.client_name ?? "")
          .toLowerCase()
          .includes(searchValue);

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active"
          ? [
              "in_progress",
              "draft_ready",
              "revision",
            ].includes(assignment.status)
          : assignment.status === statusFilter);

      const matchesPriority =
        priorityFilter === "all" ||
        assignment.priority === priorityFilter;

      return (
        matchesSearch &&
        matchesStatus &&
        matchesPriority
      );
    });
  }, [
    data?.assignments,
    priorityFilter,
    search,
    statusFilter,
  ]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    statusFilter !== "all" ||
    priorityFilter !== "all";

  async function handleUnlock(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!password.trim()) {
      toast.error(
        "Please enter your access password",
      );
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
        unlockError instanceof Error
          ? unlockError.message
          : "Unable to unlock the Writer portal",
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
        lockError instanceof Error
          ? lockError.message
          : "Unable to lock the Writer portal",
      );
    } finally {
      setLocking(false);
    }
  }

  function clearFilters() {
    setSearch("");
    setStatusFilter("all");
    setPriorityFilter("all");
  }

  if (isLoading) {
    return (
      <div className="grid min-h-screen place-items-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />

          <p className="text-sm text-muted-foreground">
            Loading your assignments...
          </p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="card-soft w-full max-w-md p-8 text-center">
          <div className="mx-auto grid size-12 place-items-center rounded-xl bg-destructive/10 text-destructive">
            <LockKeyhole className="size-5" />
          </div>

          <h1 className="mt-5 text-xl font-semibold">
            Writer link unavailable
          </h1>

          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {error instanceof Error
              ? error.message
              : "This Writer link is invalid, expired, or disabled."}
          </p>
        </div>
      </div>
    );
  }

  if (data.locked) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4 py-8">
        <form
          className="card-soft w-full max-w-sm space-y-5 p-6"
          onSubmit={handleUnlock}
        >
          <div className="mx-auto grid size-12 place-items-center rounded-xl bg-primary text-primary-foreground">
            <LockKeyhole className="size-5" />
          </div>

          <div className="text-center">
            <div className="font-mono text-xs text-muted-foreground">
              {data.writer.writer_code}
            </div>

            <h1 className="mt-1 text-xl font-semibold">
              Welcome, {data.writer.name}
            </h1>

            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Enter the access password supplied by
              the administrator.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="writer-assignments-password">
              Access password
            </Label>

            <Input
              id="writer-assignments-password"
              type="password"
              value={password}
              onChange={(event) =>
                setPassword(event.target.value)
              }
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
            disabled={
              unlocking || !password.trim()
            }
          >
            {unlocking && (
              <Loader2 className="mr-2 size-4 animate-spin" />
            )}

            {unlocking
              ? "Opening portal..."
              : "Open Writer portal"}
          </Button>
        </form>
      </div>
    );
  }

  return (
    <WriterShell
      token={token}
      writerName={data.writer.name}
      writerCode={data.writer.writer_code}
      onLock={handleLock}
    >
      <div className="space-y-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-medium text-primary">
              {data.writer.writer_code}
            </p>

            <h1 className="mt-1 text-3xl font-semibold tracking-tight">
              My Assignments
            </h1>

            <p className="mt-2 text-sm text-muted-foreground">
              View and search all work currently
              assigned to you.
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-full border border-border bg-muted/30 px-4 py-2 text-sm">
            <FolderKanban className="size-4 text-muted-foreground" />

            <span className="font-semibold">
              {data.assignments.length}
            </span>

            <span className="text-muted-foreground">
              {data.assignments.length === 1
                ? "assignment"
                : "assignments"}
            </span>
          </div>
        </div>

        {locking && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Locking portal...
          </div>
        )}

        <section className="card-soft space-y-5 p-5">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="size-4 text-muted-foreground" />

            <div>
              <h2 className="text-sm font-semibold">
                Search and filter
              </h2>

              <p className="text-xs text-muted-foreground">
                Find assignments by title, client,
                status, or priority.
              </p>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px_180px]">
            <div className="space-y-2">
              <Label htmlFor="writer-assignment-search">
                Search
              </Label>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                <Input
                  id="writer-assignment-search"
                  type="search"
                  value={search}
                  onChange={(event) =>
                    setSearch(event.target.value)
                  }
                  placeholder="Search title or client..."
                  className="h-11 rounded-xl pl-10"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="writer-status-filter">
                Status
              </Label>

              <select
                id="writer-status-filter"
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(
                    event.target.value,
                  )
                }
                className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
              >
                <option value="all">
                  All statuses
                </option>

                <option value="pending">
                  Pending
                </option>

                <option value="active">
                  In Progress
                </option>

                <option value="draft_ready">
                  Draft Ready
                </option>

                <option value="revision">
                  Revision
                </option>

                <option value="completed">
                  Completed
                </option>

                <option value="cancelled">
                  Cancelled
                </option>
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="writer-priority-filter">
                Priority
              </Label>

              <select
                id="writer-priority-filter"
                value={priorityFilter}
                onChange={(event) =>
                  setPriorityFilter(
                    event.target.value,
                  )
                }
                className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
              >
                <option value="all">
                  All priorities
                </option>

                <option value="low">
                  Low
                </option>

                <option value="normal">
                  Normal
                </option>

                <option value="high">
                  High
                </option>

                <option value="urgent">
                  Urgent
                </option>
              </select>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-3 border-t border-border pt-4 sm:flex-row sm:items-center">
            <p className="text-sm text-muted-foreground">
              Showing{" "}
              <span className="font-semibold text-foreground">
                {filteredAssignments.length}
              </span>{" "}
              of{" "}
              <span className="font-semibold text-foreground">
                {data.assignments.length}
              </span>{" "}
              assignments
            </p>

            {hasActiveFilters && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={clearFilters}
              >
                Clear filters
              </Button>
            )}
          </div>
        </section>

        {data.assignments.length === 0 ? (
          <div className="card-soft px-6 py-14 text-center">
            <div className="mx-auto grid size-12 place-items-center rounded-xl bg-muted">
              <FolderKanban className="size-5 text-muted-foreground" />
            </div>

            <h2 className="mt-4 font-semibold">
              No assignments yet
            </h2>

            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
              No assignments are currently assigned
              to you. New assignments will appear
              here after an administrator assigns
              them.
            </p>
          </div>
        ) : filteredAssignments.length === 0 ? (
          <div className="card-soft px-6 py-14 text-center">
            <Search className="mx-auto size-7 text-muted-foreground" />

            <h2 className="mt-4 font-semibold">
              No matching assignments
            </h2>

            <p className="mt-2 text-sm text-muted-foreground">
              Try changing your search or filter
              options.
            </p>

            <Button
              type="button"
              variant="outline"
              className="mt-5"
              onClick={clearFilters}
            >
              Clear filters
            </Button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filteredAssignments.map(
              (assignment) => (
                <WriterAssignmentCard
                  key={assignment.id}
                  token={token}
                  assignment={assignment}
                />
              ),
            )}
          </div>
        )}
      </div>
    </WriterShell>
  );
}