import type { ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { FilePenLine, FolderKanban, LayoutDashboard, LockKeyhole, WholeWord } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PortalMessageInboxMenu } from "@/components/portal-message-inbox-menu";
import { ThemeMenu } from "@/components/theme-menu";
import { PushNotificationManager } from "@/components/push-notification-manager";

export function WriterShell({
  token,
  writerName,
  writerCode,
  children,
  onLock,
}: {
  token: string;
  writerName: string;
  writerCode: string;
  children: ReactNode;
  onLock: () => Promise<void>;
}) {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });

  const navigation = [
    {
      to: "/writer/$token",
      label: "Dashboard",
      icon: LayoutDashboard,
      exact: true,
    },
    {
      to: "/writer/$token/assignments",
      label: "My Assignments",
      icon: FolderKanban,
      exact: false,
    },
    {
      to: "/writer/$token/word-count",
      label: "My Word Count",
      icon: WholeWord,
      exact: false,
    },
    {
      to: "/writer/$token/report-word-count",
      label: "Report Word Count",
      icon: FilePenLine,
      exact: false,
    },
  ] as const;

  return (
    <div className="min-h-screen bg-background">
      <PushNotificationManager role="writer" token={token} />
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-border bg-sidebar md:flex">
        <div className="flex h-16 items-center gap-3 px-5">
          <div className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
            <img src="/images/logo.jpeg" className="size-9" />
          </div>

          <div className="min-w-0">
            <div className="font-semibold">Writer Portal</div>
            <div className="truncate text-xs text-muted-foreground">
              {writerCode} · {writerName}
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4">
          {navigation.map((item) => {
            const destination = item.to.replace("$token", token);

            const active = item.exact
              ? pathname === destination || pathname === `${destination}/`
              : pathname.startsWith(destination);

            const Icon = item.icon;

            return (
              <Link
                key={item.label}
                to={item.to}
                params={{ token }}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium",
                  active
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                )}
              >
                <Icon className="size-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-4">
          <Button variant="ghost" className="w-full justify-start gap-2" onClick={onLock}>
            <LockKeyhole className="size-4" />
            Lock Portal
          </Button>
        </div>
      </aside>

      <header className="flex h-14 items-center justify-between border-b border-border px-4 md:hidden">
        <div>
          <div className="text-sm font-semibold">Writer Portal</div>
          <div className="text-xs text-muted-foreground">
            {writerCode} · {writerName}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <PortalMessageInboxMenu role="writer" token={token} />
          <ThemeMenu role="writer" token={token} />
          <Button variant="ghost" size="sm" onClick={onLock}>
            <LockKeyhole className="size-4" />
          </Button>
        </div>
      </header>

      <main className="md:pl-64">
        <div className="mx-auto hidden max-w-6xl items-center justify-end gap-2 px-8 pt-5 md:flex">
          <PortalMessageInboxMenu role="writer" token={token} />
          <ThemeMenu role="writer" token={token} />
        </div>
        <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:pb-10 md:pt-4">{children}</div>
      </main>
    </div>
  );
}
