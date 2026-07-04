import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getClientPortal, getClientPortalMessages, sendClientPortalMessage } from "@/lib/portal.functions";
import { StatusBadge } from "@/components/status-badge";
import { ChatPanel, type ChatMessage } from "@/components/chat-panel";
import { formatDate, formatPrice } from "@/lib/format";
import { GraduationCap, ArrowRight, Loader2 } from "lucide-react";

export const Route = createFileRoute("/client/$token/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Your Portal — Assignment CRM" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ClientPortalPage,
});

function ClientPortalPage() {
  const { token } = Route.useParams();
  const fetchPortal = useServerFn(getClientPortal);
  const getMessages = useServerFn(getClientPortalMessages);
  const doSendMessage = useServerFn(sendClientPortalMessage);

  const { data, isLoading, error } = useQuery({
    queryKey: ["client-portal", token],
    queryFn: () => fetchPortal({ data: { token } }),
  });

  const { data: messages = [], refetch: refetchMessages } = useQuery({
    queryKey: ["client-portal-messages", token],
    queryFn: (): Promise<ChatMessage[]> => getMessages({ data: { token } }) as Promise<ChatMessage[]>,
    refetchInterval: 8000,
    enabled: !!data,
  });

  if (isLoading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="grid min-h-screen place-items-center px-4">
        <div className="max-w-sm text-center">
          <h1 className="text-xl font-semibold">This link doesn't work</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            The link may be incorrect or has been revoked. Please contact us for a new one.
          </p>
        </div>
      </div>
    );
  }

  const firstName = data.client.name.split(" ")[0];

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
              <GraduationCap className="size-5" />
            </div>
            <div>
              <div className="text-sm font-semibold">Assignment CRM</div>
              <div className="text-xs text-muted-foreground">Your workspace</div>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-8 px-4 py-8 md:py-12">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Hello, {firstName} <span aria-hidden>👋</span></h1>
          <p className="mt-2 text-sm text-muted-foreground">Here's everything we're working on together.</p>
        </div>

        <section className="space-y-3">
          <h2 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Chat with us</h2>
          <ChatPanel
            me={{ type: "client", name: data.client.name }}
            initialMessages={messages}
            refetch={refetchMessages}
            send={async (body) => {
              await doSendMessage({ data: { token, body } });
            }}
          />
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Your assignments</h2>
          {data.assignments.length === 0 && (
            <div className="card-soft p-8 text-center text-sm text-muted-foreground">
              No assignments yet. We'll add them here as we start.
            </div>
          )}
          <div className="grid gap-3">
            {data.assignments.map((a: { id: string; title: string; status: string; deadline: string | null; price: number | null }) => (
              <Link
                key={a.id}
                to="/client/$token/assignment/$aid"
                params={{ token, aid: a.id }}
                className="card-soft group flex items-center justify-between gap-4 p-4 transition-shadow hover:shadow-[var(--shadow-elevated)] md:p-5"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-base font-medium">{a.title}</div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    <StatusBadge status={a.status} />
                    <span>Due {formatDate(a.deadline)}</span>
                    {a.price != null && <span>{formatPrice(a.price)}</span>}
                  </div>
                </div>
                <div className="grid size-9 place-items-center rounded-full bg-accent text-foreground transition-transform group-hover:translate-x-0.5">
                  <ArrowRight className="size-4" />
                </div>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
