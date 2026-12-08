import type {
  PaymentCorrection,
  Reservation,
  ReservationInput,
  ReservationRejection,
} from "@o2o/shared/contracts";
import type { QueryClient, QueryKey } from "@tanstack/react-query";

import { kst } from "@o2o/shared/date";
import { isDefinedError, safe } from "@orpc/client";
import { queryOptions } from "@tanstack/react-query";

import { api, isRejection } from "@/shared/api/api.ts";

import type { CancelInput, CorrectionFormInput, PaymentFormInput } from "./reservations.schema.ts";

import { customerQueries } from "../customers/customers.api.ts";
import { discardSales } from "../sales/sales.api.ts";
import { staffQueries } from "../staff/staff.api.ts";
import { treatmentQueries } from "../treatments/treatments.api.ts";

export type ReservationListParams = { date: string; includeCancelled: boolean };

export const reservationQueries = {
  all: () => ["reservations"] as const,
  lists: () => [...reservationQueries.all(), "list"] as const,
  list: ({ date, includeCancelled }: ReservationListParams) =>
    queryOptions({
      queryKey: [...reservationQueries.lists(), date, includeCancelled],
      // 쿼리 문자열이라 계약은 "true"/"false"를 받는다
      queryFn: ({ signal }) =>
        api.reservations.list({ date, includeCancelled: String(includeCancelled) }, { signal }),
    }),
  // 결제 정정 이력, 최근 것부터
  corrections: (id: number) =>
    queryOptions({
      queryKey: [...reservationQueries.all(), "corrections", id],
      queryFn: ({ signal }) => api.reservations.paymentCorrections({ id }, { signal }),
    }),
};

export const reservationMutationKeys = {
  all: () => [...reservationQueries.all(), "mutation"] as const,
  create: () => [...reservationMutationKeys.all(), "create"] as const,
  update: () => [...reservationMutationKeys.all(), "update"] as const,
  cancel: () => [...reservationMutationKeys.all(), "cancel"] as const,
  recordPayment: () => [...reservationMutationKeys.all(), "recordPayment"] as const,
  correctPayment: () => [...reservationMutationKeys.all(), "correctPayment"] as const,
};

function listParams(queryKey: QueryKey): ReservationListParams | null {
  const [, , date, includeCancelled] = queryKey;
  return typeof date === "string" && typeof includeCancelled === "boolean"
    ? { date, includeCancelled }
    : null;
}

// 서버 목록과 같은 규칙: 그 날짜에 시작한 예약, 시작 시각순, 같으면 ID순
function selectReservations(
  rows: ReadonlyArray<Reservation>,
  { date, includeCancelled }: ReservationListParams,
): Reservation[] {
  const range = kst.parseDate(date)?.dayRange();
  if (!range) return [];
  return rows
    .filter(
      (row) =>
        row.startAt >= range.from &&
        row.startAt < range.to &&
        (includeCancelled || row.cancelledAt === null),
    )
    .toSorted((a, b) => a.startAt - b.startAt || a.id - b.id);
}

type ListChange = { upsert: Reservation } | { remove: number } | null;

// 늦게 온 이전 조회가 덮지 않게 취소한 뒤, 불러온 모든 날짜·취소 포함 목록에 결과를 반영하고 재조회한다.
// 화면에 쓰이는 목록 중 새로 받지 못한 것(실패·오프라인 보류)이 있으면 false.
// 확인한 결과는 캐시에 이미 반영돼 있어 재조회가 실패해도 되돌리지 않는다
async function refreshLists(queryClient: QueryClient, change: ListChange): Promise<boolean> {
  const filters = { queryKey: reservationQueries.lists() };
  await queryClient.cancelQueries(filters);
  if (change) {
    const id = "upsert" in change ? change.upsert.id : change.remove;
    for (const query of queryClient.getQueryCache().findAll(filters)) {
      const params = listParams(query.queryKey);
      if (!params) continue;
      queryClient.setQueryData<Reservation[]>(query.queryKey, (current) => {
        if (!current) return current;
        const others = current.filter((row) => row.id !== id);
        return selectReservations("upsert" in change ? [...others, change.upsert] : others, params);
      });
    }
  }
  // 위의 캐시 반영도 받은 시각을 바꾸므로 그 뒤부터 잰다
  const startedAt = Date.now();
  await queryClient.invalidateQueries(filters);
  return queryClient
    .getQueryCache()
    .findAll({ ...filters, type: "active" })
    .every((query) => receivedSince(query.state, startedAt));
}

// 보류된 조회는 예전 캐시를 성공 상태로 둔 채 기다리지 않고 끝나므로 받은 시각으로 가린다
const receivedSince = (state: { status: string; dataUpdatedAt: number }, startedAt: number) =>
  state.status === "success" && state.dataUpdatedAt >= startedAt;

// 서버가 확정한 거부의 사유. invalid_treatments·invalid는 형식 확인(400)에서 온다
export type RejectionReason = ReservationRejection["reason"] | "invalid_treatments" | "invalid";

// 저장 요청의 실패를 확정된 거부와 결과 불명으로 나눈다. 결과 불명은 반영됐을 수도 있어 목록만 다시 불러온다
function rejectionOf(
  queryClient: QueryClient,
  error: unknown,
): { kind: "rejected"; reason: RejectionReason } | { kind: "unknown" } {
  if (!isRejection(error)) {
    void refreshLists(queryClient, null);
    return { kind: "unknown" };
  }
  if (error.code === "UNPROCESSABLE_CONTENT") {
    const { reason } = error.data as ReservationRejection;
    // 고를 수 없는 선택지가 남지 않게 그 목록을 다시 불러온다
    if (reason === "customer_not_found") {
      void queryClient.invalidateQueries({ queryKey: customerQueries.list().queryKey });
    }
    if (reason === "treatment_not_found") {
      void queryClient.invalidateQueries({ queryKey: treatmentQueries.list().queryKey });
    }
    if (reason === "staff_unavailable") {
      void queryClient.invalidateQueries({ queryKey: staffQueries.list().queryKey });
    }
    return { kind: "rejected", reason };
  }
  const issues = (error.data as { issues?: Array<{ path?: unknown[] }> } | undefined)?.issues;
  const aboutTreatments = issues?.some((issue) => issue.path?.[0] === "treatmentIds");
  return { kind: "rejected", reason: aboutTreatments ? "invalid_treatments" : "invalid" };
}

export type RegisterReservationResult =
  | { kind: "created"; reservation: Reservation }
  | { kind: "rejected"; reason: RejectionReason }
  | { kind: "unknown" };

// 등록 후 목록 반영. 생성 요청은 자동으로 다시 보내지 않는다(중복 저장 방지)
export async function registerReservation(
  queryClient: QueryClient,
  input: ReservationInput,
): Promise<RegisterReservationResult> {
  const { error, data: reservation } = await safe(api.reservations.create(input));
  if (error) return rejectionOf(queryClient, error);
  await refreshLists(queryClient, { upsert: reservation });
  return { kind: "created", reservation };
}

export type UpdateReservationResult =
  | { kind: "updated"; reservation: Reservation }
  | { kind: "not_found"; refreshed: boolean }
  // 먼저 취소·완료됨. 서버가 확인한 예약(처음 취소한 시각·사유 또는 결제)을 함께 준다
  | { kind: "closed"; reservation: Reservation; refreshed: boolean }
  | { kind: "rejected"; reason: RejectionReason }
  | { kind: "unknown" };

// 수정 후 목록 반영. 이미 없거나 취소·완료된 예약은 덮어쓰지 않고 확인한 실제 상태를 목록에 반영한다
export async function updateReservation(
  queryClient: QueryClient,
  id: number,
  input: ReservationInput,
): Promise<UpdateReservationResult> {
  const { error, data: reservation } = await safe(api.reservations.update({ id, ...input }));
  if (!error) {
    await refreshLists(queryClient, { upsert: reservation });
    return { kind: "updated", reservation };
  }
  if (isDefinedError(error) && error.code === "NOT_FOUND") {
    return { kind: "not_found", refreshed: await refreshLists(queryClient, { remove: id }) };
  }
  if (isDefinedError(error) && error.code === "CONFLICT") {
    const closed = error.data.reservation;
    return {
      kind: "closed",
      reservation: closed,
      refreshed: await refreshLists(queryClient, { upsert: closed }),
    };
  }
  return rejectionOf(queryClient, error);
}

export type CancelReservationResult =
  | { kind: "cancelled"; reservation: Reservation }
  // 먼저 취소·완료됨
  | { kind: "closed"; reservation: Reservation; refreshed: boolean }
  | { kind: "not_found"; refreshed: boolean }
  | { kind: "rejected" }
  | { kind: "unknown" };

// 취소 후 목록 반영. 이미 취소된 예약의 처음 취소 기록과 완료된 예약의 결제는 그대로 둔다
export async function cancelReservation(
  queryClient: QueryClient,
  id: number,
  { reason }: CancelInput,
): Promise<CancelReservationResult> {
  const { error, data: reservation } = await safe(api.reservations.cancel({ id, reason }));
  if (!error) {
    await refreshLists(queryClient, { upsert: reservation });
    return { kind: "cancelled", reservation };
  }
  if (isDefinedError(error) && error.code === "NOT_FOUND") {
    return { kind: "not_found", refreshed: await refreshLists(queryClient, { remove: id }) };
  }
  if (isDefinedError(error) && error.code === "CONFLICT") {
    const closed = error.data.reservation;
    return {
      kind: "closed",
      reservation: closed,
      refreshed: await refreshLists(queryClient, { upsert: closed }),
    };
  }
  if (isRejection(error)) return { kind: "rejected" };
  void refreshLists(queryClient, null);
  return { kind: "unknown" };
}

export type RecordPaymentResult =
  | { kind: "recorded"; reservation: Reservation }
  // 먼저 완료·취소됨. 서버가 확인한 예약을 함께 준다
  | { kind: "closed"; reservation: Reservation; refreshed: boolean }
  | { kind: "not_found"; refreshed: boolean }
  | { kind: "rejected" }
  // refreshed: 목록을 다시 불러왔는지
  | { kind: "unknown"; refreshed: boolean };

// 결제 기록 후 목록 반영. 이미 완료·취소된 예약은 확인한 실제 상태를 목록에 반영한다.
// 결과를 모르면 목록을 다시 불러온다. 다시 보내도 서버가 이미 완료면 거절해 결제는 한 번만 남는다
export async function recordPayment(
  queryClient: QueryClient,
  id: number,
  input: PaymentFormInput,
): Promise<RecordPaymentResult> {
  return keepSalesOnlyIfRejected(queryClient, await sendPayment(queryClient, id, input));
}

async function sendPayment(
  queryClient: QueryClient,
  id: number,
  input: PaymentFormInput,
): Promise<RecordPaymentResult> {
  const { error, data: reservation } = await safe(api.reservations.recordPayment({ id, ...input }));
  if (!error) {
    await refreshLists(queryClient, { upsert: reservation });
    return { kind: "recorded", reservation };
  }
  if (isDefinedError(error) && error.code === "NOT_FOUND") {
    return { kind: "not_found", refreshed: await refreshLists(queryClient, { remove: id }) };
  }
  if (isDefinedError(error) && error.code === "CONFLICT") {
    const closed = error.data.reservation;
    return {
      kind: "closed",
      reservation: closed,
      refreshed: await refreshLists(queryClient, { upsert: closed }),
    };
  }
  if (isRejection(error)) return { kind: "rejected" };
  return { kind: "unknown", refreshed: await refreshLists(queryClient, null) };
}

export type CorrectPaymentResult =
  | { kind: "corrected"; reservation: Reservation }
  // 다른 곳에서 먼저 정정해 지금 금액이 기준 금액과 다름. 서버가 확인한 예약을 함께 준다
  // history: 함께 다시 불러온 이력(불러오지 못했으면 null). 409 뒤 다른 정정이 더 있었으면 이력이 더 최근이다
  | { kind: "amount_changed"; reservation: Reservation; history: PaymentCorrection[] | null }
  // 완료되지 않은(미완료·취소) 예약
  | { kind: "not_completed"; refreshed: boolean }
  | { kind: "not_found"; refreshed: boolean }
  | { kind: "rejected" }
  // refreshed: 목록을 다시 불러왔는지. history: 다시 불러온 이력(불러오지 못했으면 null)
  | { kind: "unknown"; refreshed: boolean; history: PaymentCorrection[] | null };

// 이력을 다시 불러온다. 불러오지 못했으면 null
async function refreshCorrections(
  queryClient: QueryClient,
  id: number,
): Promise<PaymentCorrection[] | null> {
  const { queryKey } = reservationQueries.corrections(id);
  const startedAt = Date.now();
  await queryClient.refetchQueries({ queryKey });
  const state = queryClient.getQueryState(queryKey);
  return state && receivedSince(state, startedAt) ? (state.data ?? null) : null;
}

// 정정 후 목록·이력 반영. 정정은 더하는 값이라 자동으로 다시 보내지 않고, 결과를 모르면 목록·이력만 다시
// 불러온다. 같은 저장 시도(attemptId)를 다시 보내면 서버가 한 번만 반영한다
export async function correctPayment(
  queryClient: QueryClient,
  id: number,
  input: CorrectionFormInput & { expectedAmount: number; attemptId: string },
): Promise<CorrectPaymentResult> {
  return keepSalesOnlyIfRejected(queryClient, await sendCorrection(queryClient, id, input));
}

async function sendCorrection(
  queryClient: QueryClient,
  id: number,
  input: CorrectionFormInput & { expectedAmount: number; attemptId: string },
): Promise<CorrectPaymentResult> {
  const { error, data: reservation } = await safe(
    api.reservations.correctPayment({ id, ...input }),
  );
  if (!error) {
    await Promise.all([
      refreshLists(queryClient, { upsert: reservation }),
      queryClient.invalidateQueries({ queryKey: reservationQueries.corrections(id).queryKey }),
    ]);
    return { kind: "corrected", reservation };
  }
  if (isDefinedError(error) && error.code === "NOT_FOUND") {
    return { kind: "not_found", refreshed: await refreshLists(queryClient, { remove: id }) };
  }
  if (isDefinedError(error) && error.code === "CONFLICT") {
    const confirmed = error.data.reservation;
    if (confirmed.payment === null) {
      return {
        kind: "not_completed",
        refreshed: await refreshLists(queryClient, { upsert: confirmed }),
      };
    }
    const [, history] = await Promise.all([
      refreshLists(queryClient, { upsert: confirmed }),
      refreshCorrections(queryClient, id),
    ]);
    return { kind: "amount_changed", reservation: confirmed, history };
  }
  if (isRejection(error)) return { kind: "rejected" };
  const [refreshed, history] = await Promise.all([
    refreshLists(queryClient, null),
    refreshCorrections(queryClient, id),
  ]);
  return { kind: "unknown", refreshed, history };
}

// 서버가 입력을 확정 거부했을 때만 결제 금액이 그대로다. 그 밖의 결과(먼저 완료·금액 바뀜·없음·결과 불명 포함)는
// 매출이 바뀌었거나 바뀌었을 수 있어 매출 조회를 버린다
function keepSalesOnlyIfRejected<Result extends { kind: string }>(
  queryClient: QueryClient,
  result: Result,
): Result {
  if (result.kind !== "rejected") discardSales(queryClient);
  return result;
}
