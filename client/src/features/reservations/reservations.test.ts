import type { StaffMember } from "@o2o/shared/contracts";

import { describe, expect, it } from "vite-plus/test";

import type { ReservationChoices, ReservationFormValues } from "./reservations.schema.ts";

import {
  rejectionErrors,
  reservationInputSchema,
  staffField,
  staffMessages,
} from "./reservations.schema.ts";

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
