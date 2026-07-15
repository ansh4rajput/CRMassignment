import { Link } from "@tanstack/react-router";
import { ArrowRight, PenTool } from "lucide-react";
import type { WriterRow } from "@/lib/writerFun/writers.types";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";

function WriterStatus({ status }: { status: WriterRow["status"] }) {
  return (
    <span
      className={
        status === "active"
          ? "inline-flex rounded-full border border-success/30 bg-success/15 px-2.5 py-1 text-xs font-medium"
          : "inline-flex rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground"
      }
    >
      {status === "active" ? "Active" : "Disabled"}
    </span>
  );
}

export function WriterList({ writers }: { writers: WriterRow[] }) {
  if (writers.length === 0) {
    return (
      <div className="p-12 text-center">
        <div className="mx-auto mb-3 grid size-11 place-items-center rounded-xl bg-muted">
          <PenTool className="size-5 text-muted-foreground" />
        </div>
        <p className="text-sm text-muted-foreground">No writers found.</p>
      </div>
    );
  }

  return (
    <>
      <div className="hidden md:block">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-5 py-3 text-left">Writer ID</th>
              <th className="px-5 py-3 text-left">Name</th>
              <th className="px-5 py-3 text-left">Email</th>
              <th className="px-5 py-3 text-left">Status</th>
              <th className="px-5 py-3 text-left">Assignments</th>
              <th className="px-5 py-3 text-left">Created</th>
              <th className="px-5 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {writers.map((writer) => (
              <tr key={writer.id} className="transition-colors hover:bg-accent/40">
                <td className="px-5 py-3.5 font-mono text-xs">{writer.writer_code}</td>
                <td className="px-5 py-3.5 font-medium">
                  <Link to="/writers/$id" params={{ id: writer.id }}>
                    {writer.name}
                  </Link>
                </td>
                <td className="px-5 py-3.5 text-muted-foreground">{writer.email}</td>
                <td className="px-5 py-3.5">
                  <WriterStatus status={writer.status} />
                </td>
                <td className="px-5 py-3.5">{writer.assignment_count}</td>
                <td className="px-5 py-3.5 text-muted-foreground">
                  {formatDate(writer.created_at)}
                </td>
                <td className="px-5 py-3.5 text-right">
                  <Link to="/writers/$id" params={{ id: writer.id }}>
                    <Button variant="ghost" size="sm">
                      <ArrowRight className="size-4" />
                    </Button>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-border md:hidden">
        {writers.map((writer) => (
          <li key={writer.id} className="flex items-center justify-between gap-3 px-4 py-4">
            <Link to="/writers/$id" params={{ id: writer.id }} className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-medium">{writer.name}</span>
                <WriterStatus status={writer.status} />
              </div>
              <div className="mt-1 truncate text-xs text-muted-foreground">
                {writer.writer_code} · {writer.assignment_count} assignments
              </div>
            </Link>
            <Link to="/writers/$id" params={{ id: writer.id }}>
              <Button variant="ghost" size="sm">
                <ArrowRight className="size-4" />
              </Button>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
