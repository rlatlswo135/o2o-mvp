import { createFileRoute, redirect } from "@tanstack/react-router";

import { SalesPage } from "@/features/sales/sales-page.tsx";
import { isSupportedMonth } from "@/features/sales/sales.util.ts";

type SalesSearch = { month?: string | undefined };

// 값은 거르지 않고 그대로 받아 beforeLoad가 잘못된 값을 주소에서 지운다
function validateSearch(search: Record<string, unknown>): SalesSearch {
  const { month } = search;
  return {
    month: typeof month === "string" || typeof month === "number" ? String(month) : undefined,
  };
}

export const Route = createFileRoute("/_app/sales")({
  validateSearch,
  beforeLoad: ({ search }) => {
    // 잘못된 달은 이번 달로 조용히 바로잡는다
    if (search.month !== undefined && !isSupportedMonth(search.month)) {
      throw redirect({ to: "/sales", search: {}, replace: true });
    }
  },
  component: SalesPage,
});
