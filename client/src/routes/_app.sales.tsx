import { createFileRoute, redirect } from "@tanstack/react-router";

import { SalesPage } from "@/features/sales/sales-page.tsx";
import { isSupportedMonth } from "@/features/sales/sales.util.ts";

type SalesSearch = { month?: string | undefined };

// 값은 거르지 않고 그대로 받아 beforeLoad가 잘못된 값을 주소에서 지운다.
// 빠진 값만 undefined다. true·null·중복(배열)처럼 문자열이 아닌 값은 틀린 달로 넘긴다
function validateSearch(search: Record<string, unknown>): SalesSearch {
  const { month } = search;
  if (month === undefined) return { month: undefined };
  return { month: typeof month === "string" || typeof month === "number" ? String(month) : "" };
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
