import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getClientPortal, getClientPortalMessages, sendClientPortalMessage } from "@/lib/portal.functions";
import { ChatPanel, type ChatMessage } from "@/components/chat-panel";
import { ClientBottomNav } from "@/components/client-bottom-nav";
import { Loader2 } from "lucide-react";

export const Route = createFileRoute("/client/$token/chats")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Chats — Assignment CRM" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ClientChatsPage,
});

function ClientChatsPage() {
  const { token } = Route.useParams();
  const fetchPortal = useServerFn(getClientPortal);
  const getMessages = useServerFn(getClientPortalMessages);
  const doSendMessage = useServerFn(sendClientPortalMessage);

  const { data, isLoading } = useQuery({
    queryKey: ["client-portal", token],
    queryFn: () => fetchPortal({ data: { token } }),
  });

  const { data: messages = [], refetch: refetchMessages } = useQuery({
    queryKey: ["client-portal-messages", token],
    queryFn: (): Promise<ChatMessage[]> => getMessages({ data: { token } }) as Promise<ChatMessage[]>,
    refetchInterval: 8000,
    enabled: !!data,
  });

  if (isLoading || !data) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-24">
      <header className="border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto max-w-3xl px-4 py-4">
          <h1 className="text-xl font-semibold tracking-tight">Chats</h1>
          <p className="text-xs text-muted-foreground">Message us anytime, about anything.</p>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-6">
        <ChatPanel
          me={{ type: "client", name: data.client.name }}
          initialMessages={messages}
          refetch={refetchMessages}
          send={async (body) => {
            await doSendMessage({ data: { token, body } });
          }}
        />
      </main>

      <ClientBottomNav token={token} active="chats" />
    </div>
  );
}
