// 취소·결제 기록·결제 정정·수정 창이 함께 쓰는 '먼저 처리됨' 알림 문구
import type { Reservation } from "@o2o/shared/contracts";

import { kst } from "@o2o/shared/date";

import { formatMoment, formatWon, paymentMethodLabels } from "../reservations.util.ts";

// 확인한 상태는 목록에 이미 반영했다. 목록을 다시 불러오지 못했으면 그 사실을 따로 알린다
export const listNote = (refreshed: boolean) =>
  refreshed
    ? "목록을 최신 상태로 바꿨어요."
    : "목록을 다시 불러오지 못했으니 목록에서 다시 시도해주세요.";

// 서버가 확인한 처음 취소 시각·사유. 목록 재조회 결과에 기대지 않는다
export const alreadyCancelledDescription = ({
  cancelledAt,
  cancelReason,
  startAt,
}: Reservation) => {
  const when = cancelledAt === null ? "" : `${formatMoment(cancelledAt, kst(startAt).year)}에 `;
  const record =
    cancelReason === null ? "처음 취소한 기록" : `처음 취소한 기록(사유: ${cancelReason})`;
  return `${when}먼저 취소됐어요. ${record}은 그대로 남아 있어요.`;
};

// 수정·취소 창이 '먼저 완료됨'으로 거절됐을 때
export const alreadyCompleted = (reservation: Reservation, refreshed: boolean) => ({
  tone: "warning" as const,
  title: "이미 완료된 예약이에요.",
  description: `${completedPayment(reservation)} 결제가 기록됐어요. 완료된 예약은 수정·취소할 수 없어요. ${listNote(refreshed)}`,
});

/** 12월 7일 19:02에 45,000원 · 현금으로. 서버가 확인한 완료 시각·지금 결제 금액·수단 */
export const completedPayment = ({ completedAt, payment, startAt }: Reservation) => {
  const when = completedAt === null ? "" : `${formatMoment(completedAt, kst(startAt).year)}에 `;
  if (!payment) return when;
  const method = paymentMethodLabels[payment.method];
  // 받침이 있으면(ㄹ 제외) '으로'
  const code = (method.codePointAt(method.length - 1) ?? 0) - 0xac00;
  const josa = code >= 0 && code % 28 !== 0 && code % 28 !== 8 ? "으로" : "로";
  return `${when}${formatWon(payment.amount)} · ${method}${josa}`;
};
