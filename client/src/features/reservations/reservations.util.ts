// 예약 모듈에서만 쓰는 시술 시간 계산과 날짜·시각·결제 문구. 한국 시간 계산 자체는 kst가 맡는다.
import type {
  PaymentCorrection,
  PaymentMethod,
  ReservationTreatment,
  Treatment,
} from "@o2o/shared/contracts";
import type { Kst } from "@o2o/shared/date";

import { kst } from "@o2o/shared/date";

import { formatAmount, parseAmount } from "@/shared/ui/amount-field/amount-field.util.ts";

export const isValidDuration = (minutes: number) => Number.isSafeInteger(minutes) && minutes > 0;

// 고른 시술 시간의 합. 올바르지 않은 시간이 있거나 합이 안전 정수를 넘으면 null
export function totalMinutesOf(durations: ReadonlyArray<number>): number | null {
  let total = 0;
  for (const minutes of durations) {
    if (!isValidDuration(minutes)) return null;
    total += minutes;
    if (!Number.isSafeInteger(total)) return null;
  }
  return durations.length === 0 ? null : total;
}

export type Schedule = { startAt: number; endAt: number; totalMinutes: number };

// 종료 = 한국 시간 시작 일시 + 모든 시술 시간의 합
export function scheduleOf(startAt: number, durations: ReadonlyArray<number>): Schedule | null {
  const totalMinutes = totalMinutesOf(durations);
  if (totalMinutes === null) return null;
  const end = kst(startAt).addMinutes(totalMinutes);
  return end === null ? null : { startAt, endAt: end.ms, totalMinutes };
}

// referenceYear와 연도가 다를 때만 연도를 붙인다
function withYear(at: Kst, text: string, referenceYear: number | undefined) {
  return referenceYear !== undefined && at.year !== referenceYear ? `${at.year}년 ${text}` : text;
}

/** 10월 22일(목) */
export function formatDay(ms: number, referenceYear?: number) {
  const at = kst(ms);
  return withYear(at, at.format("M월 D일(dd)"), referenceYear);
}

/** 10월 22일 14:03 */
export function formatMoment(ms: number, referenceYear?: number) {
  const at = kst(ms);
  return withYear(at, at.format("M월 D일 HH:mm"), referenceYear);
}

/** 10월 22일 목요일 */
export function formatBarDate(date: string) {
  return kst.parseDate(date)?.format("M월 D일 dddd") ?? date;
}

/** 10월 22일 */
export function formatMonthDay(date: string) {
  return kst.parseDate(date)?.format("M월 D일") ?? date;
}

export const formatMinutes = (minutes: number) => `${minutes.toLocaleString("ko-KR")}분`;

/** 30분, 시술 2개 · 총 150분 */
export function formatTreatmentTotal(durations: ReadonlyArray<number>) {
  const total = formatMinutes(durations.reduce((sum, minutes) => sum + minutes, 0));
  return durations.length === 1 ? total : `시술 ${durations.length}개 · 총 ${total}`;
}

/** 총 45분, 총 90분 (1시간 30분), 총 1,500분 (25시간) */
export function formatTotal(minutes: number) {
  const total = `총 ${formatMinutes(minutes)}`;
  if (minutes < 60) return total;
  const hours = Math.floor(minutes / 60).toLocaleString("ko-KR");
  const rest = minutes % 60;
  return `${total} (${hours}시간${rest === 0 ? "" : ` ${rest}분`})`;
}

export const paymentMethodLabels: Record<PaymentMethod, string> = {
  cash: "현금",
  card: "카드",
  transfer: "계좌이체",
};

/** 45,000원 */
export const formatWon = (amount: number) => `${formatAmount(amount)}원`;

/** +5,000원, -10,000원 */
export const formatSignedWon = (delta: number) => `${delta > 0 ? "+" : ""}${formatWon(delta)}`;

// 예약은 가격을 저장하지 않아 시술 목록의 지금 가격으로 더한다. 목록을 아직 모르거나 담긴 시술 중 하나라도
// 목록에 없으면 null이다. 틀린 값을 채우느니 비우는 편이 안전하다
export function prefillAmount(
  treatments: ReadonlyArray<ReservationTreatment>,
  listed: ReadonlyArray<Treatment> | undefined,
): number | null {
  if (!listed) return null;
  let total = 0;
  for (const { id } of treatments) {
    const found = listed.find((item) => item.id === id);
    if (!found) return null;
    total += found.price;
  }
  return Number.isSafeInteger(total) ? total : null;
}

export type CorrectionDirection = "" | "add" | "subtract";

// 방향과 1원 이상 금액이 모두 유효할 때만 부호 있는 증감액. 부호는 방향으로만 정한다
export function correctionDeltaOf(direction: string, amount: string): number | null {
  if (direction !== "add" && direction !== "subtract") return null;
  if (/^[+\-−]/.test(amount.trim())) return null;
  const parsed = parseAmount(amount);
  if (parsed.status !== "valid" || parsed.value <= 0) return null;
  return direction === "add" ? parsed.value : -parsed.value;
}

const isAmount = (amount: number) => Number.isSafeInteger(amount) && amount >= 0;

/** 정정 창의 '정정 후' 미리보기. 정정할 수 있는 입력이 아니면 지금 금액 */
export function correctedAmount(
  current: number,
  { direction, amount }: { direction: string; amount: string },
): number {
  const delta = correctionDeltaOf(direction, amount);
  return delta !== null && isAmount(current + delta) ? current + delta : current;
}

/** 처음 기록한 금액. corrections는 최근 것부터다 */
export function firstPaymentAmount(
  current: number,
  corrections: ReadonlyArray<PaymentCorrection>,
): number {
  const oldest = corrections.at(-1);
  return oldest ? oldest.amountAfter - oldest.delta : current;
}
