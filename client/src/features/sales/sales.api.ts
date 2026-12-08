import type { QueryClient } from "@tanstack/react-query";

import { queryOptions } from "@tanstack/react-query";

import { api } from "@/shared/api/api.ts";

// 한국 날짜(YYYY-MM-DD), 둘 다 포함
export type SalesRange = { from: string; to: string };

export const salesQueries = {
  all: () => ["sales"] as const,
  summary: ({ from, to }: SalesRange) =>
    queryOptions({
      queryKey: [...salesQueries.all(), "summary", from, to],
      queryFn: ({ signal }) => api.sales.summary({ from, to }, { signal }),
    }),
};

// 결제 금액이 바뀌었거나 바뀌었을 수 있을 때 부른다. 낡음 표시만 하면 다음에 열 때 예전 합계가 잠깐 보여 지운다
export function discardSales(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: salesQueries.all() });
}
