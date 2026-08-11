import { useEffect, useState } from "react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

export type ComplianceAnswers = {
  promptChecked: boolean | null;
  aiContentRemoved: boolean | null;
  propertiesRemoved: boolean | null;
  figuresSourced: boolean | null;
};

export const emptyComplianceAnswers: ComplianceAnswers = {
  promptChecked: null,
  aiContentRemoved: null,
  propertiesRemoved: null,
  figuresSourced: null,
};

export type ResolvedComplianceAnswers = {
  promptChecked: boolean;
  aiContentRemoved: boolean;
  propertiesRemoved: boolean;
  figuresSourced: boolean;
};

export function isComplianceComplete(answers: ComplianceAnswers): boolean {
  return (
    answers.promptChecked !== null &&
    answers.aiContentRemoved !== null &&
    answers.propertiesRemoved !== null &&
    answers.figuresSourced !== null
  );
}

const QUESTIONS: Array<{
  key: keyof ComplianceAnswers;
  prompt: string;
  yesLabel: string;
  noLabel: string;
}> = [
  {
    key: "promptChecked",
    prompt: "Has this file been checked against the prompt?",
    yesLabel: "This file has been checked against the prompt",
    noLabel: "This file has not been checked against the prompt",
  },
  {
    key: "aiContentRemoved",
    prompt: "Has AI-generated content been checked and removed?",
    yesLabel: "AI-generated content has been removed",
    noLabel: "AI-generated content has not been removed",
  },
  {
    key: "propertiesRemoved",
    prompt: "Have you removed document properties (metadata) from this file?",
    yesLabel: "Document properties have been removed",
    noLabel: "Document properties have not been removed",
  },
];

type FiguresSourcedChoice = "all" | "none" | "missing";

export function ComplianceQuestions({
  answers,
  onChange,
}: {
  answers: ComplianceAnswers;
  onChange: (next: ComplianceAnswers) => void;
}) {
  const [figuresSourcedChoice, setFiguresSourcedChoice] = useState<FiguresSourcedChoice | null>(
    null,
  );

  useEffect(() => {
    if (answers.figuresSourced === null) setFiguresSourcedChoice(null);
  }, [answers.figuresSourced]);

  function selectFiguresSourced(choice: FiguresSourcedChoice) {
    setFiguresSourcedChoice(choice);
    onChange({ ...answers, figuresSourced: choice !== "missing" });
  }

  return (
    <div className="space-y-3 rounded-xl border border-border p-3">
      {QUESTIONS.map((question) => {
        const value = answers[question.key];
        return (
          <div key={question.key} className="space-y-1.5">
            <p className="text-sm font-medium">{question.prompt}</p>
            <RadioGroup
              value={value === null ? undefined : value ? "yes" : "no"}
              onValueChange={(next) => onChange({ ...answers, [question.key]: next === "yes" })}
              className="gap-1.5"
            >
              <label className="flex items-start gap-2 text-sm">
                <RadioGroupItem value="yes" className="mt-0.5" />
                {question.yesLabel}
              </label>
              <label className="flex items-start gap-2 text-sm">
                <RadioGroupItem value="no" className="mt-0.5" />
                {question.noLabel}
              </label>
            </RadioGroup>
          </div>
        );
      })}

      <div className="space-y-1.5">
        <p className="text-sm font-medium">
          Have you given sources to all figures used in this assignment?
        </p>
        <RadioGroup
          value={figuresSourcedChoice ?? undefined}
          onValueChange={(next) => selectFiguresSourced(next as FiguresSourcedChoice)}
          className="gap-1.5"
        >
          <label className="flex items-start gap-2 text-sm">
            <RadioGroupItem value="all" className="mt-0.5" />
            All figures have sources
          </label>
          <label className="flex items-start gap-2 text-sm">
            <RadioGroupItem value="none" className="mt-0.5" />
            No figures were used
          </label>
          <label className="flex items-start gap-2 text-sm">
            <RadioGroupItem value="missing" className="mt-0.5" />
            Some figures are missing sources
          </label>
        </RadioGroup>
      </div>
    </div>
  );
}
