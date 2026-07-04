import { Link } from "@tanstack/react-router";
import { Home, MessageCircle, User } from "lucide-react";
import { cn } from "@/lib/utils";

export function ClientBottomNav({ token, active }: { token: string; active: "home" | "chats" | "profile" }) {
  const items = [
    { key: "home" as const, label: "Home", icon: Home, to: "/client/$token" as const },
    { key: "chats" as const, label: "Chats", icon: MessageCircle, to: "/client/$token/chats" as const },
    { key: "profile" as const, label: "Profile", icon: User, to: "/client/$token/profile" as const },
  ];

  return (
    <nav className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-background/95 backdrop-blur">
      <div className="mx-auto flex max-w-3xl items-center justify-around px-4 py-2">
        {items.map((item) => {
          const isActive = item.key === active;
          const Icon = item.icon;
          return (
            <Link
              key={item.key}
              to={item.to}
              params={{ token }}
              className={cn(
                "flex flex-col items-center gap-1 rounded-xl px-4 py-1.5 text-xs font-medium transition-colors",
                isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className={cn("size-5", isActive && "fill-foreground/10")} />
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
