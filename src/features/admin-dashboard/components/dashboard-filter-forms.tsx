import { useEffect, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ASSIGNMENT_STATUSES, PRIORITIES, STATUS_LABEL } from "@/lib/format";
import {
  ACTIVITY_GROUPS,
  type DashboardFilterOptions,
  type DashboardSearch,
} from "../admin-dashboard.types";
import { DashboardFilterSheet, FilterField, FilterSelect } from "./dashboard-filter-sheet";

type BaseProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: DashboardSearch;
  options?: DashboardFilterOptions;
  onApply: (changes: Partial<DashboardSearch>) => void;
};

const statusOptions = ASSIGNMENT_STATUSES.map((value) => ({ value, label: STATUS_LABEL[value] }));

function Options({ items }: { items: Array<{ value: string; label: string }> }) {
  return (
    <>
      {items.map((item) => (
        <option key={item.value} value={item.value}>
          {item.label}
        </option>
      ))}
    </>
  );
}

export function PaymentFilterSheet(props: BaseProps) {
  const [draft, setDraft] = useState(props.filters);
  useEffect(() => {
    if (props.open) setDraft(props.filters);
  }, [props.open, props.filters]);
  const reset = () =>
    setDraft((v) => ({
      ...v,
      paymentStatus: "all",
      paymentClientId: null,
      paymentFrom: null,
      paymentTo: null,
      paymentMin: null,
      paymentMax: null,
      paymentSort: "highest",
      paymentAssignmentStatus: null,
    }));
  const apply = () => {
    props.onApply(draft);
    props.onOpenChange(false);
  };
  return (
    <DashboardFilterSheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="Filter payments"
      onReset={reset}
      onApply={apply}
    >
      <FilterField label="Payment status">
        <FilterSelect
          value={draft.paymentStatus}
          onChange={(e) =>
            setDraft({
              ...draft,
              paymentStatus: e.target.value as DashboardSearch["paymentStatus"],
            })
          }
        >
          <Options
            items={[
              { value: "all", label: "All payment statuses" },
              { value: "unpaid", label: "Unpaid" },
              { value: "partial", label: "Partially paid" },
              { value: "paid", label: "Paid" },
              { value: "overpaid", label: "Overpaid" },
              { value: "no_price", label: "No price set" },
            ]}
          />
        </FilterSelect>
      </FilterField>
      <FilterField label="Client">
        <FilterSelect
          value={draft.paymentClientId ?? "all"}
          onChange={(e) =>
            setDraft({
              ...draft,
              paymentClientId: e.target.value === "all" ? null : e.target.value,
            })
          }
        >
          <option value="all">All clients</option>
          {props.options?.clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </FilterSelect>
      </FilterField>
      <FilterField label="Assignment deadline range">
        <div className="grid grid-cols-2 gap-2">
          <Input
            type="date"
            value={draft.paymentFrom ?? ""}
            onChange={(e) => setDraft({ ...draft, paymentFrom: e.target.value || null })}
          />
          <Input
            type="date"
            value={draft.paymentTo ?? ""}
            onChange={(e) => setDraft({ ...draft, paymentTo: e.target.value || null })}
          />
        </div>
      </FilterField>
      <FilterField label="Outstanding amount range">
        <div className="grid grid-cols-2 gap-2">
          <Input
            type="number"
            min="0"
            placeholder="Min amount"
            value={draft.paymentMin ?? ""}
            onChange={(e) =>
              setDraft({ ...draft, paymentMin: e.target.value ? Number(e.target.value) : null })
            }
          />
          <Input
            type="number"
            min="0"
            placeholder="Max amount"
            value={draft.paymentMax ?? ""}
            onChange={(e) =>
              setDraft({ ...draft, paymentMax: e.target.value ? Number(e.target.value) : null })
            }
          />
        </div>
      </FilterField>
      <FilterField label="Assignment status">
        <FilterSelect
          value={draft.paymentAssignmentStatus ?? "all"}
          onChange={(e) =>
            setDraft({
              ...draft,
              paymentAssignmentStatus:
                e.target.value === "all"
                  ? null
                  : (e.target.value as NonNullable<DashboardSearch["paymentAssignmentStatus"]>),
            })
          }
        >
          <option value="all">All statuses</option>
          <Options items={statusOptions} />
        </FilterSelect>
      </FilterField>
      <FilterField label="Sort by">
        <FilterSelect
          value={draft.paymentSort}
          onChange={(e) =>
            setDraft({ ...draft, paymentSort: e.target.value as DashboardSearch["paymentSort"] })
          }
        >
          <Options
            items={[
              { value: "highest", label: "Highest outstanding" },
              { value: "lowest", label: "Lowest outstanding" },
              { value: "nearest", label: "Nearest deadline" },
              { value: "latest", label: "Recently updated" },
            ]}
          />
        </FilterSelect>
      </FilterField>
    </DashboardFilterSheet>
  );
}

export function ActivityFilterSheet(props: BaseProps) {
  const [draft, setDraft] = useState(props.filters);
  useEffect(() => {
    if (props.open) setDraft(props.filters);
  }, [props.open, props.filters]);
  const selected = draft.activityTypes.split(",").filter(Boolean);
  const toggle = (value: string) =>
    setDraft({
      ...draft,
      activityTypes: (selected.includes(value)
        ? selected.filter((x) => x !== value)
        : [...selected, value]
      ).join(","),
    });
  const reset = () =>
    setDraft((v) => ({
      ...v,
      activityTypes: ACTIVITY_GROUPS.join(","),
      activityActor: "all",
      activityFrom: null,
      activityTo: null,
      activitySearch: "",
      activityClientId: null,
      activitySort: "latest",
    }));
  return (
    <DashboardFilterSheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="Filter activity"
      onReset={reset}
      onApply={() => {
        props.onApply(draft);
        props.onOpenChange(false);
      }}
    >
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Activity type</legend>
        {ACTIVITY_GROUPS.map((type) => (
          <label
            key={type}
            className="flex items-center justify-between rounded-lg border p-3 text-sm capitalize"
          >
            <span>
              {type === "file"
                ? "File upload"
                : type === "status"
                  ? "Status change"
                  : type === "writer"
                    ? "Writer assignment"
                    : type}
            </span>
            <Checkbox checked={selected.includes(type)} onCheckedChange={() => toggle(type)} />
          </label>
        ))}
      </fieldset>
      <FilterField label="Actor type">
        <FilterSelect
          value={draft.activityActor}
          onChange={(e) =>
            setDraft({
              ...draft,
              activityActor: e.target.value as DashboardSearch["activityActor"],
            })
          }
        >
          <Options
            items={[
              { value: "all", label: "All actors" },
              { value: "staff", label: "Staff" },
              { value: "client", label: "Clients" },
              { value: "writer", label: "Writers" },
            ]}
          />
        </FilterSelect>
      </FilterField>
      <FilterField label="Date range">
        <div className="grid grid-cols-2 gap-2">
          <Input
            type="date"
            value={draft.activityFrom ?? ""}
            onChange={(e) => setDraft({ ...draft, activityFrom: e.target.value || null })}
          />
          <Input
            type="date"
            value={draft.activityTo ?? ""}
            onChange={(e) => setDraft({ ...draft, activityTo: e.target.value || null })}
          />
        </div>
      </FilterField>
      <FilterField label="Assignment">
        <Input
          placeholder="Search assignments..."
          value={draft.activitySearch}
          onChange={(e) => setDraft({ ...draft, activitySearch: e.target.value })}
        />
      </FilterField>
      <FilterField label="Client">
        <FilterSelect
          value={draft.activityClientId ?? "all"}
          onChange={(e) =>
            setDraft({
              ...draft,
              activityClientId: e.target.value === "all" ? null : e.target.value,
            })
          }
        >
          <option value="all">All clients</option>
          {props.options?.clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </FilterSelect>
      </FilterField>
      <FilterField label="Sort by">
        <FilterSelect
          value={draft.activitySort}
          onChange={(e) =>
            setDraft({ ...draft, activitySort: e.target.value as DashboardSearch["activitySort"] })
          }
        >
          <option value="latest">Latest first</option>
          <option value="oldest">Oldest first</option>
        </FilterSelect>
      </FilterField>
    </DashboardFilterSheet>
  );
}

export function DeadlineFilterSheet(props: BaseProps) {
  const [draft, setDraft] = useState(props.filters);
  useEffect(() => {
    if (props.open) setDraft(props.filters);
  }, [props.open, props.filters]);
  const reset = () =>
    setDraft((v) => ({
      ...v,
      deadlineScope: "upcoming",
      deadlinePriority: null,
      deadlineWriterId: null,
      deadlineClientId: null,
      deadlineStatus: null,
      deadlineSort: "nearest",
    }));
  return (
    <DashboardFilterSheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="Filter deadlines"
      onReset={reset}
      onApply={() => {
        props.onApply(draft);
        props.onOpenChange(false);
      }}
    >
      <FilterField label="Deadline scope">
        <FilterSelect
          value={draft.deadlineScope}
          onChange={(e) =>
            setDraft({
              ...draft,
              deadlineScope: e.target.value as DashboardSearch["deadlineScope"],
            })
          }
        >
          <Options
            items={[
              { value: "upcoming", label: "Upcoming" },
              { value: "overdue", label: "Overdue" },
              { value: "today", label: "Today" },
              { value: "tomorrow", label: "Tomorrow" },
              { value: "this_week", label: "This week" },
              { value: "next_week", label: "Next week" },
              { value: "this_month", label: "This month" },
              { value: "no_deadline", label: "No deadline" },
            ]}
          />
        </FilterSelect>
      </FilterField>
      <FilterField label="Priority">
        <FilterSelect
          value={draft.deadlinePriority ?? "all"}
          onChange={(e) =>
            setDraft({
              ...draft,
              deadlinePriority:
                e.target.value === "all"
                  ? null
                  : (e.target.value as NonNullable<DashboardSearch["deadlinePriority"]>),
            })
          }
        >
          <option value="all">All priorities</option>
          {PRIORITIES.map((x) => (
            <option key={x} value={x} className="capitalize">
              {x}
            </option>
          ))}
        </FilterSelect>
      </FilterField>
      <FilterField label="Writer">
        <FilterSelect
          value={draft.deadlineWriterId ?? "all"}
          onChange={(e) =>
            setDraft({
              ...draft,
              deadlineWriterId: e.target.value === "all" ? null : e.target.value,
            })
          }
        >
          <option value="all">All writers</option>
          <option value="unassigned">Unassigned</option>
          {props.options?.writers.map((w) => (
            <option key={w.id} value={w.id}>
              {w.writerCode} · {w.name}
            </option>
          ))}
        </FilterSelect>
      </FilterField>
      <FilterField label="Client">
        <FilterSelect
          value={draft.deadlineClientId ?? "all"}
          onChange={(e) =>
            setDraft({
              ...draft,
              deadlineClientId: e.target.value === "all" ? null : e.target.value,
            })
          }
        >
          <option value="all">All clients</option>
          {props.options?.clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </FilterSelect>
      </FilterField>
      <FilterField label="Status">
        <FilterSelect
          value={draft.deadlineStatus ?? "all"}
          onChange={(e) =>
            setDraft({
              ...draft,
              deadlineStatus:
                e.target.value === "all"
                  ? null
                  : (e.target.value as NonNullable<DashboardSearch["deadlineStatus"]>),
            })
          }
        >
          <option value="all">All statuses</option>
          <Options items={statusOptions} />
        </FilterSelect>
      </FilterField>
      <FilterField label="Sort by">
        <FilterSelect
          value={draft.deadlineSort}
          onChange={(e) =>
            setDraft({ ...draft, deadlineSort: e.target.value as DashboardSearch["deadlineSort"] })
          }
        >
          <Options
            items={[
              { value: "nearest", label: "Nearest deadline" },
              { value: "latest", label: "Latest deadline" },
              { value: "priority", label: "Highest priority" },
              { value: "updated", label: "Recently updated" },
            ]}
          />
        </FilterSelect>
      </FilterField>
    </DashboardFilterSheet>
  );
}

export function WorkloadFilterSheet(props: BaseProps) {
  const [draft, setDraft] = useState(props.filters);
  useEffect(() => {
    if (props.open) setDraft(props.filters);
  }, [props.open, props.filters]);
  const reset = () =>
    setDraft((v) => ({
      ...v,
      workloadWriterId: null,
      workloadStatus: "all",
      workloadDueThisWeek: false,
      workloadMinActive: 0,
      workloadMaxActive: null,
      workloadSort: "most_active",
    }));
  return (
    <DashboardFilterSheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="Filter writer workload"
      onReset={reset}
      onApply={() => {
        props.onApply(draft);
        props.onOpenChange(false);
      }}
    >
      <FilterField label="Writer">
        <FilterSelect
          value={draft.workloadWriterId ?? "all"}
          onChange={(e) =>
            setDraft({
              ...draft,
              workloadWriterId: e.target.value === "all" ? null : e.target.value,
            })
          }
        >
          <option value="all">All writers</option>
          {props.options?.writers.map((w) => (
            <option key={w.id} value={w.id}>
              {w.writerCode} · {w.name}
            </option>
          ))}
        </FilterSelect>
      </FilterField>
      <FilterField label="Workload status">
        <FilterSelect
          value={draft.workloadStatus}
          onChange={(e) =>
            setDraft({
              ...draft,
              workloadStatus: e.target.value as DashboardSearch["workloadStatus"],
            })
          }
        >
          <Options
            items={[
              { value: "all", label: "All workload levels" },
              { value: "available", label: "Available" },
              { value: "moderate", label: "Moderate" },
              { value: "busy", label: "Busy" },
              { value: "overloaded", label: "Overloaded" },
              { value: "overdue", label: "Has overdue work" },
            ]}
          />
        </FilterSelect>
      </FilterField>
      <label className="flex items-center justify-between rounded-lg border p-3">
        <span>
          <span className="block text-sm font-medium">Due this week</span>
          <span className="text-xs text-muted-foreground">
            Only writers with work due this week
          </span>
        </span>
        <Switch
          checked={draft.workloadDueThisWeek}
          onCheckedChange={(checked) => setDraft({ ...draft, workloadDueThisWeek: checked })}
        />
      </label>
      <FilterField label="Active assignment range">
        <div className="grid grid-cols-2 gap-2">
          <Input
            type="number"
            min="0"
            placeholder="Minimum"
            value={draft.workloadMinActive}
            onChange={(e) => setDraft({ ...draft, workloadMinActive: Number(e.target.value) || 0 })}
          />
          <Input
            type="number"
            min="0"
            placeholder="No maximum"
            value={draft.workloadMaxActive ?? ""}
            onChange={(e) =>
              setDraft({
                ...draft,
                workloadMaxActive: e.target.value ? Number(e.target.value) : null,
              })
            }
          />
        </div>
      </FilterField>
      <FilterField label="Sort by">
        <FilterSelect
          value={draft.workloadSort}
          onChange={(e) =>
            setDraft({ ...draft, workloadSort: e.target.value as DashboardSearch["workloadSort"] })
          }
        >
          <Options
            items={[
              { value: "most_active", label: "Most active" },
              { value: "least_active", label: "Least active" },
              { value: "due_soon", label: "Most due this week" },
              { value: "overdue", label: "Most overdue" },
              { value: "name", label: "Writer name" },
            ]}
          />
        </FilterSelect>
      </FilterField>
    </DashboardFilterSheet>
  );
}
