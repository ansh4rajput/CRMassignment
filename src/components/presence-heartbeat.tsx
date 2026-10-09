import { useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { recordPresenceHeartbeat } from "@/lib/chat-presence.functions";

type PresenceRole = "staff" | "client" | "writer";

export function PresenceHeartbeat({ role, token }: { role: PresenceRole; token?: string }) {
  const recordHeartbeat = useServerFn(recordPresenceHeartbeat);

  useEffect(() => {
    const heartbeat = () => {
      if (document.visibilityState !== "visible") return;
      void recordHeartbeat({ data: { role, token } }).catch(() => undefined);
    };

    heartbeat();
    const interval = window.setInterval(heartbeat, 20_000);
    const handleVisibility = () => heartbeat();
    window.addEventListener("focus", heartbeat);
    window.addEventListener("online", heartbeat);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", heartbeat);
      window.removeEventListener("online", heartbeat);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [recordHeartbeat, role, token]);

  return null;
}
