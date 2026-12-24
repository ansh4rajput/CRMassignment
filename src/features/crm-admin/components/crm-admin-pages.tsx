import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  History,
  Loader2,
  RefreshCw,
  Trash2,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getCrmActivity,
  getCrmRecycle,
  restoreCrmRecycle,
  purgeCrmRecycle,
} from "@/lib/crm-admin.functions";
import { formatDateTime } from "@/lib/format";
import type {
  ActivityEntry,
  RecycleEntry,
  RecycleKind,
} from "@/lib/crm-admin.types";

const selectClass =
  "h-9 rounded-md border border-input bg-background px-3 text-sm";
const entities = [
  "all",
  "assignment",
  "client",
  "file",
  "secure_delivery",
] as const;
const actions = [
  "all",
  "created",
  "updated",
  "deleted",
  "recycled",
  "restored",
  "purged",
] as const;
const title = (v: string) =>
  v.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const display = (v: unknown) =>
  v === null || v === undefined
    ? "—"
    : typeof v === "object"
      ? JSON.stringify(v)
      : String(v);
function actionLabel(e: ActivityEntry) {
  if (
    e.action === "updated" &&
    e.entity_type === "secure_delivery" &&
    "approved" in e.after_values
  )
    return e.after_values.approved ? "Document unlocked" : "Document locked";
  if (e.action === "updated" && "deadline" in e.after_values)
    return "Deadline changed";
  if (e.action === "updated" && "status" in e.after_values)
    return "Status changed";
  if (e.action === "updated" && "assigned_writer_id" in e.after_values)
    return "Writer changed";
  if (e.action === "updated" && "crm_version_number" in e.after_values)
    return "Version linked";
  return title(e.action);
}
const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Please try again.";

function Pager({
  page,
  total,
  setPage,
}: {
  page: number;
  total: number;
  setPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / 25));
  return (
    <div className="flex items-center justify-between border-t p-3 text-sm">
      <span className="text-muted-foreground">
        {total} records · Page {page} of {pages}
      </span>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => setPage(page - 1)}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label="Next page"
          disabled={page >= pages}
          onClick={() => setPage(page + 1)}
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
function ActivityChanges({ entry }: { entry: ActivityEntry }) {
  const keys = [
    ...new Set([
      ...Object.keys(entry.before_values ?? {}),
      ...Object.keys(entry.after_values ?? {}),
    ]),
  ];
  if (!keys.length) return null;
  return (
    <details className="mt-1 text-xs">
      <summary className="cursor-pointer text-primary">
        View changes ({keys.length})
      </summary>
      <div className="mt-2 overflow-x-auto rounded-md border">
        <table className="w-full text-left">
          <thead className="bg-muted/40">
            <tr>
              <th className="p-2">Field</th>
              <th className="p-2">Before</th>
              <th className="p-2">After</th>
            </tr>
          </thead>
          <tbody>
            {keys.map((key) => (
              <tr key={key} className="border-t">
                <td className="p-2">{title(key)}</td>
                <td className="max-w-48 break-all p-2">
                  {display(entry.before_values[key])}
                </td>
                <td className="max-w-48 break-all p-2">
                  {display(entry.after_values[key])}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
function exportActivity(items: ActivityEntry[]) {
  const quote = (v: unknown) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const lines = [
    ["Time", "Actor", "Action", "Type", "Name", "Before", "After"],
    ...items.map((e) => [
      e.created_at,
      e.actor_name,
      e.action,
      e.entity_type,
      e.label,
      JSON.stringify(e.before_values),
      JSON.stringify(e.after_values),
    ]),
  ];
  const url = URL.createObjectURL(
    new Blob([lines.map((l) => l.map(quote).join(",")).join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "crm-activity-page.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function CrmActivityPage() {
  const load = useServerFn(getCrmActivity);
  const [page, setPage] = useState(1),
    [search, setSearch] = useState(""),
    [actor, setActor] = useState("");
  const [entity, setEntity] = useState<(typeof entities)[number]>("all"),
    [action, setAction] = useState<(typeof actions)[number]>("all");
  const [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const request = {
    page,
    search,
    actor,
    entity,
    action,
    from: from ? new Date(from + "T00:00:00").toISOString() : undefined,
    to: to
      ? new Date(
          new Date(to + "T00:00:00").setDate(
            new Date(to + "T00:00:00").getDate() + 1,
          ),
        ).toISOString()
      : undefined,
  };
  const query = useQuery({
    queryKey: ["crm-activity", request],
    queryFn: () => load({ data: request }),
  });
  const reset = () => {
    setPage(1);
    setSearch("");
    setActor("");
    setEntity("all");
    setAction("all");
    setFrom("");
    setTo("");
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
            Activity Log
          </h1>
          <p className="text-sm text-muted-foreground">
            Staff and system changes to CRM records.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void query.refetch()}>
            <RefreshCw className="size-4" /> Refresh
          </Button>
          <Button
            variant="outline"
            disabled={!query.data?.items.length}
            onClick={() => exportActivity(query.data?.items ?? [])}
          >
            <Download className="size-4" /> Export page
          </Button>
        </div>
      </div>
      <section className="card-soft grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
        <label className="space-y-1 text-xs text-muted-foreground">
          Record search
          <Input
            value={search}
            maxLength={150}
            placeholder="Search name..."
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          Staff member
          <Input
            value={actor}
            maxLength={150}
            placeholder="Staff name..."
            onChange={(e) => {
              setActor(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Record type
          <select
            className={selectClass}
            value={entity}
            onChange={(e) => {
              setEntity(e.target.value as typeof entity);
              setPage(1);
            }}
          >
            {entities.map((v) => (
              <option key={v} value={v}>
                {title(v)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Action
          <select
            className={selectClass}
            value={action}
            onChange={(e) => {
              setAction(e.target.value as typeof action);
              setPage(1);
            }}
          >
            {actions.map((v) => (
              <option key={v} value={v}>
                {title(v)}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          From
          <Input
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          To
          <Input
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <div className="self-end">
          <Button variant="ghost" onClick={reset}>
            Clear filters
          </Button>
        </div>
      </section>
      <section className="card-soft overflow-hidden">
        {query.isLoading ? (
          <div className="p-10 text-center text-muted-foreground">
            Loading activity…
          </div>
        ) : query.isError ? (
          <div className="p-6 text-destructive">
            {errorText(query.error)}{" "}
            <Button variant="outline" onClick={() => void query.refetch()}>
              Retry
            </Button>
          </div>
        ) : !query.data?.items.length ? (
          <div className="p-10 text-center text-muted-foreground">
            No activity found. New changes are recorded after installation.
          </div>
        ) : (
          <div className="divide-y">
            {query.data.items.map((entry) => (
              <article className="flex gap-3 p-4" key={entry.id}>
                <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <History className="size-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{entry.label}</span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                      {actionLabel(entry)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {title(entry.entity_type)} · {entry.actor_name} ·{" "}
                    {formatDateTime(entry.created_at)}
                  </p>
                  <ActivityChanges entry={entry} />
                </div>
                {entry.entity_type === "assignment" &&
                  !["deleted", "recycled", "purged"].includes(entry.action) && (
                    <Link
                      to="/assignments/$id"
                      params={{ id: entry.entity_id }}
                      className="self-start text-xs text-primary hover:underline"
                    >
                      Open
                    </Link>
                  )}
              </article>
            ))}
          </div>
        )}
        <Pager page={page} total={query.data?.total ?? 0} setPage={setPage} />
      </section>
    </div>
  );
}
export function CrmRecyclePage() {
  const load = useServerFn(getCrmRecycle),
    restore = useServerFn(restoreCrmRecycle),
    purge = useServerFn(purgeCrmRecycle);
  const qc = useQueryClient();
  const [page, setPage] = useState(1),
    [search, setSearch] = useState(""),
    [kind, setKind] = useState<"all" | RecycleKind>("all");
  const [busy, setBusy] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["crm-recycle", page, search, kind],
    queryFn: () => load({ data: { page, search, kind } }),
  });
  async function change(e: RecycleEntry, permanent: boolean) {
    if (
      !confirm(
        permanent
          ? `Permanently delete "${e.label}" and its applicable contents? This cannot be undone.`
          : `Restore "${e.label}"?`,
      )
    )
      return;
    setBusy(e.entity_id);
    try {
      await (permanent ? purge : restore)({
        data: { kind: e.kind, id: e.entity_id },
      });
      toast.success(permanent ? "Permanently deleted" : "Restored");
      await qc.invalidateQueries();
      if (page > 1 && (q.data?.items.length ?? 0) <= 1) setPage(page - 1);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
            Recycle Bin
          </h1>
          <p className="text-sm text-muted-foreground">
            Restore records within 30 days. Related records remain private while
            recycled.
          </p>
        </div>
        <Button variant="outline" onClick={() => void q.refetch()}>
          <RefreshCw className="size-4" />
          Refresh
        </Button>
      </div>
      <div className="card-soft flex flex-wrap gap-3 p-4">
        <Input
          className="max-w-sm"
          placeholder="Search deleted items…"
          value={search}
          maxLength={150}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <select
          aria-label="Record type"
          className={selectClass}
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as typeof kind);
            setPage(1);
          }}
        >
          {(["all", "assignment", "client", "file"] as const).map((k) => (
            <option key={k} value={k}>
              {title(k)}
            </option>
          ))}
        </select>
      </div>
      <section className="card-soft overflow-hidden">
        {q.isLoading ? (
          <div className="p-10 text-center">Loading recycle bin…</div>
        ) : q.isError ? (
          <div className="p-6 text-destructive">
            {errorText(q.error)}{" "}
            <Button variant="outline" onClick={() => void q.refetch()}>
              Retry
            </Button>
          </div>
        ) : !q.data?.items.length ? (
          <div className="p-14 text-center text-muted-foreground">
            <Trash2 className="mx-auto mb-3 size-9 opacity-50" />
            Recycle bin is empty.
          </div>
        ) : (
          <div className="divide-y">
            {q.data.items.map((e) => {
              const remaining = Math.max(
                0,
                Math.ceil((Date.parse(e.expires_at) - Date.now()) / 86400000),
              );
              return (
                <article
                  key={e.kind + e.entity_id}
                  className="flex flex-wrap items-center gap-3 p-4"
                >
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-medium">{e.label}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {title(e.kind)} · {e.deleted_by_name} ·{" "}
                      {formatDateTime(e.deleted_at)}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {remaining
                        ? remaining + " days remaining"
                        : "Expired — awaiting cleanup"}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy !== null || remaining === 0}
                    onClick={() => void change(e, false)}
                  >
                    {busy === e.entity_id ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Undo2 className="size-4" />
                    )}{" "}
                    Restore
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={busy !== null}
                    onClick={() => void change(e, true)}
                  >
                    <Trash2 className="size-4" /> Delete forever
                  </Button>
                </article>
              );
            })}
          </div>
        )}
        <Pager page={page} total={q.data?.total ?? 0} setPage={setPage} />
      </section>
    </div>
  );
}
export function RecentCrmActivity() {
  const load = useServerFn(getCrmActivity);
  const q = useQuery({
    queryKey: ["crm-activity", "recent"],
    queryFn: () =>
      load({
        data: { page: 1, search: "", actor: "", action: "all", entity: "all" },
      }),
    refetchInterval: 30000,
  });
  return (
    <section className="card-soft overflow-hidden">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <History className="size-4" /> Admin activity log
        </h2>
        <Link
          to="/activity-log"
          className="text-xs font-medium text-primary hover:underline"
        >
          View all
        </Link>
      </div>
      {q.isLoading ? (
        <p className="p-4 text-sm text-muted-foreground">Loading…</p>
      ) : q.isError ? (
        <p className="p-4 text-sm text-muted-foreground">
          Unable to load activity.
        </p>
      ) : !q.data?.items.length ? (
        <p className="p-4 text-sm text-muted-foreground">
          No new activity yet.
        </p>
      ) : (
        <div className="divide-y">
          {q.data.items.slice(0, 5).map((e) => (
            <div
              key={e.id}
              className="flex items-center justify-between gap-2 px-4 py-2 text-xs"
            >
              <div className="min-w-0">
                <p className="truncate font-medium">{e.label}</p>
                <p className="text-muted-foreground">
                  {actionLabel(e)} · {e.actor_name}
                </p>
              </div>
              <span className="shrink-0 text-muted-foreground">
                {formatDateTime(e.created_at)}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
