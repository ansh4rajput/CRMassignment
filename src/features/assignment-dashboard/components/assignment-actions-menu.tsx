import { Download, ExternalLink, MoreVertical } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { AssignmentDashboardRow } from "../assignment-dashboard.types";

export function AssignmentActionsMenu({
  row,
  onDownload,
}: {
  row: AssignmentDashboardRow;
  onDownload: (fileId: string) => Promise<void>;
}) {
  const navigate = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label={`Actions for ${row.title}`}
          onClick={(event) => event.stopPropagation()}
        >
          <MoreVertical className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
        <DropdownMenuItem
          onSelect={() => void navigate({ to: "/assignments/$id", params: { id: row.id } })}
        >
          <ExternalLink /> Open assignment
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!row.latestFile}
          onSelect={() => row.latestFile && void onDownload(row.latestFile.id)}
        >
          <Download /> Download latest file
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
