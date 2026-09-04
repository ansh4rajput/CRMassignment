import { ClipboardList, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";

export function AssignmentEmptyState({
  filtered,
  onClear,
}: {
  filtered: boolean;
  onClear: () => void;
}) {
  const Icon = filtered ? SearchX : ClipboardList;
  return (
    <div className="grid min-h-72 place-items-center px-6 py-12 text-center">
      <div>
        <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-muted">
          <Icon className="size-5 text-muted-foreground" />
        </div>
        <h2 className="mt-4 font-semibold">
          {filtered ? "No matching assignments" : "No assignments yet"}
        </h2>
        <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
          {filtered
            ? "Try changing or clearing the active filters."
            : "Assignments created from a client’s page will appear here."}
        </p>
        {filtered && (
          <Button variant="outline" size="sm" className="mt-4 rounded-full" onClick={onClear}>
            Clear filters
          </Button>
        )}
      </div>
    </div>
  );
}
