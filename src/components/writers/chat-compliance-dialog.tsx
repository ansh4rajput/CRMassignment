import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  ComplianceQuestions,
  emptyComplianceAnswers,
  isComplianceComplete,
  type ResolvedComplianceAnswers,
} from "@/components/writers/compliance-questions";

export function ChatComplianceDialog({
  open,
  fileCount,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  fileCount: number;
  onConfirm: (answers: ResolvedComplianceAnswers) => void;
  onCancel: () => void;
}) {
  const [answers, setAnswers] = useState(emptyComplianceAnswers);

  useEffect(() => {
    if (open) setAnswers(emptyComplianceAnswers);
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Before you attach {fileCount === 1 ? "this file" : "these files"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Answer these questions before sharing {fileCount === 1 ? "this file" : "these files"} in chat.
          </p>
          <ComplianceQuestions answers={answers} onChange={setAnswers} />
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="flex-1" onClick={onCancel}>
              Cancel
            </Button>
            <Button
              type="button"
              className="flex-1"
              disabled={!isComplianceComplete(answers)}
              onClick={() =>
                onConfirm({
                  promptChecked: answers.promptChecked!,
                  aiContentRemoved: answers.aiContentRemoved!,
                  propertiesRemoved: answers.propertiesRemoved!,
                  figuresSourced: answers.figuresSourced!,
                })
              }
            >
              Confirm & send
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
