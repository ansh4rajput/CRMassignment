import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { parseDashboardSearch } from "@/features/admin-dashboard/admin-dashboard.filters";
import { useState } from "react";
import { login } from "@/lib/staff-auth.functions";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GraduationCap, Loader2 } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Assignment CRM" },
      { name: "description", content: "Staff sign in to Assignment CRM." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const doLogin = useServerFn(login);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await doLogin({ data: { email, password } });
      toast.success("Welcome back");
      navigate({ to: "/dashboard", search: parseDashboardSearch({}) });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center">
          <div className="grid size-14 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-[var(--shadow-elevated)]">
            <GraduationCap className="size-7" />
          </div>
          <h1 className="mt-5 text-2xl font-semibold tracking-tight">Assignment CRM</h1>
          <p className="mt-1 text-sm text-muted-foreground">Staff sign in</p>
        </div>

        <form onSubmit={onSubmit} className="card-elevated space-y-4 p-6">
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11 rounded-xl"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              required
              minLength={6}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11 rounded-xl"
            />
          </div>
          <Button
            type="submit"
            disabled={loading}
            className="h-11 w-full rounded-xl text-sm font-medium"
          >
            {loading && <Loader2 className="mr-2 size-4 animate-spin" />}
            Sign in
          </Button>
        </form>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Clients don't sign in — they get a private secure link.
        </p>
      </div>
    </div>
  );
}
