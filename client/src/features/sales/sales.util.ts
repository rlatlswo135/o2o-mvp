// 매출 화면의 달(YYYY-MM) 계산과 문구. 한국 시간 계산 자체는 kst가 맡는다.
import { maxYear, minYear } from "@o2o/shared/contracts";
import { kst } from "@o2o/shared/date";

import type { SalesRange } from "./sales.api.ts";

// 주소의 month를 바로잡는 규칙. 이 범위 안의 달은 1일~말일이 모두 서버가 받는 기간이다
export function isSupportedMonth(month: string) {
  const start = kst.parseMonth(month);
  return start !== null && start.year >= minYear && start.year <= maxYear;
}

export const thisMonth = () => kst.now().format("YYYY-MM");

// 달 계산은 올바른 달에만 부른다
export const shiftMonth = (month: string, months: number) =>
  kst.parseMonth(month)!.addMonths(months).format("YYYY-MM");

// 그 달 1일부터 말일까지(둘 다 포함)
export function rangeOfMonth(month: string): SalesRange {
  const start = kst.parseMonth(month)!;
  return { from: start.date(), to: start.addMonths(1).addDays(-1).date() };
}

/** 2026년 12월 */
export const formatMonth = (month: string) => kst.parseMonth(month)?.format("YYYY년 M월") ?? month;

/** 12월 8일 (화) */
export const formatSalesDay = (date: string) => kst.parseDate(date)?.format("M월 D일 (dd)") ?? date;

/** 3건 */
export const formatCount = (count: number) => `${count.toLocaleString("ko-KR")}건`;
