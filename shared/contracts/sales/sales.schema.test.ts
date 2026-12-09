import { describe, expect, it } from "vite-plus/test";
import { z } from "zod";

import { salesQuerySchema } from "./sales.schema.ts";

const dateMessage = "2000~2099년 사이의 날짜만 조회할 수 있어요.";
const orderMessage = "시작 날짜가 끝 날짜보다 늦어요.";
const lengthMessage = "한 번에 366일까지 조회할 수 있어요.";

const errorsOf = (query: unknown) => {
  const { error } = salesQuerySchema.safeParse(query);
  return error ? z.flattenError(error).fieldErrors : null;
};

describe("매출 조회 기간", () => {
  it.each([
    { name: "하루(시작 = 끝)", from: "2026-12-08", to: "2026-12-08" },
    { name: "한 달", from: "2026-12-01", to: "2026-12-31" },
    { name: "해를 넘는 기간", from: "2026-12-15", to: "2027-01-15" },
    { name: "윤년 한 해 366일", from: "2024-01-01", to: "2024-12-31" },
    { name: "평년을 지나는 366일", from: "2025-01-01", to: "2026-01-01" },
    { name: "지원 범위 첫날", from: "2000-01-01", to: "2000-01-01" },
    { name: "지원 범위 마지막 날", from: "2099-12-31", to: "2099-12-31" },
  ])("$name은 받는다", ({ from, to }) => {
    expect(salesQuerySchema.parse({ from, to })).toEqual({ from, to });
  });

  it.each([
    {
      name: "시작이 끝보다 하루 늦음",
      from: "2026-12-09",
      to: "2026-12-08",
      message: orderMessage,
    },
    { name: "367일(윤년)", from: "2024-01-01", to: "2025-01-01", message: lengthMessage },
    { name: "367일(평년)", from: "2025-01-01", to: "2026-01-02", message: lengthMessage },
  ])("$name → $message", ({ from, to, message }) => {
    expect(errorsOf({ from, to })).toEqual({ to: [message] });
  });

  it.each([
    { name: "지원 범위 전날", from: "1999-12-31", to: "2000-01-01", field: "from" },
    { name: "지원 범위 다음 날", from: "2099-12-31", to: "2100-01-01", field: "to" },
    // 범위 밖 날짜로 기간을 세면 길이 오류가 겹친다
    { name: "지원 범위 밖 시작과 366일 넘는 기간", from: "1999-01-01", to: "2000-12-31", field: "from" },
    { name: "없는 날짜", from: "2026-02-29", to: "2026-03-01", field: "from" },
    { name: "없는 달", from: "2026-12-01", to: "2026-13-01", field: "to" },
    { name: "형식이 다름", from: "abc", to: "2026-12-31", field: "from" },
    { name: "월만 있음", from: "2026-12", to: "2026-12-31", field: "from" },
  ])("$name은 그 항목만 거절한다", ({ from, to, field }) => {
    expect(errorsOf({ from, to })).toEqual({ [field]: [dateMessage] });
  });

  it("시작·끝이 없으면 거절한다", () => {
    expect(Object.keys(errorsOf({}) ?? {}).sort()).toEqual(["from", "to"]);
  });
});
