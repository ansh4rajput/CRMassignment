import { useEffect, useState } from "react";
import { CalendarDays, CalendarRange, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ASSIGNMENT_STATUSES, PRIORITIES, STATUS_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  AssignmentDashboardFilters,
  AssignmentDashboardPriority,
  AssignmentDashboardStatus,
  AssignmentDashboardSummary,
  AssignmentFilterOptions,
  DeadlineFilter,
} from "../assignment-dashboard.types";

type Props = {
  filters: AssignmentDashboardFilters;
  options?: AssignmentFilterOptions;
  summary?: AssignmentDashboardSummary;
  onUpdate: (changes: Partial<AssignmentDashboardFilters>) => void;
  onDeadlineChange: (deadline: DeadlineFilter) => void;
  onDateRangeChange: (from: string | null, to: string | null) => void;
  onYearChange: (year: number | null) => void;
  onMonthChange: (month: number | null) => void;
  onClear: () => void;
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function AssignmentFilterBar({
  filters,
  options,
  summary,
  onUpdate,
  onDeadlineChange,
  onDateRangeChange,
  onYearChange,
  onMonthChange,
  onClear,
}: Props) {
  const [search, setSearch] = useState(filters.search);
  const [from, setFrom] = useState(filters.from ?? "");
  const [to, setTo] = useState(filters.to ?? "");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  useEffect(() => setSearch(filters.search), [filters.search]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (search !== filters.search) onUpdate({ search });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [filters.search, onUpdate, search]);

  useEffect(() => {
    setFrom(filters.from ?? "");
    setTo(filters.to ?? "");
  }, [filters.from, filters.to]);

  const quickFilters: Array<{
    value: DeadlineFilter;
    label: string;
    count?: number;
    className: string;
  }> = [
    {
      value: "overdue",
      label: "Overdue",
      count: summary?.overdue,
      className:
        "data-[active=true]:border-destructive/30 data-[active=true]:bg-destructive/10 data-[active=true]:text-destructive",
    },
    {
      value: "today",
      label: "Today’s Deadline",
      count: summary?.dueToday,
      className: "data-[active=true]:border-warning/40 data-[active=true]:bg-warning/15",
    },
    {
      value: "tomorrow",
      label: "Tomorrow’s Deadline",
      count: summary?.dueTomorrow,
      className: "data-[active=true]:border-info/30 data-[active=true]:bg-info/10",
    },
    {
      value: "this_week",
      label: "This Week",
      count: summary?.dueThisWeek,
      className: "data-[active=true]:border-chart-5/30 data-[active=true]:bg-chart-5/10",
    },
    {
      value: "this_month",
      label: "This Month",
      className: "data-[active=true]:border-primary/30 data-[active=true]:bg-accent",
    },
  ];
  const activeFilterCount = [
    filters.from || filters.to,
    filters.year,
    filters.month,
    filters.status,
    filters.priority,
    filters.clientId,
    filters.writerId,
  ].filter(Boolean).length;

  return (
    <section className="card-soft space-y-4 p-4 md:p-5" aria-label="Assignment filters">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(230px,1.5fr)_1fr_0.75fr_1fr_1fr_auto]">
        <label className="relative sm:col-span-2 xl:col-span-1">
          <span className="sr-only">Search assignments</span>
          <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search assignments..."
            className="h-11 rounded-xl pl-10"
          />
        </label>

        <Button
          type="button"
          variant="outline"
          className="relative size-11 rounded-xl px-0 sm:hidden"
          onClick={() => setMobileFiltersOpen((open) => !open)}
          aria-expanded={mobileFiltersOpen}
          aria-label="Show assignment filters"
        >
          <SlidersHorizontal className="size-4" />
          {activeFilterCount > 0 && (
            <span className="absolute -mr-7 -mt-7 grid size-5 place-items-center rounded-full bg-primary text-[10px] text-primary-foreground">
              {activeFilterCount}
            </span>
          )}
        </Button>

        <div className="hidden sm:contents">
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="h-11 justify-start rounded-xl font-normal">
                <CalendarRange className="size-4 text-muted-foreground" />
                {filters.from || filters.to
                  ? `${filters.from ?? "Any"} – ${filters.to ?? "Any"}`
                  : "Date range"}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 space-y-3 p-4">
              <div className="text-sm font-medium">Deadline date range</div>
              <label className="block space-y-1.5 text-xs text-muted-foreground">
                From
                <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
              </label>
              <label className="block space-y-1.5 text-xs text-muted-foreground">
                To
                <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
              </label>
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setFrom("");
                    setTo("");
                    onDateRangeChange(null, null);
                  }}
                >
                  Clear
                </Button>
                <Button size="sm" onClick={() => onDateRangeChange(from || null, to || null)}>
                  Apply
                </Button>
              </div>
            </PopoverContent>
          </Popover>

          <Select
            value={filters.year?.toString() ?? "all"}
            onValueChange={(value) => onYearChange(value === "all" ? null : Number(value))}
          >
            <SelectTrigger className="h-11 rounded-xl">
              <SelectValue placeholder="All years" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All years</SelectItem>
              {(options?.years ?? []).map((year) => (
                <SelectItem key={year} value={year.toString()}>
                  {year}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={filters.month?.toString() ?? "all"}
            onValueChange={(value) => onMonthChange(value === "all" ? null : Number(value))}
          >
            <SelectTrigger className="h-11 rounded-xl">
              <SelectValue placeholder="All months" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All months</SelectItem>
              {MONTHS.map((month, index) => (
                <SelectItem key={month} value={String(index + 1)}>
                  {month}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={filters.status ?? "all"}
            onValueChange={(value) =>
              onUpdate({
                status: value === "all" ? null : (value as AssignmentDashboardStatus),
              })
            }
          >
            <SelectTrigger className="h-11 rounded-xl">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {ASSIGNMENT_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {STATUS_LABEL[status]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button variant="outline" className="h-11 rounded-xl" onClick={onClear}>
            <RotateCcw className="size-4" /> Clear
          </Button>
        </div>
      </div>

      <div className="hidden gap-3 sm:grid sm:grid-cols-3">
        <Select
          value={filters.priority ?? "all"}
          onValueChange={(value) =>
            onUpdate({
              priority: value === "all" ? null : (value as AssignmentDashboardPriority),
            })
          }
        >
          <SelectTrigger className="h-10 rounded-xl">
            <SelectValue placeholder="All priorities" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All priorities</SelectItem>
            {PRIORITIES.map((priority) => (
              <SelectItem key={priority} value={priority} className="capitalize">
                {priority}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={filters.clientId ?? "all"}
          onValueChange={(value) => onUpdate({ clientId: value === "all" ? null : value })}
        >
          <SelectTrigger className="h-10 rounded-xl">
            <SelectValue placeholder="All clients" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All clients</SelectItem>
            {(options?.clients ?? []).map((client) => (
              <SelectItem key={client.id} value={client.id}>
                {client.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={filters.writerId ?? "all"}
          onValueChange={(value) => onUpdate({ writerId: value === "all" ? null : value })}
        >
          <SelectTrigger className="h-10 rounded-xl">
            <SelectValue placeholder="All writers" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All writers</SelectItem>
            {(options?.writers ?? []).map((writer) => (
              <SelectItem key={writer.id} value={writer.id}>
                {writer.writerCode} · {writer.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {mobileFiltersOpen && (
        <div className="space-y-3 rounded-xl border bg-muted/20 p-3 sm:hidden">
          <div className="grid grid-cols-1 gap-2 min-[390px]:grid-cols-2">
            <label className="space-y-1 text-xs text-muted-foreground">
              Deadline from
              <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              Deadline to
              <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
            </label>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => onDateRangeChange(from || null, to || null)}
          >
            Apply date range
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Select
              value={filters.year?.toString() ?? "all"}
              onValueChange={(value) => onYearChange(value === "all" ? null : Number(value))}
            >
              <SelectTrigger>
                <SelectValue placeholder="All years" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All years</SelectItem>
                {(options?.years ?? []).map((year) => (
                  <SelectItem key={year} value={year.toString()}>
                    {year}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={filters.month?.toString() ?? "all"}
              onValueChange={(value) => onMonthChange(value === "all" ? null : Number(value))}
            >
              <SelectTrigger>
                <SelectValue placeholder="All months" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All months</SelectItem>
                {MONTHS.map((month, index) => (
                  <SelectItem key={month} value={String(index + 1)}>
                    {month}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={filters.status ?? "all"}
              onValueChange={(value) =>
                onUpdate({ status: value === "all" ? null : (value as AssignmentDashboardStatus) })
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {ASSIGNMENT_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>
                    {STATUS_LABEL[status]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={filters.priority ?? "all"}
              onValueChange={(value) =>
                onUpdate({
                  priority: value === "all" ? null : (value as AssignmentDashboardPriority),
                })
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="All priorities" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All priorities</SelectItem>
                {PRIORITIES.map((priority) => (
                  <SelectItem key={priority} value={priority} className="capitalize">
                    {priority}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Select
            value={filters.clientId ?? "all"}
            onValueChange={(value) => onUpdate({ clientId: value === "all" ? null : value })}
          >
            <SelectTrigger>
              <SelectValue placeholder="All clients" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All clients</SelectItem>
              {(options?.clients ?? []).map((client) => (
                <SelectItem key={client.id} value={client.id}>
                  {client.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={filters.writerId ?? "all"}
            onValueChange={(value) => onUpdate({ writerId: value === "all" ? null : value })}
          >
            <SelectTrigger>
              <SelectValue placeholder="All writers" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All writers</SelectItem>
              {(options?.writers ?? []).map((writer) => (
                <SelectItem key={writer.id} value={writer.id}>
                  {writer.writerCode} · {writer.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClear}>
              <RotateCcw className="size-4" /> Clear
            </Button>
            <Button type="button" onClick={() => setMobileFiltersOpen(false)}>
              Done
            </Button>
          </div>
        </div>
      )}

      <div className="-mx-1 flex flex-nowrap gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
        {quickFilters.map((item) => (
          <Button
            key={item.value}
            type="button"
            size="sm"
            variant="outline"
            data-active={filters.deadline === item.value}
            className={cn("h-8 shrink-0 rounded-lg text-xs", item.className)}
            onClick={() => onDeadlineChange(filters.deadline === item.value ? "all" : item.value)}
          >
            <CalendarDays className="size-3.5" />
            {item.label}
            {item.count != null && (
              <span className="rounded-full bg-background/80 px-1.5 py-0.5 text-[10px]">
                {item.count}
              </span>
            )}
          </Button>
        ))}
      </div>
    </section>
  );
}
