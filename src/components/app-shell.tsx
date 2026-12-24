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
  Menu,
  MessageSquare,
  MoreHorizontal,
  History,
  Trash2,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { logout } from "@/lib/staff-auth.functions";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ThemeMenu } from "@/components/theme-menu";
import { PushNotificationManager } from "@/components/push-notification-manager";
import { SidebarMessagePreview } from "@/components/sidebar-message-preview";
import { getStaffMessageInbox } from "@/features/message-inbox/message-inbox.functions";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useState, type ReactNode } from "react";
import { PresenceHeartbeat } from "@/components/presence-heartbeat";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/clients", label: "Clients", icon: Users },
  { to: "/writers", label: "Writers", icon: PenTool },
  { to: "/assignments", label: "Assignments", icon: ClipboardList },
  { to: "/word-count", label: "Word Count", icon: WholeWord },
  { to: "/partners", label: "Partners", icon: BadgeDollarSign },
  { to: "/messages", label: "Messages", icon: MessageSquare },
  { to: "/payments", label: "Payments", icon: CircleDollarSign },
  { to: "/activity-log", label: "Activity Log", icon: History },
  { to: "/recycle-bin", label: "Recycle Bin", icon: Trash2 },
  { to: "/settings", label: "Settings", icon: SettingsIcon },
] as const;

const MOBILE_NAV = NAV.filter((item) =>
  ["/dashboard", "/clients", "/assignments", "/messages"].includes(item.to),
);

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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const currentPage = NAV.find(
    (item) => pathname === item.to || pathname.startsWith(item.to + "/"),
  );
  const moreIsActive = !MOBILE_NAV.some(
    (item) => pathname === item.to || pathname.startsWith(item.to + "/"),
  );

  async function signOut() {
    await doLogout();
    window.location.href = "/auth";
  }

  return (
    <div className="min-h-screen bg-background">
      <PresenceHeartbeat role="staff" />
      <PushNotificationManager role="staff" />
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-border bg-sidebar md:flex">
        <div className="flex h-16 shrink-0 items-center gap-2.5 px-6">
          <div className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
            <img src="/images/logo.jpeg" className="size-9" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold">Assignment CRM</div>
            <div className="text-xs text-muted-foreground">Client portal</div>
          </div>
        </div>
        <nav className="min-h-0 min-w-0 flex-1 space-y-1 overflow-x-hidden overflow-y-auto px-3 py-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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
        <div className="shrink-0 border-t border-border p-4">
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
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-semibold">
              {currentPage?.label ?? "Assignment CRM"}
            </div>
            <div className="text-[10px] text-muted-foreground">Admin workspace</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ThemeMenu identityKey={userId ?? undefined} />
          <Button
            variant="ghost"
            size="icon"
            className="size-10 rounded-full"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open admin menu"
          >
            <Menu className="size-5" />
          </Button>
        </div>
      </header>

      <main className="pb-24 md:pb-0 md:pl-64">
        <div className="mx-auto max-w-6xl px-3 py-5 min-[390px]:px-4 md:px-8 md:py-10">
          {children}
        </div>
      </main>

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <div className="grid grid-cols-5">
          {MOBILE_NAV.map((item) => {
            const active = pathname === item.to || pathname.startsWith(item.to + "/");
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "relative flex min-h-16 flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] font-medium",
                  active ? "text-foreground" : "text-muted-foreground",
                )}
              >
                <span
                  className={cn(
                    "grid size-8 place-items-center rounded-full",
                    active && "bg-primary/10 text-primary",
                  )}
                >
                  <Icon className="size-5" />
                </span>
                <span>{item.label}</span>
                {item.to === "/messages" && unreadMessageCount > 0 ? (
                  <span className="absolute left-1/2 top-1 ml-1 grid min-w-5 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-5 text-primary-foreground">
                    {unreadMessageCount > 99 ? "99+" : unreadMessageCount}
                  </span>
                ) : null}
              </Link>
            );
          })}
          <button
            type="button"
            className={cn(
              "flex min-h-16 flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] font-medium",
              moreIsActive ? "text-foreground" : "text-muted-foreground",
            )}
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open more admin navigation options"
          >
            <span
              className={cn(
                "grid size-8 place-items-center rounded-full",
                moreIsActive && "bg-primary/10 text-primary",
              )}
            >
              <MoreHorizontal className="size-5" />
            </span>
            <span>More</span>
          </button>
        </div>
      </nav>

      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent
          side="bottom"
          className="max-h-[88dvh] overflow-y-auto rounded-t-3xl p-0 md:hidden"
        >
          <SheetHeader className="border-b px-5 pb-4 pt-5 text-left">
            <SheetTitle>Admin menu</SheetTitle>
            <p className="truncate pr-8 text-xs text-muted-foreground">{userEmail}</p>
          </SheetHeader>
          <div className="grid grid-cols-2 gap-2 p-4">
            {NAV.map((item) => {
              const active = pathname === item.to || pathname.startsWith(item.to + "/");
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    "relative flex min-h-14 items-center gap-3 rounded-2xl border px-3 py-2.5 text-sm font-medium",
                    active
                      ? "border-primary/30 bg-primary/10 text-primary"
                      : "border-border bg-card text-card-foreground",
                  )}
                >
                  <Icon className="size-5 shrink-0" />
                  <span className="min-w-0 truncate">{item.label}</span>
                  {item.to === "/messages" && unreadMessageCount > 0 ? (
                    <span className="ml-auto grid min-w-5 place-items-center rounded-full bg-primary px-1 text-[10px] leading-5 text-primary-foreground">
                      {unreadMessageCount > 99 ? "99+" : unreadMessageCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>
          <div className="space-y-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <ThemeMenu showLabel identityKey={userId ?? undefined} />
            <Button
              variant="outline"
              className="h-11 w-full justify-center rounded-xl"
              onClick={signOut}
            >
              <LogOut className="size-4" /> Sign out
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
