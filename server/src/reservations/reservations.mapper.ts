import type { reservations, reservationTreatments } from '@db/schemas/reservations.schema.js';
import type { Reservation } from '@o2o/shared/contracts';

/** 예약 본문과 시술 행의 조인 결과. 예약 하나가 시술 수만큼 행으로 늘어난다. */
type ReservationJoinRow = {
  reservations: typeof reservations.$inferSelect;
  reservationTreatments: typeof reservationTreatments.$inferSelect;
};

/** 한 예약의 행들만 받는다. 저장 직후처럼 행이 하나도 없을 수 없는 곳에서 쓴다. */
export function toReservation(rows: ReservationJoinRow[]): Reservation {
  const [reservation] = toReservations(rows);
  if (!reservation) throw new Error('저장한 예약을 응답으로 만들지 못했어요.');
  return reservation;
}

/** 조인 행을 예약 단위로 묶는다. 행은 예약별로, 예약 안에서는 시술 순서(position)대로 와야 한다. */
export function toReservations(rows: ReservationJoinRow[]): Reservation[] {
  const grouped = new Map<number, Reservation>();

  for (const { reservations: row, reservationTreatments: treatmentRow } of rows) {
    const treatment = {
      id: treatmentRow.treatmentId,
      name: treatmentRow.name,
      duration: treatmentRow.duration,
    };
    const reservation = grouped.get(row.id);

    if (reservation) {
      reservation.treatments.push(treatment);
      continue;
    }

    grouped.set(row.id, {
      id: row.id,
      customer: { id: row.customerId, name: row.customerName, phone: row.customerPhone },
      treatments: [treatment],
      startAt: row.startAt.getTime(),
      endAt: row.endAt.getTime(),
      cancelledAt: row.cancelledAt?.getTime() ?? null,
      cancelReason: row.cancelReason,
    });
  }

  return [...grouped.values()];
}
