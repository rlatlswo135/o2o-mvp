import { createFileRoute } from "@tanstack/react-router";

import { StaffPage } from "@/features/staff/staff-page.tsx";
import { staffQueries } from "@/features/staff/staff.api.ts";

export const Route = createFileRoute("/_app/staff")({
  loader: ({ context }) => context.queryClient.prefetchQuery(staffQueries.list()),
  component: StaffPage,
});
