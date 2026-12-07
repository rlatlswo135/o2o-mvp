import type {
  paymentCorrections,
  reservations,
  reservationTreatments,
} from '@db/schemas/reservations.schema.js';
import type {
  PaymentCorrection,
  Reservation,
  ReservationPayment,
  ReservationTreatment,
} from '@o2o/shared/contracts';

import { paymentMethodSchema } from '@o2o/shared/contracts';

import type { ReservationDraft } from './reservations.repository.js';

type ReservationRow = typeof reservations.$inferSelect;
type ReservationTreatmentRow = typeof reservationTreatments.$inferSelect;
type ReservationInsert = typeof reservations.$inferInsert;
type ReservationTreatmentInsert = typeof reservationTreatments.$inferInsert;

/** 예약 본문과 시술 행의 조인 결과. 예약 하나가 시술 수만큼 행으로 늘어난다. */
type ReservationJoinRow = {
  reservations: ReservationRow;
  reservationTreatments: ReservationTreatmentRow;
};

export function toReservation(
  row: ReservationRow,
  treatmentRows: ReservationTreatmentRow[],
): Reservation {
  if (treatmentRows.length === 0) throw new Error('예약을 응답으로 만들 시술 행이 없어요.');

  return {
    id: row.id,
    customer: { id: row.customerId, name: row.customerName, phone: row.customerPhone },
    staff: { id: row.staffId, name: row.staffName },
    treatments: treatmentRows.map(({ treatmentId, name, duration }) => ({
      id: treatmentId,
      name,
      duration,
    })),
    startAt: row.startAt.getTime(),
    endAt: row.endAt.getTime(),
    cancelledAt: row.cancelledAt?.getTime() ?? null,
    cancelReason: row.cancelReason,
    completedAt: row.completedAt?.getTime() ?? null,
    payment: toPayment(row),
  };
}

// 세 열은 DB 제약으로 함께 채워진다. 수단 값도 제약이 계약의 세 값으로 막는다
function toPayment({ paymentAmount, paymentMethod }: ReservationRow): ReservationPayment | null {
  if (paymentAmount === null || paymentMethod === null) return null;
  return { amount: paymentAmount, method: paymentMethodSchema.parse(paymentMethod) };
}

export function toPaymentCorrection(
  row: typeof paymentCorrections.$inferSelect,
): PaymentCorrection {
  return {
    id: row.id,
    correctedAt: row.correctedAt.getTime(),
    delta: row.delta,
    reason: row.reason,
    amountAfter: row.amountAfter,
  };
}

/** 조인 행을 예약별로 묶고, 조회 순서와 각 예약의 시술 순서를 유지한다. */
export function toReservations(rows: ReservationJoinRow[]): Reservation[] {
  const grouped = new Map<
    number,
    { row: ReservationRow; treatmentRows: ReservationTreatmentRow[] }
  >();

  for (const { reservations: row, reservationTreatments: treatmentRow } of rows) {
    const reservation = grouped.get(row.id);
    if (reservation) reservation.treatmentRows.push(treatmentRow);
    else grouped.set(row.id, { row, treatmentRows: [treatmentRow] });
  }

  return Array.from(grouped.values(), ({ row, treatmentRows }) =>
    toReservation(row, treatmentRows),
  );
}

/** 예약 draft를 본문 행 쓰기 값으로 바꾼다. 등록(insert)과 수정(set)이 함께 쓴다. */
export function toReservationInsert(draft: ReservationDraft): ReservationInsert {
  return {
    customerId: draft.customer.id,
    customerName: draft.customer.name,
    customerPhone: draft.customer.phone,
    staffId: draft.staff.id,
    staffName: draft.staff.name,
    startAt: new Date(draft.startAt),
    endAt: new Date(draft.endAt),
  };
}

/** 시술 스냅샷을 요청 순서대로 position을 매겨 시술 행 쓰기 값으로 바꾼다. */
export function toReservationTreatmentInserts(
  reservationId: number,
  treatments: ReservationTreatment[],
): ReservationTreatmentInsert[] {
  return treatments.map((treatment, position) => ({
    reservationId,
    position,
    treatmentId: treatment.id,
    name: treatment.name,
    duration: treatment.duration,
  }));
}
