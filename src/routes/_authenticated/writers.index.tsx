import { createFileRoute } from "@tanstack/react-router";
import { PenTool } from "lucide-react";

export const Route = createFileRoute("/_authenticated/writers/")({
  component: WritersPage,
});

function WritersPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
          Writers
        </h1>

        <p className="mt-1 text-sm text-muted-foreground">
          Create and manage writer accounts.
        </p>
      </div>

      <div className="card-soft p-8 text-center">
        <div className="mx-auto mb-4 grid size-12 place-items-center rounded-xl bg-muted">
          <PenTool className="size-5 text-muted-foreground" />
        </div>

        <h2 className="font-medium">Writer management</h2>

        <p className="mt-1 text-sm text-muted-foreground">
          Writer accounts and assigned work will appear here.
        </p>
      </div>
    </div>
  );
}