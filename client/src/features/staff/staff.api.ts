import type { StaffActiveInput, StaffMember } from "@o2o/shared/contracts";
import type { QueryClient } from "@tanstack/react-query";

import { isDefinedError, safe } from "@orpc/client";
import { queryOptions } from "@tanstack/react-query";

import { api } from "@/shared/api/api.ts";

export const staffQueries = {
  all: () => ["staff"] as const,
  list: () =>
    queryOptions({
      queryKey: [...staffQueries.all(), "list"],
      queryFn: ({ signal }) => api.staff.list(undefined, { signal }),
    }),
};

export const staffMutationKeys = {
  all: () => [...staffQueries.all(), "mutation"] as const,
  setActive: () => [...staffMutationKeys.all(), "set-active"] as const,
};

export type SetStaffActiveResult = { kind: "updated"; member: StaffMember } | { kind: "failed" };

// 쓰지 않음·다시 쓰기 후 목록 반영. 실패하면 행은 바뀌기 전 그대로다
export async function setStaffActive(
  queryClient: QueryClient,
  input: StaffActiveInput,
): Promise<SetStaffActiveResult> {
  const { queryKey } = staffQueries.list();
  const { error, data: member } = await safe(api.staff.setActive(input));
  if (error) {
    // 이미 없는 담당자·기본 담당자로 거절됐다면 화면 목록이 낡은 것이라 다시 불러온다
    if (isDefinedError(error)) void queryClient.invalidateQueries({ queryKey });
    return { kind: "failed" };
  }

  // 늦게 온 이전 조회가 덮지 않게 취소 후 반영하고 재조회
  await queryClient.cancelQueries({ queryKey });
  queryClient.setQueryData(queryKey, (current) =>
    current?.map((existing) => (existing.id === member.id ? member : existing)),
  );
  await queryClient.invalidateQueries({ queryKey });
  return { kind: "updated", member };
}
