import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, Loader2, PenTool, Search, Users } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { StatusBadge } from "@/components/status-badge";
import { globalSearch } from "../admin-dashboard.functions";

export function GlobalSearchBar() {
  const search = useServerFn(globalSearch);
  const [text, setText] = useState("");
  const [debounced, setDebounced] = useState("");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(text.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [text]);

  const results = useQuery({
    queryKey: ["global-search", debounced],
    queryFn: () => search({ data: { query: debounced } }),
    enabled: debounced.length > 0,
  });

  const hasResults =
    results.data &&
    (results.data.assignments.length > 0 ||
      results.data.clients.length > 0 ||
      results.data.writers.length > 0);

  return (
    <Popover open={open && debounced.length > 0} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <label className="relative block w-full sm:w-80">
          <span className="sr-only">Search assignments, clients, or writers</span>
          <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            placeholder="Search assignments, clients, or writers..."
            className="h-10 rounded-xl pl-10"
          />
        </label>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[--radix-popover-trigger-width] max-h-96 overflow-y-auto p-2"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        {results.isLoading ? (
          <div className="grid place-items-center p-6">
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          </div>
        ) : !hasResults ? (
          <div className="p-4 text-center text-sm text-muted-foreground">No matches found.</div>
        ) : (
          <div className="space-y-3">
            {results.data!.assignments.length > 0 && (
              <div>
                <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  <ClipboardList className="size-3" /> Assignments
                </div>
                {results.data!.assignments.map((a) => (
                  <Link
                    key={a.id}
                    to="/assignments/$id"
                    params={{ id: a.id }}
                    onClick={() => setOpen(false)}
                    className="flex items-center justify-between gap-2 rounded-lg px-2 py-2 text-sm hover:bg-accent"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{a.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {a.clientName}
                      </span>
                    </span>
                    <StatusBadge status={a.status} />
                  </Link>
                ))}
              </div>
            )}
            {results.data!.clients.length > 0 && (
              <div>
                <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  <Users className="size-3" /> Clients
                </div>
                {results.data!.clients.map((c) => (
                  <Link
                    key={c.id}
                    to="/clients/$id"
                    params={{ id: c.id }}
                    onClick={() => setOpen(false)}
                    className="flex items-center justify-between gap-2 rounded-lg px-2 py-2 text-sm hover:bg-accent"
                  >
                    <span className="truncate font-medium">{c.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{c.phone}</span>
                  </Link>
                ))}
              </div>
            )}
            {results.data!.writers.length > 0 && (
              <div>
                <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  <PenTool className="size-3" /> Writers
                </div>
                {results.data!.writers.map((w) => (
                  <Link
                    key={w.id}
                    to="/writers/$id"
                    params={{ id: w.id }}
                    onClick={() => setOpen(false)}
                    className="flex items-center justify-between gap-2 rounded-lg px-2 py-2 text-sm hover:bg-accent"
                  >
                    <span className="truncate font-medium">{w.name}</span>
                    <span className="shrink-0 font-mono text-xs text-muted-foreground">
                      {w.writerCode}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
