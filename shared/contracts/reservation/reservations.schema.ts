import { z } from "zod";

import { kst, minuteMs } from "../../date/kst.ts";
import { pathIdSchema } from "../id.schema.ts";

// 예약 시작·조회 날짜의 연도 범위
export const minYear = 2000;
export const maxYear = 2099;

// id 컬럼은 Postgres integer라서 그 범위를 넘는 값은 DB 오류(500) 대신 입력 오류(400)로 돌려준다.
const recordIdSchema = z.number().int().positive().max(2_147_483_647);

// 예약은 고객·시술을 예약 당시 값(스냅샷)으로 담는다. 마스터가 바뀌거나 지워져도 그대로다.
export const reservationCustomerSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  phone: z.string(),
});

// 예약 당시 담당자. 담당자 이름을 바꾸거나 쓰지 않음으로 바꿔도 그대로다
export const reservationStaffSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
});

export const reservationTreatmentSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  duration: z.number().int().positive(),
});

// 서비스 밖에서 받은 결제의 수단
export const paymentMethodSchema = z.enum(["cash", "card", "transfer"]);

// 금액은 정정을 반영한 지금 금액이다. 원 단위 안전 정수
export const reservationPaymentSchema = z.object({
  amount: z.number().int().nonnegative(),
  method: paymentMethodSchema,
});

export const reservationSchema = z.object({
  id: z.number().int().positive(),
  customer: reservationCustomerSchema,
  staff: reservationStaffSchema,
  // 고른 순서가 아니라 요청에 담긴 순서다
  treatments: z.array(reservationTreatmentSchema).min(1),
  startAt: z.number().int(),
  endAt: z.number().int(),
  // 취소하면 원래 내용은 그대로 두고 처음 취소한 시각·사유만 채운다
  cancelledAt: z.number().int().nullable(),
  cancelReason: z.string().nullable(),
  // 결제를 기록하면 완료된다. 완료 시각과 결제는 함께 채워지고 취소된 예약에는 없다
  completedAt: z.number().int().nullable(),
  payment: reservationPaymentSchema.nullable(),
});

export const reservationListQuerySchema = z.object({
  date: z
    .string()
    .refine(isSupportedDate, `${minYear}~${maxYear}년 사이의 날짜만 조회할 수 있어요.`),
  includeCancelled: z.stringbool().default(false),
});

// 이름·소요시간·종료 일시는 보내지 않는다. 서버가 고객·시술·담당자를 확인해 스냅샷과 종료 일시를 정한다.
export const reservationInputSchema = z.object({
  customerId: recordIdSchema,
  // 수정에서 예약 당시 담당자를 그대로 두면 그 담당자가 지금 쓰지 않는 담당자여도 저장된다
  staffId: recordIdSchema,
  treatmentIds: z
    .array(recordIdSchema)
    .min(1, "시술을 1개 이상 선택해주세요.")
    .refine((ids) => new Set(ids).size === ids.length, "같은 시술을 두 번 선택할 수 없어요."),
  startAt: z
    .number()
    .int()
    .refine(
      isSupportedStartAt,
      `시작 일시는 ${minYear}~${maxYear}년(한국 시간)의 분 단위 시각이어야 해요.`,
    ),
});

export const reservationUpdateInputSchema = reservationInputSchema.extend(pathIdSchema.shape);

// 클라이언트가 parse한 값을 서버가 다시 parse한다. 공백만 있으면 사유 없음이다.
export const reservationCancelInputSchema = pathIdSchema.extend({
  reason: z
    .string()
    .trim()
    .max(200, "취소 사유는 200자 이하로 입력해주세요.")
    .nullable()
    .transform((text) => (text === "" ? null : text)),
});

// 서버가 확정한 입력 거부(422). 어느 항목 때문인지 data로 구분한다
export const reservationRejectionSchema = z.discriminatedUnion("reason", [
  z.object({ reason: z.literal("customer_not_found") }),
  z.object({
    reason: z.literal("treatment_not_found"),
    treatmentIds: z.array(z.number().int().positive()),
  }),
  // 시술 시간 합이 너무 길어 종료 일시를 계산할 수 없음
  z.object({ reason: z.literal("schedule_out_of_range") }),
  // 새로 고른 담당자가 없거나 쓰지 않는 담당자임. 화면 문구가 하나라 둘을 나누지 않는다
  z.object({ reason: z.literal("staff_unavailable") }),
]);

// 결제 기록. 받은 금액과 수단만 보낸다. 기록 시각(= 완료 시각)은 서버가 정한다
export const paymentInputSchema = pathIdSchema.extend({
  amount: z.number().int().nonnegative(),
  method: paymentMethodSchema,
});

// 결제 금액 정정 한 건. delta는 부호 있는 증감액, amountAfter는 정정 후 금액이다
export const paymentCorrectionSchema = z.object({
  id: z.number().int().positive(),
  correctedAt: z.number().int(),
  delta: z.number().int(),
  reason: z.string(),
  amountAfter: z.number().int().nonnegative(),
});

// 정정은 더하는 값이라 같은 요청이 두 번 들어가면 두 번 반영된다. 그래서 창에 보이던 지금 금액(expectedAmount)을
// 함께 보내고, 서버의 지금 금액과 같을 때만 반영한다. 같아야 반영되므로 정정 후 금액은 입력만으로 확인한다.
// attemptId는 저장 시도 하나다. 결과를 모른 채 같은 시도를 다시 보내면, 이미 반영됐으면 금액 비교 없이
// 그 결과를 돌려준다(그사이 금액이 다른 정정으로 되돌아왔어도 다시 반영하지 않는다)
export const paymentCorrectionInputSchema = pathIdSchema
  .extend({
    attemptId: z.uuid(),
    expectedAmount: z.number().int().nonnegative(),
    delta: z
      .number()
      .int()
      .refine((delta) => delta !== 0, "증감액을 1원 이상으로 입력해주세요."),
    reason: z
      .string()
      .trim()
      .min(1, "정정 사유를 입력해주세요.")
      .max(200, "정정 사유는 200자 이하로 입력해주세요."),
  })
  .refine(({ expectedAmount, delta }) => isAmount(expectedAmount + delta), {
    message: "정정 후 금액이 0원보다 작아지거나 입력할 수 있는 범위를 넘어요.",
    path: ["delta"],
  });

// 이미 취소·완료되어 더 바꿀 수 없는 예약(409). 재조회에 기대지 않도록 서버가 확인한 예약을 함께 준다.
// 취소인지 완료인지는 확인한 예약의 cancelledAt·completedAt으로 구분한다
export const reservationConflictSchema = z.object({
  reservation: reservationSchema,
});

export type Reservation = z.output<typeof reservationSchema>;
export type ReservationCustomer = z.output<typeof reservationCustomerSchema>;
export type ReservationStaff = z.output<typeof reservationStaffSchema>;
export type ReservationTreatment = z.output<typeof reservationTreatmentSchema>;
export type ReservationPayment = z.output<typeof reservationPaymentSchema>;
export type PaymentMethod = z.output<typeof paymentMethodSchema>;
export type ReservationListQuery = z.input<typeof reservationListQuerySchema>;
export type ReservationInput = z.output<typeof reservationInputSchema>;
export type ReservationUpdateInput = z.output<typeof reservationUpdateInputSchema>;
export type ReservationCancelInput = z.output<typeof reservationCancelInputSchema>;
export type ReservationRejection = z.output<typeof reservationRejectionSchema>;
export type PaymentInput = z.output<typeof paymentInputSchema>;
export type PaymentCorrection = z.output<typeof paymentCorrectionSchema>;
export type PaymentCorrectionInput = z.output<typeof paymentCorrectionInputSchema>;

// 결제 금액: 0원 이상 안전 정수
const isAmount = (amount: number) => Number.isSafeInteger(amount) && amount >= 0;

function isSupportedYear(year: number) {
  return year >= minYear && year <= maxYear;
}

export function isSupportedDate(text: string) {
  const date = kst.parseDate(text);
  return date !== null && isSupportedYear(date.year);
}

// HH:MM 입력과 같아야 하므로 분 경계만 받는다. 초·밀리초가 숨은 시작 시각은 예약할 수 없다
function isSupportedStartAt(ms: number) {
  if (!Number.isSafeInteger(ms) || ms % minuteMs !== 0) return false;
  const startAt = kst(ms);
  return startAt.isValid() && isSupportedYear(startAt.year);
}
