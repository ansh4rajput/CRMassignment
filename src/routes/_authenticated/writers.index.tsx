import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Plus, Search } from "lucide-react";
import { listWriters } from "@/lib/writerFun/writers.functions";
import { WriterForm } from "@/components/writers/writer-form";
import { WriterList } from "@/components/writers/writer-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogTrigger } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/writers/")({
  head: () => ({ meta: [{ title: "Writers — Assignment CRM" }] }),
  component: WritersPage,
});

function WritersPage() {
  const queryClient = useQueryClient();
  const getWriters = useServerFn(listWriters);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const {
    data: writers = [],
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ["writers-list"],
    queryFn: () => getWriters(),
  });

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return writers;
    return writers.filter(
      (writer) =>
        writer.writer_code.toLowerCase().includes(search) ||
        writer.name.toLowerCase().includes(search) ||
        writer.email.toLowerCase().includes(search),
    );
  }, [query, writers]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Writers</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Create writers and control their private assignment access.
          </p>
        </div>

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button className="h-10 w-full rounded-full px-4 sm:w-auto">
              <Plus className="mr-1.5 size-4" /> New Writer
            </Button>
          </DialogTrigger>
          <WriterForm
            onCreated={() => {
              queryClient.invalidateQueries({ queryKey: ["writers-list"] });
            }}
            onDone={() => setOpen(false)}
          />
        </Dialog>
      </div>

      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search by writer ID, name, or email"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="h-11 rounded-xl pl-10"
        />
      </div>

      <div className="card-soft overflow-hidden">
        {isLoading ? (
          <div className="grid place-items-center p-12">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : isError ? (
          <div className="p-8 text-center">
            <p className="font-medium text-destructive">Unable to load writers</p>

            <p className="mt-2 text-sm text-muted-foreground">
              {error instanceof Error
                ? error.message
                : "Check the Supabase Writer migration and server terminal."}
            </p>
          </div>
        ) : (
          <WriterList writers={filtered} />
        )}
      </div>
    </div>
  );
}
