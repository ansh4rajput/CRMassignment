import { useCallback, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getConversationActivity, setConversationTyping } from "@/lib/chat-presence.functions";

export interface ConversationActivityConfig {
  role: "staff" | "client" | "writer";
  token?: string;
  assignmentId: string;
  conversation: "client" | "writer";
}

export function useConversationActivity(config?: ConversationActivityConfig) {
  const loadActivity = useServerFn(getConversationActivity);
  const updateTyping = useServerFn(setConversationTyping);
  const role = config?.role;
  const token = config?.token;
  const assignmentId = config?.assignmentId;
  const conversation = config?.conversation;
  const typingRef = useRef(false);
  const lastTypingUpdateRef = useRef(0);
  const stopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activity = useQuery({
    queryKey: ["conversation-activity", role, token, assignmentId, conversation],
    queryFn: () =>
      loadActivity({
        data: {
          role: role!,
          token,
          assignmentId: assignmentId!,
          conversation: conversation!,
        },
      }),
    enabled: Boolean(role && assignmentId && conversation),
    refetchInterval: 1_500,
    refetchIntervalInBackground: false,
    staleTime: 1_000,
  });

  const publishTyping = useCallback(
    (typing: boolean) => {
      if (!role || !assignmentId || !conversation) return;
      typingRef.current = typing;
      lastTypingUpdateRef.current = Date.now();
      void updateTyping({
        data: { role, token, assignmentId, conversation, typing },
      }).catch(() => undefined);
    },
    [assignmentId, conversation, role, token, updateTyping],
  );

  const stopTyping = useCallback(() => {
    if (stopTimerRef.current) clearTimeout(stopTimerRef.current);
    stopTimerRef.current = null;
    if (typingRef.current) publishTyping(false);
  }, [publishTyping]);

  const reportInput = useCallback(
    (hasText: boolean) => {
      if (!hasText) {
        stopTyping();
        return;
      }

      const now = Date.now();
      if (!typingRef.current || now - lastTypingUpdateRef.current > 2_500) {
        publishTyping(true);
      }
      if (stopTimerRef.current) clearTimeout(stopTimerRef.current);
      stopTimerRef.current = setTimeout(stopTyping, 3_000);
    },
    [publishTyping, stopTyping],
  );

  useEffect(
    () => () => {
      if (stopTimerRef.current) clearTimeout(stopTimerRef.current);
      if (typingRef.current) publishTyping(false);
    },
    [publishTyping],
  );

  return {
    activity: activity.data,
    isLoading: activity.isLoading,
    reportInput,
    stopTyping,
  };
}
