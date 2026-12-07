import type {
  PaymentMethod,
  ReservationCustomer,
  ReservationInput,
  ReservationStaff,
  ReservationTreatment,
  StaffMember,
} from "@o2o/shared/contracts";

import { maxYear, minYear, paymentMethodSchema } from "@o2o/shared/contracts";
import { kst } from "@o2o/shared/date";
import { z } from "zod";

import { parseAmount } from "@/shared/ui/amount-field/amount-field.util.ts";

import type { RejectionReason } from "./reservations.api.ts";
import type { Schedule } from "./reservations.util.ts";

import {
  correctionDeltaOf,
  formatWon,
  isValidDuration,
  scheduleOf,
  totalMinutesOf,
} from "./reservations.util.ts";

// loading: 처음 불러오는 중, failed: 받아 둔 목록 없이 실패, empty: 0건, ready: 고를 수 있음
// 다시 불러오다 실패해도 받아 둔 목록이 있으면 ready·empty다
export type ChoiceKind = "loading" | "failed" | "empty" | "ready";

export type ReservationChoices = {
  customers: { kind: ChoiceKind; items: ReadonlyArray<ReservationCustomer> };
  treatments: { kind: ChoiceKind; items: ReadonlyArray<ReservationTreatment> };
  // 쓰지 않는 담당자를 포함한 담당자 화면 목록
  staff: { kind: ChoiceKind; items: ReadonlyArray<StaffMember> };
  // 수정할 때 예약에 저장된 고객·시술·담당자(예약 당시 값). 등록이면 null·빈 목록
  keptCustomer: ReservationCustomer | null;
  keptTreatments: ReadonlyArray<ReservationTreatment>;
  keptStaff: ReservationStaff | null;
  // 이번 시트에서 체크할 때 본 시술 값. 체크한 뒤 목록에서 사라지면 이 값으로 보여준다
  seenTreatments: ReadonlyArray<ReservationTreatment>;
};

export type ReservationFormValues = {
  customerId: string;
  staffId: string;
  treatmentIds: string[];
  date: string;
  startTime: string;
};

export const reservationFieldNames = [
  "customerId",
  "staffId",
  "treatmentIds",
  "date",
  "startTime",
] as const;

export type ReservationFieldErrors = Partial<
  Record<(typeof reservationFieldNames)[number], string>
>;

const isListed = (kind: ChoiceKind) => kind === "ready" || kind === "empty";

function toId(text: string) {
  return /^\d+$/.test(text) ? Number(text) : null;
}

// listed: 지금 목록, kept·kept_changed: 기존 예약 시술(예약 당시 값), deleted: 기존 예약 시술인데 목록에 없음,
// vanished: 이번에 새로 체크한 시술이 다시 불러온 목록에서 빠짐(이름을 모르면 null)
export type TreatmentRowKind = "listed" | "kept" | "kept_changed" | "deleted" | "vanished";

export type TreatmentRow = {
  id: number;
  name: string | null;
  duration: number | null;
  kind: TreatmentRowKind;
};

// 체크 목록에 보이는 행과 순서. 사라진·삭제된 시술은 맨 위, 나머지는 시술 화면 목록 순서다.
// 저장·미리보기의 시술 순서도 이 순서를 따른다
export function treatmentRows(
  checkedIds: ReadonlyArray<string>,
  { treatments, keptTreatments, seenTreatments }: ReservationChoices,
): TreatmentRow[] {
  const listed = isListed(treatments.kind);
  const keptOf = (id: number) => keptTreatments.find((item) => item.id === id);
  const listedIds = new Set(treatments.items.map((item) => item.id));

  const vanished: TreatmentRow[] = [];
  if (listed) {
    for (const text of checkedIds) {
      const id = toId(text);
      if (id === null || keptOf(id) || listedIds.has(id)) continue;
      const seen = seenTreatments.find((item) => item.id === id);
      vanished.push({
        id,
        name: seen?.name ?? null,
        duration: seen?.duration ?? null,
        kind: "vanished",
      });
    }
  }

  // 목록을 모르면 기존 예약 시술만 예약 당시 값으로 보여준다
  if (!listed) {
    return keptTreatments.map((item) => ({ ...item, kind: "kept" }));
  }

  const deleted: TreatmentRow[] = keptTreatments
    .filter((item) => !listedIds.has(item.id))
    .map((item) => ({ ...item, kind: "deleted" }));
  const rest: TreatmentRow[] = treatments.items.map((item) => {
    const kept = keptOf(item.id);
    if (!kept) return { ...item, kind: "listed" };
    const changed = kept.name !== item.name || kept.duration !== item.duration;
    return { ...kept, kind: changed ? "kept_changed" : "kept" };
  });
  return [...vanished, ...deleted, ...rest];
}

type CheckedTreatments =
  | { kind: "ok"; treatments: ReservationTreatment[] }
  | { kind: "missing"; treatmentIds: number[] };

// 체크 목록 순서대로 정렬한 체크된 시술. 기존 예약 시술은 예약 당시 값을 쓴다. 사라진 시술이 섞여 있으면 missing
function checkedTreatments(
  checkedIds: ReadonlyArray<string>,
  choices: ReservationChoices,
): CheckedTreatments {
  const checked = new Set(checkedIds);
  const treatments: ReservationTreatment[] = [];
  const missing: number[] = [];
  for (const row of treatmentRows(checkedIds, choices)) {
    if (!checked.has(String(row.id))) continue;
    const found =
      choices.keptTreatments.find((item) => item.id === row.id) ??
      choices.treatments.items.find((item) => item.id === row.id);
    if (found) treatments.push({ id: found.id, name: found.name, duration: found.duration });
    else missing.push(row.id);
  }
  return missing.length > 0
    ? { kind: "missing", treatmentIds: missing }
    : { kind: "ok", treatments };
}

export type ReservationPreview = {
  // 체크된 행(체크 목록 순서)
  rows: TreatmentRow[];
  // 모든 분을 알고 더할 수 있을 때만 값이 있다
  totalMinutes: number | null;
  // 날짜·시각까지 올바를 때만 값이 있다
  schedule: Schedule | null;
  // 시술 시간 합 때문에 종료 일시를 계산할 수 없음
  outOfRange: boolean;
};

export function previewSchedule(
  values: Pick<ReservationFormValues, "treatmentIds" | "date" | "startTime">,
  choices: ReservationChoices,
): ReservationPreview {
  const checked = new Set(values.treatmentIds);
  const rows = treatmentRows(values.treatmentIds, choices).filter((row) =>
    checked.has(String(row.id)),
  );
  const durations = rows.map((row) => row.duration);
  const known = durations.every((minutes) => minutes !== null && isValidDuration(minutes));
  const totalMinutes = known ? totalMinutesOf(durations as number[]) : null;
  const empty = { rows, totalMinutes, schedule: null, outOfRange: false };
  if (rows.length === 0 || !known) return empty;
  if (totalMinutes === null) return { ...empty, outOfRange: true };

  const date = kst.parseDate(values.date.trim());
  if (!date || date.year < minYear || date.year > maxYear) return empty;
  const startAt = kst.parseDateTime(date.date(), values.startTime);
  if (startAt === null) return empty;
  const schedule = scheduleOf(startAt.ms, durations as number[]);
  return { ...empty, schedule, outOfRange: schedule === null };
}

export const treatmentMessages = {
  none: "시술을 1개 이상 선택해주세요.",
  loading: "시술 목록을 불러온 뒤 선택해주세요.",
  unavailable: "선택할 수 있는 시술이 없어요.",
  vanished: "목록에서 사라진 시술이 선택돼 있어요. 해제한 뒤 저장해주세요.",
  badDuration: "소요시간이 올바르지 않은 시술이 있어 예약할 수 없어요.",
  outOfRange:
    "고른 시술 시간을 모두 더하면 종료 일시를 계산할 수 없어요. 시술 선택을 확인해주세요.",
  notFound: "더 이상 없는 시술이 있어요. 목록을 새로 불러왔으니 다시 확인해주세요.",
  invalid: "시술 선택을 다시 확인해주세요.",
} as const;

export const staffMessages = {
  none: "담당자를 선택해주세요.",
  loading: "담당자 목록을 불러온 뒤 선택해주세요.",
  failed: "선택할 수 있는 담당자가 없어요.",
  unavailable: "고를 수 없는 담당자예요. 다시 선택해주세요.",
} as const;

const activeStaffOf = ({ staff }: ReservationChoices) => staff.items.filter((item) => item.active);

// 쓰는 담당자가 한 명뿐이고 저장된 담당자·고른 담당자가 없거나 그 사람이면 칸 없이 그 사람으로 저장한다.
// 폼을 연 사이 고른 담당자가 쓰지 않음이 되면 칸을 남겨 다시 고르게 한다. 그 한 명으로 몰래 바꾸면 남의 매출로 잡힌다.
// 저장된 담당자면 이름이 바뀌었어도 예약 당시 값이다
function onlyStaff(choices: ReservationChoices, selected: string): ReservationStaff | null {
  if (!isListed(choices.staff.kind)) return null;
  const [only, ...others] = activeStaffOf(choices);
  if (!only || others.length > 0) return null;
  const { keptStaff } = choices;
  if (keptStaff && keptStaff.id !== only.id) return null;
  if (selected !== "" && toId(selected) !== only.id) return null;
  return keptStaff ?? { id: only.id, name: only.name };
}

export type StaffOption = { id: number; label: string };

// hidden: 칸 없이 쓰는 담당자 한 명으로 저장. shown: 고르는 칸.
// needsChoice: 골라 둔 값이 선택지에 없다(안 골랐거나 그 사이 고를 수 없게 됐다). 자리 표시를 골라 둔 것으로 보여
// 남은 담당자를 골랐을 때 값이 실제로 바뀌게 한다(없는 값이면 select가 첫 선택지를 고른 것처럼 보인다)
export type StaffField =
  | { kind: "hidden" }
  | { kind: "shown"; options: StaffOption[]; needsChoice: boolean };

// selected: 폼에서 지금 골라 둔 담당자 id(안 골랐으면 ""). chosen: 사용자가 칸에서 고른 적이 있다.
// 고른 적이 있으면 한 명만 남아도 칸을 숨기지 않는다(고르는 도중 칸이 사라지지 않게)
export function staffField(
  choices: ReservationChoices,
  selected: string,
  chosen = false,
): StaffField {
  if (!chosen && onlyStaff(choices, selected)) return { kind: "hidden" };
  const options = staffOptions(choices);
  const needsChoice = !options.some((option) => String(option.id) === selected);
  return { kind: "shown", options, needsChoice };
}

function staffOptions(choices: ReservationChoices): StaffOption[] {
  const { staff, keptStaff } = choices;
  // 목록을 몰라도 저장된 담당자는 그대로 둘 수 있다
  if (!isListed(staff.kind)) {
    return keptStaff ? [{ id: keptStaff.id, label: keptStaff.name }] : [];
  }

  const keptNow = staff.items.find((item) => item.id === keptStaff?.id);
  const inactiveKept =
    keptStaff && !keptNow?.active
      ? [{ id: keptStaff.id, label: `${keptStaff.name} (쓰지 않는 담당자)` }]
      : [];
  const options = activeStaffOf(choices).map((item) => ({
    id: item.id,
    label:
      item.id === keptStaff?.id && item.name !== keptStaff.name
        ? `${keptStaff.name} (예약 당시 정보)`
        : item.name,
  }));
  return [...inactiveKept, ...options];
}

function staffIdOf(
  value: string,
  choices: ReservationChoices,
): { kind: "ok"; id: number } | { kind: "error"; message: string } {
  const only = onlyStaff(choices, value);
  if (only) return { kind: "ok", id: only.id };

  const id = toId(value);
  if (id !== null && id === choices.keptStaff?.id) return { kind: "ok", id };

  const { kind } = choices.staff;
  if (kind === "loading") return { kind: "error", message: staffMessages.loading };
  if (!isListed(kind)) return { kind: "error", message: staffMessages.failed };
  if (value === "") return { kind: "error", message: staffMessages.none };
  if (id !== null && activeStaffOf(choices).some((item) => item.id === id)) {
    return { kind: "ok", id };
  }
  return { kind: "error", message: staffMessages.unavailable };
}

export const customerNotFoundMessage =
  "더 이상 없는 고객이에요. 목록을 새로 불러왔으니 다시 선택해주세요.";

function noTreatmentMessage({ treatments, keptTreatments }: ReservationChoices) {
  // 수정에서는 기존 예약 시술을 목록 상태와 관계없이 고를 수 있다
  if (treatments.kind === "ready" || keptTreatments.length > 0) return treatmentMessages.none;
  return treatments.kind === "loading" ? treatmentMessages.loading : treatmentMessages.unavailable;
}

function customerOf(id: number | null, { customers, keptCustomer }: ReservationChoices) {
  if (id === null) return undefined;
  // 기존 고객을 그대로 두면 목록 상태와 관계없이 저장할 수 있다
  if (keptCustomer?.id === id) return keptCustomer;
  return customers.items.find((item) => item.id === id);
}

export function reservationInputSchema(choices: ReservationChoices) {
  return z
    .object({
      customerId: z.string(),
      staffId: z.string(),
      treatmentIds: z.array(z.string()),
      date: z.string(),
      startTime: z.string(),
    })
    .transform((values, ctx): ReservationInput => {
      let failed = false;
      const fail = (field: keyof ReservationFormValues, message: string) => {
        failed = true;
        ctx.addIssue({ code: "custom", message, path: [field] });
      };

      const customer = customerOf(toId(values.customerId), choices);
      const { kind: customerKind } = choices.customers;
      if (!customer) {
        if (customerKind === "loading") fail("customerId", "고객 목록을 불러온 뒤 선택해주세요.");
        else if (customerKind !== "ready") fail("customerId", "선택할 수 있는 고객이 없어요.");
        else if (values.customerId === "") fail("customerId", "고객을 선택해주세요.");
        else fail("customerId", "목록에 없는 고객이에요. 다시 선택해주세요.");
      }

      const staff = staffIdOf(values.staffId, choices);
      if (staff.kind === "error") fail("staffId", staff.message);

      const snapshot = checkedTreatments(values.treatmentIds, choices);
      const treatments = snapshot.kind === "ok" ? snapshot.treatments : [];
      if (snapshot.kind === "missing") fail("treatmentIds", treatmentMessages.vanished);
      else if (treatments.length === 0) fail("treatmentIds", noTreatmentMessage(choices));
      else if (!treatments.every((item) => isValidDuration(item.duration))) {
        fail("treatmentIds", treatmentMessages.badDuration);
      }

      const dateText = values.date.trim();
      const date = kst.parseDate(dateText);
      if (dateText === "") fail("date", "예약 날짜를 입력해주세요.");
      else if (!date) fail("date", "없는 날짜예요. 날짜를 다시 확인해주세요.");
      else if (date.year < minYear || date.year > maxYear) {
        fail("date", `${minYear}~${maxYear}년 사이의 날짜를 입력해주세요.`);
      }

      if (values.startTime === "") fail("startTime", "시작 시각을 입력해주세요.");
      else if (!kst.isTime(values.startTime)) {
        fail("startTime", "시작 시각을 분 단위로 다시 입력해주세요.");
      }

      if (failed || !customer || staff.kind === "error") return z.NEVER;

      const { schedule } = previewSchedule(values, choices);
      if (!schedule) {
        // 날짜 입력은 2000~2099년만 받으므로 종료 일시를 넘기는 원인은 시술 합계다
        fail("treatmentIds", treatmentMessages.outOfRange);
        return z.NEVER;
      }

      return {
        customerId: customer.id,
        staffId: staff.id,
        treatmentIds: treatments.map((item) => item.id),
        startAt: schedule.startAt,
      };
    });
}

export const cancelInputSchema = z.object({
  // 공백만 입력하면 사유 없음으로 저장한다
  reason: z
    .string()
    .trim()
    .max(200, "취소 사유는 200자 이하로 입력해주세요.")
    .transform((text) => (text === "" ? null : text)),
});

export type CancelInput = z.output<typeof cancelInputSchema>;

// 금액 원문 오류 문구. 시술 가격 입력과 같은 체계이고 예시 숫자만 칸마다 다르다
function amountFormatMessage(raw: string, example: string) {
  const amount = parseAmount(raw);
  if (amount.status === "invalid" && amount.reason === "range") {
    return "입력할 수 있는 금액 범위를 넘었어요.";
  }
  // parseAmount는 소수도 형식 오류로 돌려주므로 소수 모양일 때만 문구를 바꾼다
  return /^[+\-−]?[\d,]+\.\d+$/.test(raw.trim())
    ? "소수 없이 원 단위로 입력해주세요."
    : `숫자로만 입력해주세요. 예: ${example}`;
}

export const paymentMessages = {
  amountEmpty: "받은 금액을 입력해주세요. 받지 않았다면 0을 입력해요.",
  amountNegative: "0원 이상으로 입력해주세요.",
  method: "결제 수단을 골라주세요.",
} as const;

export type PaymentFormValues = { amount: string; method: string };

export const paymentInputSchema = z
  .object({ amount: z.string(), method: z.string() })
  .transform((values, ctx): { amount: number; method: PaymentMethod } => {
    const fail = (field: keyof PaymentFormValues, message: string) => {
      ctx.addIssue({ code: "custom", message, path: [field] });
      return z.NEVER;
    };

    const amount = parseAmount(values.amount);
    let value: number | null = null;
    if (amount.status === "empty") fail("amount", paymentMessages.amountEmpty);
    else if (amount.status === "invalid")
      fail("amount", amountFormatMessage(values.amount, "45000"));
    else if (amount.value < 0) fail("amount", paymentMessages.amountNegative);
    else value = amount.value;

    const method = paymentMethodSchema.safeParse(values.method);
    if (!method.success) fail("method", paymentMessages.method);

    if (value === null || !method.success) return z.NEVER;
    return { amount: value, method: method.data };
  });

export type PaymentFormInput = z.output<typeof paymentInputSchema>;

export const correctionMessages = {
  direction: "더하기와 빼기 중 하나를 골라주세요.",
  amount: "증감액을 1원 이상으로 입력해주세요.",
  both: "더하기와 빼기 중 하나를 고르고, 증감액을 1원 이상으로 입력해주세요.",
  belowZero: (current: number) =>
    `정정 후 금액이 0원보다 작아져요. 지금 금액은 ${formatWon(current)}이에요.`,
  range: "입력할 수 있는 금액 범위를 넘었어요.",
  reason: "정정 사유를 입력해주세요.",
  reasonTooLong: "정정 사유는 200자 이하로 입력해주세요.",
} as const;

export type CorrectionFormValues = { direction: string; amount: string; reason: string };

// current는 창에 보이는 지금 결제 금액. 방향·금액 오류는 모두 증감액 칸(amount)에 보인다
export function correctionInputSchema(current: number) {
  return z
    .object({ direction: z.string(), amount: z.string(), reason: z.string() })
    .transform((values, ctx): { delta: number; reason: string } => {
      let failed = false;
      const fail = (field: keyof CorrectionFormValues, message: string) => {
        failed = true;
        ctx.addIssue({ code: "custom", message, path: [field] });
      };

      const hasDirection = values.direction === "add" || values.direction === "subtract";
      const text = values.amount.trim();
      const amount = parseAmount(text);
      const noAmount =
        amount.status === "empty" || (amount.status === "valid" && amount.value === 0);
      const delta = correctionDeltaOf(values.direction, values.amount);

      if (!hasDirection && noAmount) fail("amount", correctionMessages.both);
      else if (noAmount) fail("amount", correctionMessages.amount);
      else if (amount.status === "invalid") fail("amount", amountFormatMessage(text, "5000"));
      // 부호는 더하기·빼기로만 정한다
      else if (/^[+\-−]/.test(text)) fail("amount", "숫자로만 입력해주세요. 예: 5000");
      else if (!hasDirection) fail("amount", correctionMessages.direction);
      else if (delta !== null && current + delta < 0) {
        fail("amount", correctionMessages.belowZero(current));
      } else if (delta !== null && !Number.isSafeInteger(current + delta)) {
        fail("amount", correctionMessages.range);
      }

      const reason = values.reason.trim();
      if (reason === "") fail("reason", correctionMessages.reason);
      else if (reason.length > 200) fail("reason", correctionMessages.reasonTooLong);

      if (failed || delta === null) return z.NEVER;
      return { delta, reason };
    });
}

export type CorrectionFormInput = z.output<ReturnType<typeof correctionInputSchema>>;

// 서버가 확정한 거부를 칸 오류로 바꾼다. 칸을 알 수 없으면 null(시트 알림으로 알린다)
export function rejectionErrors(reason: RejectionReason): ReservationFieldErrors | null {
  switch (reason) {
    case "customer_not_found":
      return { customerId: customerNotFoundMessage };
    case "staff_unavailable":
      return { staffId: staffMessages.unavailable };
    case "treatment_not_found":
      return { treatmentIds: treatmentMessages.notFound };
    case "schedule_out_of_range":
      return { treatmentIds: treatmentMessages.outOfRange };
    case "invalid_treatments":
      return { treatmentIds: treatmentMessages.invalid };
    case "invalid":
      return null;
  }
}
