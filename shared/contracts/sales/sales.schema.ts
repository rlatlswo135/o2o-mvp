import { z } from "zod";

import { kst } from "../../date/kst.ts";
import { isSupportedDate, maxYear, minYear } from "../reservation/reservations.schema.ts";

// 매출은 결제를 기록한 예약의 지금 결제 금액(정정 반영)을 예약 날짜(한국 시간)에 센다.
// 0원으로 기록한 예약도 건수에 든다. 취소된 예약에는 결제가 없어 들지 않는다.

// 한 번에 조회할 수 있는 날 수(시작·끝 날짜 포함)
export const maxSalesRangeDays = 366;

const dayMs = 24 * 60 * 60 * 1000;

// from·to는 한국 날짜(YYYY-MM-DD)이고 둘 다 포함한다. 달은 화면이 정해 1일~말일로 보낸다
export const salesQuerySchema = z
  .object({
    from: z
      .string()
      .refine(isSupportedDate, `${minYear}~${maxYear}년 사이의 날짜만 조회할 수 있어요.`),
    to: z
      .string()
      .refine(isSupportedDate, `${minYear}~${maxYear}년 사이의 날짜만 조회할 수 있어요.`),
  })
  .refine(({ from, to }) => (daysBetween(from, to) ?? 1) >= 1, {
    message: "시작 날짜가 끝 날짜보다 늦어요.",
    path: ["to"],
  })
  .refine(({ from, to }) => (daysBetween(from, to) ?? 0) <= maxSalesRangeDays, {
    message: `한 번에 ${maxSalesRangeDays}일까지 조회할 수 있어요.`,
    path: ["to"],
  });

// 시작·끝 날짜를 포함한 날 수. 한국 시간은 서머타임이 없어 하루가 늘 24시간이다.
// 날짜가 틀렸거나 지원 범위 밖이면 항목 검사가 이미 알렸으므로 null로 두어 기간 오류를 겹치지 않는다
function daysBetween(from: string, to: string) {
  if (!isSupportedDate(from) || !isSupportedDate(to)) return null;
  const start = kst.parseDate(from);
  const end = kst.parseDate(to);
  return start && end ? (end.ms - start.ms) / dayMs + 1 : null;
}

const salesSumSchema = z.object({
  amount: z.number().int().nonnegative(),
  count: z.number().int().nonnegative(),
});

// 예약 당시 담당자로 묶고, 이름·쓰지 않음은 지금 담당자 값이다
export const salesStaffSchema = salesSumSchema.extend({
  id: z.number().int().positive(),
  name: z.string(),
  active: z.boolean(),
});

export const salesDaySchema = salesSumSchema.extend({
  // YYYY-MM-DD, 한국 날짜
  date: z.string(),
});

// 담당자는 담당자 목록 순서(기본 담당자 → 등록 순), 날짜는 최근부터. 매출이 있는 것만 담는다
export const salesSummarySchema = z.object({
  total: salesSumSchema,
  staff: z.array(salesStaffSchema),
  days: z.array(salesDaySchema),
});

export type SalesQuery = z.output<typeof salesQuerySchema>;
export type SalesStaff = z.output<typeof salesStaffSchema>;
export type SalesDay = z.output<typeof salesDaySchema>;
export type SalesSummary = z.output<typeof salesSummarySchema>;
