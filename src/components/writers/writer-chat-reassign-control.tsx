import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeftRight, Loader2 } from "lucide-react";
import { getAssignmentWriterAccess } from "@/lib/writerFun/writer-assignments.functions";
import { invalidateAssignmentDashboards } from "@/lib/dashboard-invalidation";
import { Button } from "@/components/ui/button";
import {
  WriterHandoffDialog,
  type WriterHandoffPriority,
} from "@/components/writers/writer-handoff-dialog";

export function WriterChatReassignControl({ assignmentId }: { assignmentId: string }) {
  const queryClient = useQueryClient();
  const getAccess = useServerFn(getAssignmentWriterAccess);
  const [open, setOpen] = useState(false);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["assignment-writer-access", assignmentId],
    queryFn: () =>
      getAccess({
        data: {
          assignmentId,
        },
      }),
  });

  if (isLoading) {
    return (
      <div className="mb-3 flex justify-end">
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!data?.assigned_writer_id) {
    return null;
  }

  const currentWriter = data.writers.find((writer) => writer.id === data.assigned_writer_id);

  if (!currentWriter) {
    return null;
  }

  // From Writer Chat, every available assignment document is selected by
  // default. The shared handoff dialog shows the list and lets Admin deselect
  // any or all files before completing the reassignment.
  const allFileIds = useMemo(() => data.files.map((file) => file.id), [data.files]);

  async function afterHandoff() {
    await Promise.all([
      refetch(),

      queryClient.invalidateQueries({
        queryKey: ["assignment", assignmentId],
      }),

      queryClient.invalidateQueries({
        queryKey: ["assignment-writer-messages", assignmentId],
      }),

      queryClient.invalidateQueries({
        queryKey: ["writer-contribution-history", assignmentId],
      }),

      queryClient.invalidateQueries({
        queryKey: ["staff-message-inbox"],
      }),

      queryClient.invalidateQueries({
        queryKey: ["writers"],
      }),

      invalidateAssignmentDashboards(queryClient),
    ]);
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/20 px-4 py-3">
        <div>
          <div className="text-xs text-muted-foreground">Current Writer</div>

          <div className="mt-0.5 text-sm font-medium">
            {currentWriter.writer_code} · {currentWriter.name}
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-full"
          onClick={() => setOpen(true)}
        >
          <ArrowLeftRight className="size-4" />
          Change Writer
        </Button>
      </div>

      <WriterHandoffDialog
        open={open}
        onOpenChange={setOpen}
        assignmentId={assignmentId}
        currentWriter={currentWriter}
        writers={data.writers}
        priority={data.priority as WriterHandoffPriority}
        wordCount={data.word_count}
        assessmentType={data.assessment_type}
        fileIds={allFileIds}
        files={data.files}
        onCompleted={afterHandoff}
      />
    </>
  );
}
