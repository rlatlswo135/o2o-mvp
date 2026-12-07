import type { StaffMember } from "@o2o/shared/contracts";

import { describe, expect, it } from "vite-plus/test";

import type { ReservationChoices, ReservationFormValues } from "./reservations.schema.ts";

import {
  correctionInputSchema,
  paymentInputSchema,
  rejectionErrors,
  reservationInputSchema,
  staffField,
  staffMessages,
} from "./reservations.schema.ts";
import { correctedAmount, firstPaymentAmount, prefillAmount } from "./reservations.util.ts";

const owner: StaffMember = { id: 1, name: "사장님", active: true, isDefault: true };
const jisu: StaffMember = { id: 2, name: "지수", active: true, isDefault: false };
const minho: StaffMember = { id: 3, name: "민호", active: false, isDefault: false };

const customer = { id: 10, name: "김서연", phone: "01000000001" };
const treatment = { id: 20, name: "젤 원컬러", duration: 60 };

function choices(
  staff: ReservationChoices["staff"],
  keptStaff: ReservationChoices["keptStaff"] = null,
): ReservationChoices {
  return {
    customers: { kind: "ready", items: [customer] },
    treatments: { kind: "ready", items: [treatment] },
    staff,
    keptCustomer: null,
    keptTreatments: [],
    keptStaff,
    seenTreatments: [],
  };
}

const ready = (...items: StaffMember[]) => ({ kind: "ready" as const, items });

const values = (staffId: string): ReservationFormValues => ({
  customerId: String(customer.id),
  staffId,
  treatmentIds: [String(treatment.id)],
  date: "2026-12-04",
  startTime: "10:00",
});

function save(staffId: string, from: ReservationChoices) {
  const result = reservationInputSchema(from).safeParse(values(staffId));
  if (result.success) return { staffId: result.data.staffId };
  return { errors: result.error.issues.map((issue) => [issue.path[0], issue.message]) };
}

describe("예약 등록의 담당자 칸", () => {
  it("쓰는 담당자가 한 명이면 칸이 없고 그 담당자로 저장한다", () => {
    const from = choices(ready(owner, minho));

    expect(staffField(from, "")).toEqual({ kind: "hidden" });
    expect(save("", from)).toEqual({ staffId: owner.id });
  });

  it("쓰는 담당자가 두 명 이상이면 쓰는 담당자만 고를 수 있고 미리 골라 두지 않는다", () => {
    const from = choices(ready(owner, jisu, minho));

    expect(staffField(from, "")).toEqual({
      kind: "shown",
      options: [
        { id: owner.id, label: "사장님" },
        { id: jisu.id, label: "지수" },
      ],
      needsChoice: true,
    });
    expect(save("", from)).toEqual({ errors: [["staffId", staffMessages.none]] });
    expect(save(String(jisu.id), from)).toEqual({ staffId: jisu.id });
  });

  it("쓰지 않는 담당자는 목록에 없으므로 고를 수 없다", () => {
    expect(save(String(minho.id), choices(ready(owner, jisu, minho)))).toEqual({
      errors: [["staffId", staffMessages.unavailable]],
    });
  });

  it("고른 담당자가 폼을 연 사이 쓰지 않음이 되어 한 명만 남으면 칸을 남기고 다시 고르게 한다", () => {
    const from = choices(ready(owner, { ...jisu, active: false }));

    expect(staffField(from, String(jisu.id), true)).toEqual({
      kind: "shown",
      options: [{ id: owner.id, label: "사장님" }],
      needsChoice: true,
    });
    expect(save(String(jisu.id), from)).toEqual({
      errors: [["staffId", staffMessages.unavailable]],
    });
  });

  it("다시 고르면 남은 한 명이 골라진 채 칸이 그대로 있고 그 담당자로 저장한다", () => {
    const from = choices(ready(owner, { ...jisu, active: false }));

    expect(staffField(from, String(owner.id), true)).toEqual({
      kind: "shown",
      options: [{ id: owner.id, label: "사장님" }],
      needsChoice: false,
    });
    expect(save(String(owner.id), from)).toEqual({ staffId: owner.id });
  });

  it("담당자 목록을 받기 전이거나 받지 못했으면 칸을 보이고 저장하지 않는다", () => {
    const loading = choices({ kind: "loading", items: [] });
    const failed = choices({ kind: "failed", items: [] });

    expect(staffField(loading, "")).toEqual({ kind: "shown", options: [], needsChoice: true });
    expect(save("", loading)).toEqual({ errors: [["staffId", staffMessages.loading]] });
    expect(save("", failed)).toEqual({ errors: [["staffId", staffMessages.failed]] });
  });
});

describe("예약 수정의 담당자 칸", () => {
  it("쓰는 담당자가 한 명이고 저장된 담당자가 그 사람이면 이름이 바뀌었어도 칸 없이 예약 당시 담당자로 저장한다", () => {
    const from = choices(ready({ ...owner, name: "원장님" }, minho), {
      id: owner.id,
      name: "사장님",
    });

    expect(staffField(from, String(owner.id))).toEqual({ kind: "hidden" });
    expect(save(String(owner.id), from)).toEqual({ staffId: owner.id });
  });

  it("저장된 담당자가 지금 쓰지 않는 담당자면 칸에 그대로 골라 두고 그대로 저장할 수 있다", () => {
    const from = choices(ready(owner, minho), { id: minho.id, name: "민호" });

    expect(staffField(from, String(minho.id))).toEqual({
      kind: "shown",
      options: [
        { id: minho.id, label: "민호 (쓰지 않는 담당자)" },
        { id: owner.id, label: "사장님" },
      ],
      needsChoice: false,
    });
    expect(save(String(minho.id), from)).toEqual({ staffId: minho.id });
    expect(save(String(owner.id), from)).toEqual({ staffId: owner.id });
  });

  it("저장된 담당자의 이름이 그 뒤 바뀌었으면 예약 당시 이름에 (예약 당시 정보)를 붙인다", () => {
    const from = choices(ready(owner, { ...jisu, name: "지수 실장" }), {
      id: jisu.id,
      name: "지수",
    });

    expect(staffField(from, String(jisu.id))).toEqual({
      kind: "shown",
      options: [
        { id: owner.id, label: "사장님" },
        { id: jisu.id, label: "지수 (예약 당시 정보)" },
      ],
      needsChoice: false,
    });
  });

  it("저장된 담당자에서 다른 담당자로 고른 뒤 그 담당자가 쓰지 않음이 되면 자리 표시로 다시 고르게 한다", () => {
    const from = choices(ready(owner, { ...jisu, active: false }), {
      id: owner.id,
      name: "사장님",
    });

    // 골라 둔 값이 선택지에 없으면 select가 사장님을 고른 것처럼 보여 다시 골라도 값이 바뀌지 않는다
    expect(staffField(from, String(jisu.id), true)).toEqual({
      kind: "shown",
      options: [{ id: owner.id, label: "사장님" }],
      needsChoice: true,
    });
    expect(save(String(jisu.id), from)).toEqual({
      errors: [["staffId", staffMessages.unavailable]],
    });

    expect(staffField(from, String(owner.id), true)).toEqual({
      kind: "shown",
      options: [{ id: owner.id, label: "사장님" }],
      needsChoice: false,
    });
    expect(save(String(owner.id), from)).toEqual({ staffId: owner.id });
  });

  it("담당자 목록을 몰라도 저장된 담당자는 그대로 둘 수 있다", () => {
    const from = choices({ kind: "failed", items: [] }, { id: jisu.id, name: "지수" });

    expect(staffField(from, String(jisu.id))).toEqual({
      kind: "shown",
      options: [{ id: jisu.id, label: "지수" }],
      needsChoice: false,
    });
    expect(save(String(jisu.id), from)).toEqual({ staffId: jisu.id });
  });
});

describe("서버가 거절한 담당자", () => {
  it("없거나 쓰지 않는 담당자(422)는 담당자 칸 오류로 보인다", () => {
    expect(rejectionErrors("staff_unavailable")).toEqual({ staffId: staffMessages.unavailable });
  });
});

// 스키마 결과를 칸 이름과 문구 쌍으로 바꾼다
function parsed<T>(
  result:
    | { success: true; data: T }
    | { success: false; error: { issues: Array<{ path: PropertyKey[]; message: string }> } },
) {
  if (result.success) return { data: result.data };
  return { errors: result.error.issues.map((issue) => [issue.path[0], issue.message]) };
}

describe("결제 기록 창의 금액 미리 채우기", () => {
  const gel = { id: 20, name: "젤 원컬러", duration: 60 };
  const care = { id: 21, name: "케어", duration: 30 };
  const prices = [
    { ...gel, price: 35000 },
    { ...care, price: 15000 },
    { id: 22, name: "제거", duration: 20, price: 10000 },
  ];

  it("담긴 시술의 지금 가격 합계로 채운다", () => {
    expect(prefillAmount([gel, care], prices)).toBe(50000);
  });

  it("담긴 시술 중 하나라도 시술 목록에 없으면 비운다", () => {
    expect(prefillAmount([gel, { id: 99, name: "없는 시술", duration: 10 }], prices)).toBeNull();
  });

  it("시술 목록을 아직 받지 못했으면 비운다", () => {
    expect(prefillAmount([gel], undefined)).toBeNull();
  });
});

describe("결제 기록 입력", () => {
  const record = (amount: string, method = "cash") =>
    parsed(paymentInputSchema.safeParse({ amount, method }));

  it("받은 금액과 수단을 원 단위 정수와 수단 값으로 보낸다. 0원도 받는다", () => {
    expect(record("45000")).toEqual({ data: { amount: 45000, method: "cash" } });
    expect(record(" 45,000 ", "card")).toEqual({ data: { amount: 45000, method: "card" } });
    expect(record("0", "transfer")).toEqual({ data: { amount: 0, method: "transfer" } });
  });

  it("금액이 비었거나 음수·소수·숫자가 아니거나 범위를 넘으면 금액 칸 오류다", () => {
    expect(record("")).toEqual({
      errors: [["amount", "받은 금액을 입력해주세요. 받지 않았다면 0을 입력해요."]],
    });
    expect(record("-1000")).toEqual({ errors: [["amount", "0원 이상으로 입력해주세요."]] });
    expect(record("1000.5")).toEqual({
      errors: [["amount", "소수 없이 원 단위로 입력해주세요."]],
    });
    expect(record("만원")).toEqual({
      errors: [["amount", "숫자로만 입력해주세요. 예: 45000"]],
    });
    expect(record("9007199254740992")).toEqual({
      errors: [["amount", "입력할 수 있는 금액 범위를 넘었어요."]],
    });
  });

  it("수단을 고르지 않으면 수단 칸 오류다", () => {
    expect(record("45000", "")).toEqual({ errors: [["method", "결제 수단을 골라주세요."]] });
    expect(record("", "")).toEqual({
      errors: [
        ["amount", "받은 금액을 입력해주세요. 받지 않았다면 0을 입력해요."],
        ["method", "결제 수단을 골라주세요."],
      ],
    });
  });
});

describe("결제 정정 입력", () => {
  const correct = (direction: string, amount: string, reason = "5천 원 덜 입력", current = 50000) =>
    parsed(correctionInputSchema(current).safeParse({ direction, amount, reason }));

  it("더하기·빼기와 금액을 부호 있는 증감액으로, 사유는 앞뒤 공백을 빼서 보낸다", () => {
    expect(correct("add", "5000", "  5천 원 덜 입력 ")).toEqual({
      data: { delta: 5000, reason: "5천 원 덜 입력" },
    });
    expect(correct("subtract", "10,000")).toEqual({
      data: { delta: -10000, reason: "5천 원 덜 입력" },
    });
    // 정정 후 0원까지는 된다
    expect(correct("subtract", "50000")).toEqual({
      data: { delta: -50000, reason: "5천 원 덜 입력" },
    });
  });

  it("증감액이 0이거나 비었거나 방향을 고르지 않으면 증감액 칸 오류다", () => {
    expect(correct("add", "0")).toEqual({
      errors: [["amount", "증감액을 1원 이상으로 입력해주세요."]],
    });
    expect(correct("add", "")).toEqual({
      errors: [["amount", "증감액을 1원 이상으로 입력해주세요."]],
    });
    expect(correct("", "5000")).toEqual({
      errors: [["amount", "더하기와 빼기 중 하나를 골라주세요."]],
    });
    expect(correct("", "")).toEqual({
      errors: [["amount", "더하기와 빼기 중 하나를 고르고, 증감액을 1원 이상으로 입력해주세요."]],
    });
  });

  it("부호·소수·숫자가 아닌 증감액은 형식 오류다", () => {
    expect(correct("add", "-5000")).toEqual({
      errors: [["amount", "숫자로만 입력해주세요. 예: 5000"]],
    });
    expect(correct("add", "5000.5")).toEqual({
      errors: [["amount", "소수 없이 원 단위로 입력해주세요."]],
    });
  });

  it("정정 후 0원 미만이면 지금 금액과 함께 알리고, 범위를 넘으면 범위 오류다", () => {
    expect(correct("subtract", "60000")).toEqual({
      errors: [["amount", "정정 후 금액이 0원보다 작아져요. 지금 금액은 50,000원이에요."]],
    });
    expect(correct("add", "1", "사유", Number.MAX_SAFE_INTEGER)).toEqual({
      errors: [["amount", "입력할 수 있는 금액 범위를 넘었어요."]],
    });
  });

  it("사유가 없거나 공백뿐이면 사유 칸 오류다", () => {
    expect(correct("add", "5000", "   ")).toEqual({
      errors: [["reason", "정정 사유를 입력해주세요."]],
    });
  });

  it("정정 후 미리보기는 방향과 금액이 유효할 때만 더하고 아니면 지금 금액이다", () => {
    expect(correctedAmount(45000, { direction: "add", amount: "5000" })).toBe(50000);
    expect(correctedAmount(50000, { direction: "subtract", amount: "10000" })).toBe(40000);
    expect(correctedAmount(50000, { direction: "", amount: "10000" })).toBe(50000);
    expect(correctedAmount(50000, { direction: "add", amount: "abc" })).toBe(50000);
  });

  it("처음 기록한 금액은 가장 오래된 정정의 정정 전 금액이고 정정이 없으면 지금 금액이다", () => {
    const history = [
      { id: 2, correctedAt: 2, delta: -10000, reason: "할인 누락", amountAfter: 40000 },
      { id: 1, correctedAt: 1, delta: 5000, reason: "5천 원 덜 입력", amountAfter: 50000 },
    ];
    expect(firstPaymentAmount(40000, history)).toBe(45000);
    expect(firstPaymentAmount(45000, [])).toBe(45000);
  });
});
