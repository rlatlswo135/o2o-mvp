import type {
  StaffActiveInput,
  StaffInput,
  StaffMember,
  StaffUpdateInput,
} from "@o2o/shared/contracts";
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
  create: () => [...staffMutationKeys.all(), "create"] as const,
  update: () => [...staffMutationKeys.all(), "update"] as const,
  setActive: () => [...staffMutationKeys.all(), "set-active"] as const,
};

// duplicate: 같은 이름의 담당자가 있다(쓰지 않는 담당자 포함)
type StaffSaveFailure = { kind: "duplicate" } | { kind: "failed" };

export type RegisterStaffResult = { kind: "created"; member: StaffMember } | StaffSaveFailure;

// 등록 후 목록 반영. 서버 순서(기본 담당자 → 등록 순)대로 끝에 붙인다
export async function registerStaff(
  queryClient: QueryClient,
  input: StaffInput,
): Promise<RegisterStaffResult> {
  const { error, data: member } = await safe(api.staff.create(input));
  if (error) {
    return isDefinedError(error) && error.code === "CONFLICT"
      ? { kind: "duplicate" }
      : { kind: "failed" };
  }

  // 늦게 온 이전 조회가 덮지 않게 취소 후 반영하고 재조회
  const { queryKey } = staffQueries.list();
  await queryClient.cancelQueries({ queryKey });
  queryClient.setQueryData(queryKey, (current) => [
    ...(current ?? []).filter((existing) => existing.id !== member.id),
    member,
  ]);
  await queryClient.invalidateQueries({ queryKey });
  return { kind: "created", member };
}

export type RenameStaffResult = { kind: "updated"; member: StaffMember } | StaffSaveFailure;

// 이름 수정 후 목록 반영
export async function renameStaff(
  queryClient: QueryClient,
  input: StaffUpdateInput,
): Promise<RenameStaffResult> {
  const { queryKey } = staffQueries.list();
  const { error, data: member } = await safe(api.staff.update(input));
  if (error) {
    if (!isDefinedError(error)) return { kind: "failed" };
    if (error.code === "CONFLICT") return { kind: "duplicate" };
    // 담당자는 지우지 않아 404는 낡은 화면뿐이다. 목록을 다시 불러온다
    void queryClient.invalidateQueries({ queryKey });
    return { kind: "failed" };
  }

  await queryClient.cancelQueries({ queryKey });
  queryClient.setQueryData(queryKey, (current) => replaceMember(current, member));
  await queryClient.invalidateQueries({ queryKey });
  return { kind: "updated", member };
}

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
  queryClient.setQueryData(queryKey, (current) => replaceMember(current, member));
  await queryClient.invalidateQueries({ queryKey });
  return { kind: "updated", member };
}

const replaceMember = (current: StaffMember[] | undefined, member: StaffMember) =>
  current?.map((existing) => (existing.id === member.id ? member : existing));
