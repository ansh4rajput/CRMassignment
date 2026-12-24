import type { QueryClient } from "@tanstack/react-query";

/**
 * Any mutation that changes an assignment's status, writer, or existence
 * affects the Assignments list, Writer portal, and every admin dashboard card
 * (status breakdown, needs attention, deadlines, workload, payments).
 * Call this after such mutations so those views refresh instead of going
 * stale until a manual page reload.
 */
export function invalidateAssignmentDashboards(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ["assignments", "dashboard"] }),
    queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] }),
    queryClient.invalidateQueries({ queryKey: ["writer-portal"] }),
    queryClient.invalidateQueries({ queryKey: ["crm-recycle"] }),
    queryClient.invalidateQueries({ queryKey: ["crm-activity"] }),
    queryClient.invalidateQueries({ queryKey: ["clients"] }),
  ]);
}
