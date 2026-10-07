import type { ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  CircleDollarSign,
  CreditCard,
  Headphones,
  LayoutDashboard,
  UserRound,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PushNotificationManager } from "@/components/push-notification-manager";
import { ThemeMenu } from "@/components/theme-menu";
import { cn } from "@/lib/utils";

export function PartnerShell({
  token,
  name,
  code,
  children,
}: {
  token: string;
  name: string;
  code: string;
  children: ReactNode;
}) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const navigation = [
    { to: "/partner/$token/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/partner/$token/clients", label: "My Clients", icon: Users },
    { to: "/partner/$token/commissions", label: "Commissions", icon: CircleDollarSign },
    { to: "/partner/$token/payments", label: "Payments", icon: CreditCard },
    { to: "/partner/$token/contact-admin", label: "Contact Admin", icon: Headphones },
    { to: "/partner/$token/profile", label: "Profile", icon: UserRound },
  ] as const;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <PushNotificationManager role="partner" token={token} />
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-[#111216] text-white md:flex">
        <div className="flex h-20 items-center gap-3 border-b border-white/10 px-6">
          <div className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-amber-300 to-violet-600 font-black text-[#111216]">
            AC
          </div>
          <div>
            <div className="font-semibold">Assignment CRM</div>
            <div className="text-xs text-white/55">Commission Partner</div>
          </div>
        </div>
        <nav className="flex-1 space-y-1 px-3 py-5">
          {navigation.map((item) => {
            const destination = item.to.replace("$token", token);
            const active =
              pathname === destination ||
              pathname.startsWith(`${destination}/`) ||
              (item.label === "My Clients" &&
                (pathname.includes("/client/") || pathname.includes("/assignment/")));
            return (
              <Link
                key={item.label}
                to={item.to}
                params={{ token }}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-gradient-to-r from-violet-700 to-violet-500 text-white shadow-lg shadow-violet-950/30"
                    : "text-white/65 hover:bg-white/10 hover:text-white",
                )}
              >
                <item.icon className="size-4" /> {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-white/10 p-4">
          <div className="rounded-xl bg-white/5 p-3">
            <div className="truncate text-sm font-medium">{name}</div>
            <div className="mt-0.5 text-xs text-amber-300">{code}</div>
          </div>
          <div className="mt-3">
            <ThemeMenu showLabel role="partner" token={token} />
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b bg-background/90 px-4 backdrop-blur md:hidden">
        <div>
          <div className="text-sm font-semibold">Partner Portal</div>
          <div className="text-xs text-muted-foreground">{name}</div>
        </div>
        <div className="flex items-center gap-2">
          <ThemeMenu role="partner" token={token} />
          <Link
            to="/partner/$token/profile"
            params={{ token }}
            className="grid size-9 place-items-center rounded-full border text-violet-700 dark:text-violet-300"
          >
            <UserRound className="size-4" />
          </Link>
        </div>
      </header>

      <main className="pb-20 md:pl-64 md:pb-0">
        <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-10">{children}</div>
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-30 flex overflow-x-auto border-t bg-background/95 backdrop-blur md:hidden">
        {navigation.map((item) => {
          const destination = item.to.replace("$token", token);
          const active =
            pathname === destination ||
            pathname.startsWith(`${destination}/`) ||
            (item.label === "My Clients" &&
              (pathname.includes("/client/") || pathname.includes("/assignment/")));
          return (
            <Link
              key={item.label}
              to={item.to}
              params={{ token }}
              className={cn(
                "flex min-w-[4.5rem] flex-1 flex-col items-center gap-1 py-2 text-[10px]",
                active ? "text-violet-700 dark:text-violet-300" : "text-muted-foreground",
              )}
            >
              <item.icon className="size-4" /> {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
