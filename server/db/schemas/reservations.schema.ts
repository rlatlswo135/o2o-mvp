import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

// 고객·시술은 예약 당시 값(스냅샷)으로 저장한다. 마스터를 바꾸거나 지워도 과거 예약은 그대로다.
// 그래서 customer_id·treatment_id·staff_id에는 외래 키를 걸지 않는다. 걸면 고객 삭제가 막히거나(restrict) 예약까지 지워진다(cascade).
// id는 identity라 다시 쓰이지 않으므로 '같은 고객·시술을 유지'하는 수정을 id로 판단할 수 있다.
export const reservations = pgTable(
  'reservations',
  {
    id: integer().generatedAlwaysAsIdentity().primaryKey(),
    customerId: integer().notNull(),
    customerName: text().notNull(),
    customerPhone: text().notNull(),
    // 담당자도 예약 당시 id·이름이다. 담당자 이름을 바꾸거나 쓰지 않음으로 바꿔도 과거 예약은 그대로다
    staffId: integer().notNull(),
    staffName: text().notNull(),
    startAt: timestamp({ withTimezone: true }).notNull(),
    endAt: timestamp({ withTimezone: true }).notNull(),
    // 처음 취소한 시각·사유. 한 번 채우면 덮어쓰지 않는다
    cancelledAt: timestamp({ withTimezone: true }),
    cancelReason: text(),
    // 결제를 기록한 시각(= 완료 시각)·지금 결제 금액(정정을 반영한 값)·수단. 셋은 함께 채운다
    completedAt: timestamp({ withTimezone: true }),
    paymentAmount: bigint({ mode: 'number' }),
    paymentMethod: text(),
  },
  (table) => [
    check('reservations_end_after_start', sql`${table.endAt} > ${table.startAt}`),
    check(
      'reservations_reason_only_when_cancelled',
      sql`${table.cancelReason} is null or ${table.cancelledAt} is not null`,
    ),
    check(
      'reservations_payment_with_completion',
      sql`(${table.completedAt} is null and ${table.paymentAmount} is null and ${table.paymentMethod} is null) or (${table.completedAt} is not null and ${table.paymentAmount} is not null and ${table.paymentMethod} is not null)`,
    ),
    check(
      'reservations_completed_or_cancelled',
      sql`${table.completedAt} is null or ${table.cancelledAt} is null`,
    ),
    check(
      'reservations_payment_amount_range',
      sql`${table.paymentAmount} between 0 and 9007199254740991`,
    ),
    check(
      'reservations_payment_method',
      sql`${table.paymentMethod} in ('cash', 'card', 'transfer')`,
    ),
    // 날짜별 조회: 한국 시간 그날 0시 이상 다음 날 0시 미만에 시작한 예약을 시작 시각·id 순으로
    index('reservations_start_at_id_idx').on(table.startAt, table.id),
  ],
);

// 예약에 담긴 시술의 예약 당시 이름·소요시간. position은 요청에 담긴 순서다
export const reservationTreatments = pgTable(
  'reservation_treatments',
  {
    reservationId: integer()
      .notNull()
      .references(() => reservations.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    treatmentId: integer().notNull(),
    name: text().notNull(),
    duration: bigint({ mode: 'number' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.reservationId, table.position] }),
    unique('reservation_treatments_reservation_treatment_unique').on(
      table.reservationId,
      table.treatmentId,
    ),
    check(
      'reservation_treatments_duration_range',
      sql`${table.duration} between 1 and 9007199254740991`,
    ),
  ],
);

// 결제 금액 정정 이력. 지운 적 없이 쌓기만 한다. 예약의 payment_amount는 마지막 정정 후 금액과 같다.
// 정정 후 금액은 그때의 금액 + 증감액이다. 최근 것부터 볼 때 id 역순이다.
// attempt_id는 화면의 저장 시도 하나다. 결과를 모른 채 같은 시도를 다시 보내도 한 번만 남는다
export const paymentCorrections = pgTable(
  'payment_corrections',
  {
    id: integer().generatedAlwaysAsIdentity().primaryKey(),
    reservationId: integer()
      .notNull()
      .references(() => reservations.id, { onDelete: 'cascade' }),
    correctedAt: timestamp({ withTimezone: true }).notNull(),
    delta: bigint({ mode: 'number' }).notNull(),
    reason: text().notNull(),
    amountAfter: bigint({ mode: 'number' }).notNull(),
    attemptId: uuid().notNull(),
  },
  (table) => [
    unique('payment_corrections_attempt_unique').on(table.reservationId, table.attemptId),
    check(
      'payment_corrections_delta_range',
      sql`${table.delta} <> 0 and ${table.delta} between -9007199254740991 and 9007199254740991`,
    ),
    check(
      'payment_corrections_amount_after_range',
      sql`${table.amountAfter} between 0 and 9007199254740991`,
    ),
    check('payment_corrections_reason_not_blank', sql`btrim(${table.reason}) <> ''`),
    index('payment_corrections_reservation_id_idx').on(table.reservationId, table.id),
  ],
);
