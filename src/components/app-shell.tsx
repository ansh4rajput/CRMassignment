import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  ClipboardList,
  Users,
  PenTool,
  Settings as SettingsIcon,
  LogOut,
  GraduationCap,
  WholeWord,
  BadgeDollarSign,
  CircleDollarSign,
  MessageSquare,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { logout } from "@/lib/staff-auth.functions";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ThemeMenu } from "@/components/theme-menu";
import { PushNotificationManager } from "@/components/push-notification-manager";
import { SidebarMessagePreview } from "@/components/sidebar-message-preview";
import { getStaffMessageInbox } from "@/features/message-inbox/message-inbox.functions";
import type { ReactNode } from "react";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/clients", label: "Clients", icon: Users },
  { to: "/writers", label: "Writers", icon: PenTool },
  { to: "/assignments", label: "Assignments", icon: ClipboardList },
  { to: "/word-count", label: "Word Count", icon: WholeWord },
  { to: "/partners", label: "Partners", icon: BadgeDollarSign },
  { to: "/messages", label: "Messages", icon: MessageSquare },
  { to: "/payments", label: "Payments", icon: CircleDollarSign },
  { to: "/settings", label: "Settings", icon: SettingsIcon },
] as const;

export function AppShell({
  children,
  userEmail,
  userId,
}: {
  children: ReactNode;
  userEmail?: string | null;
  userId?: string | null;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const doLogout = useServerFn(logout);
  const loadMessageInbox = useServerFn(getStaffMessageInbox);
  const messageInbox = useQuery({
    queryKey: ["staff-message-inbox", "menu", "all"],
    queryFn: () => loadMessageInbox({ data: { type: "all", search: "", page: 1, pageSize: 6 } }),
    refetchInterval: 15_000,
  });
  const unreadMessageCount = messageInbox.data?.unread.all ?? 0;

  async function signOut() {
    await doLogout();
    window.location.href = "/auth";
  }

  return (
    <div className="min-h-screen bg-background">
      <PushNotificationManager role="staff" />
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-border bg-sidebar md:flex">
        <div className="flex h-16 items-center gap-2.5 px-6">
          <div className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
            <img src="/images/logo.jpeg" className="size-9" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold">Assignment CRM</div>
            <div className="text-xs text-muted-foreground">Client portal</div>
          </div>
        </div>
        <nav className="flex-1 space-y-1 px-3 py-4">
          {NAV.map((item) => {
            const active = pathname === item.to || pathname.startsWith(item.to + "/");
            const Icon = item.icon;
            return (
              <div
                key={item.to}
                className={cn(item.to === "/messages" && "group/messages relative")}
              >
                <Link
                  to={item.to}
                  aria-label={
                    item.to === "/messages" && unreadMessageCount > 0
                      ? `Messages, ${unreadMessageCount} unread`
                      : undefined
                  }
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                    active
                      ? "bg-accent text-accent-foreground"
                      : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                  )}
                >
                  <Icon className="size-4" />
                  <span className="flex-1">{item.label}</span>
                  {item.to === "/messages" && unreadMessageCount > 0 && (
                    <span className="grid min-w-5 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-5 text-primary-foreground">
                      {unreadMessageCount > 99 ? "99+" : unreadMessageCount}
                    </span>
                  )}
                </Link>
                {item.to === "/messages" && (
                  <SidebarMessagePreview
                    messages={messageInbox.data?.items ?? []}
                    unreadCount={unreadMessageCount}
                    isLoading={messageInbox.isLoading}
                    isError={messageInbox.isError}
                  />
                )}
              </div>
            );
          })}
        </nav>
        <div className="border-t border-border p-4">
          <div className="mb-2 truncate text-xs text-muted-foreground">{userEmail}</div>
          <div className="mb-2">
            <ThemeMenu showLabel identityKey={userId ?? undefined} />
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start gap-2"
            onClick={signOut}
          >
            <LogOut className="size-4" /> Sign out
          </Button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border bg-background/80 px-4 backdrop-blur md:hidden">
        <div className="flex items-center gap-2">
          <div className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
            <GraduationCap className="size-4" />
          </div>
          <span className="text-sm font-semibold">Assignment CRM</span>
        </div>
        <div className="flex items-center gap-2">
          <ThemeMenu identityKey={userId ?? undefined} />
          <Button variant="ghost" size="sm" onClick={signOut}>
            <LogOut className="size-4" />
          </Button>
        </div>
      </header>

      <main className="md:pl-64 md:pb-0 pb-20">
        <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-10">{children}</div>
      </main>

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex overflow-x-auto border-t border-border bg-background/95 backdrop-blur md:hidden">
        {NAV.map((item) => {
          const active = pathname === item.to || pathname.startsWith(item.to + "/");
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                "flex min-w-[4.5rem] flex-1 flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium",
                active ? "text-foreground" : "text-muted-foreground",
              )}
            >
              <Icon className="size-5" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
