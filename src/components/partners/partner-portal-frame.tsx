import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertCircle, Loader2 } from "lucide-react";
import { PartnerShell } from "@/components/partners/partner-shell";
import {
  getPartnerPortalData,
  type PartnerPortalData,
} from "@/features/partner-portal/partner-portal.functions";

export function PartnerPortalFrame({
  token,
  children,
}: {
  token: string;
  children: (data: PartnerPortalData) => ReactNode;
}) {
  const loadPortal = useServerFn(getPartnerPortalData);
  const portal = useQuery({
    queryKey: ["partner-portal", token],
    queryFn: () => loadPortal({ data: { token } }),
    retry: 1,
    staleTime: 30_000,
    refetchInterval: 30_000,
  });

  if (portal.isLoading && !portal.data) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#111216] text-white">
        <Loader2 className="size-7 animate-spin text-amber-300" />
      </div>
    );
  }
  if (!portal.data) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#111216] px-4 text-white">
        <div className="max-w-md text-center">
          <AlertCircle className="mx-auto size-10 text-amber-300" />
          <h1 className="mt-4 text-xl font-semibold">Partner portal unavailable</h1>
          <p className="mt-2 text-sm text-white/60">
            This link is invalid, disabled, or the Partner database migration has not been applied.
          </p>
        </div>
      </div>
    );
  }

  return (
    <PartnerShell token={token} name={portal.data.partner.name} code={portal.data.partner.code}>
      {children(portal.data)}
    </PartnerShell>
  );
}
