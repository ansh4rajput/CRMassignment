import { useEffect, useState } from "react";
import { BellRing, FileText, Loader2, MessageCircle, UserRound } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  getPushConfiguration,
  getPushNotificationHistory,
  savePushSubscription,
  sendTestPushNotification,
  type PushHistoryItem,
} from "@/lib/push-notifications.functions";
import { formatRelative } from "@/lib/format";

type PushRole = "staff" | "client" | "writer" | "partner";

function urlBase64ToUint8Array(value: string) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  return Uint8Array.from([...raw].map((character) => character.charCodeAt(0)));
}

function playNotificationSound(category: PushHistoryItem["category"] = "test") {
  const context = new window.AudioContext();
  const patterns: Record<PushHistoryItem["category"], number[]> = {
    client_message: [620, 760],
    writer_message: [520, 520, 720],
    partner_message: [660, 820, 980],
    admin_message: [880, 1040],
    assignment: [520, 720, 980],
    file: [700, 900, 700],
    test: [740, 980],
  };
  const notes = patterns[category] ?? patterns.test;

  notes.forEach((frequency, index) => {
    const start = context.currentTime + index * 0.13;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = category === "writer_message" ? "triangle" : "sine";
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.13, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.11);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.12);
  });

  window.setTimeout(() => void context.close(), notes.length * 130 + 150);
}

const CATEGORY_LABEL: Record<PushHistoryItem["category"], string> = {
  client_message: "Client",
  writer_message: "Writer",
  partner_message: "Partner",
  admin_message: "Admin",
  assignment: "Assignment",
  file: "File",
  test: "System",
};

function HistoryIcon({ category }: { category: PushHistoryItem["category"] }) {
  if (category === "file") return <FileText className="size-4" />;
  if (category === "assignment") return <BellRing className="size-4" />;
  if (
    category === "client_message" ||
    category === "writer_message" ||
    category === "partner_message"
  ) {
    return <UserRound className="size-4" />;
  }
  return <MessageCircle className="size-4" />;
}

export function PushNotificationManager({ role, token }: { role: PushRole; token?: string }) {
  const queryClient = useQueryClient();
  const getConfiguration = useServerFn(getPushConfiguration);
  const getHistory = useServerFn(getPushNotificationHistory);
  const saveSubscription = useServerFn(savePushSubscription);
  const sendTest = useServerFn(sendTestPushNotification);
  const [publicKey, setPublicKey] = useState("");
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);

  const history = useQuery({
    queryKey: ["push-notification-history", role, token],
    queryFn: () => getHistory({ data: { role, token } }),
    enabled,
    refetchInterval: 30_000,
  });

  useEffect(() => {
    const canPush =
      "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    setSupported(canPush);
    if (!canPush) return;

    let active = true;
    void (async () => {
      try {
        const configuration = await getConfiguration({ data: { role, token } });
        if (!active || !configuration.configured) return;
        setPublicKey(configuration.publicKey);
        const registration = await navigator.serviceWorker.register("/push-sw.js");
        const subscription = await registration.pushManager.getSubscription();
        if (active && subscription && Notification.permission === "granted") setEnabled(true);
      } catch (error) {
        console.error("Unable to initialize browser notifications", error);
      }
    })();

    const handlePush = (event: MessageEvent) => {
      if (event.data?.type !== "CRM_PUSH_RECEIVED") return;
      void queryClient.invalidateQueries({
        queryKey: ["push-notification-history", role, token],
      });
      if (role === "staff") {
        void queryClient.invalidateQueries({ queryKey: ["staff-message-inbox"] });
      } else {
        void queryClient.invalidateQueries({ queryKey: [role, "portal-message-inbox", token] });
        if (role === "writer") {
          void queryClient.invalidateQueries({ queryKey: ["writer-portal", token] });
        } else if (role === "partner") {
          void queryClient.invalidateQueries({ queryKey: ["partner-support", token] });
        }
      }
      if (document.visibilityState === "visible") {
        playNotificationSound(event.data.payload?.category);
        toast(event.data.payload?.title ?? "New notification", {
          description: event.data.payload?.body,
        });
      }
    };
    navigator.serviceWorker.addEventListener("message", handlePush);
    return () => {
      active = false;
      navigator.serviceWorker.removeEventListener("message", handlePush);
    };
  }, [getConfiguration, queryClient, role, token]);

  async function enableNotifications() {
    if (!publicKey) {
      toast.error("Push notifications are not configured on the server yet");
      return;
    }

    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        toast.error("Notifications are blocked. Allow them in your browser site settings.");
        return;
      }

      const registration = await navigator.serviceWorker.register("/push-sw.js");
      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
        }));
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) {
        throw new Error("The browser returned an incomplete push subscription");
      }

      await saveSubscription({
        data: {
          role,
          token,
          endpoint: json.endpoint,
          p256dh: json.keys.p256dh,
          auth: json.keys.auth,
          userAgent: navigator.userAgent,
        },
      });
      setEnabled(true);
      toast.success("Browser notifications and sound are enabled");
      await sendTest({ data: { role, token } });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to enable notifications");
    } finally {
      setBusy(false);
    }
  }

  if (!supported || !publicKey) return null;

  if (enabled) {
    return (
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="fixed bottom-20 right-4 z-50 size-11 rounded-full bg-background shadow-lg md:bottom-6 md:right-6"
            aria-label="Notification history"
          >
            <BellRing className="size-4" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          side="top"
          className="mr-4 w-[min(23rem,calc(100vw-2rem))] overflow-hidden p-0 md:mr-6"
        >
          <div className="border-b px-4 py-3">
            <div className="font-semibold">Notification history</div>
            <div className="text-xs text-muted-foreground">Your latest alerts on this account.</div>
          </div>
          <div className="max-h-96 overflow-y-auto">
            {history.isLoading ? (
              <div className="grid place-items-center py-10">
                <Loader2 className="size-5 animate-spin text-muted-foreground" />
              </div>
            ) : history.data?.length ? (
              history.data.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => window.location.assign(item.url)}
                  className="flex w-full gap-3 border-b px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-muted/60"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                    <HistoryIcon category={item.category} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-2">
                      <span className="truncate text-sm font-semibold">{item.title}</span>
                      <span className="shrink-0 text-[10px] text-muted-foreground">
                        {formatRelative(item.createdAt)}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-wide text-primary">
                      {CATEGORY_LABEL[item.category]}
                    </span>
                    <span className="mt-1 line-clamp-2 block text-xs text-muted-foreground">
                      {item.body}
                    </span>
                  </span>
                </button>
              ))
            ) : (
              <div className="px-5 py-10 text-center text-sm text-muted-foreground">
                No notifications yet.
              </div>
            )}
          </div>
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <Button
      type="button"
      onClick={enableNotifications}
      disabled={busy}
      className="fixed bottom-20 right-4 z-50 gap-2 rounded-full shadow-lg md:bottom-6 md:right-6"
    >
      {busy ? <Loader2 className="size-4 animate-spin" /> : <BellRing className="size-4" />}
      Enable notifications
    </Button>
  );
}
