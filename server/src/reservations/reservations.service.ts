import type {
  Reservation,
  ReservationCancelInput,
  ReservationInput,
  ReservationRejection,
  ReservationUpdateInput,
} from '@o2o/shared/contracts';

import { Injectable } from '@nestjs/common';
import { kst } from '@o2o/shared/date';

import type {
  Created,
  NotFound,
  Rejected,
  ServiceResult,
  Updated,
} from '@/shared/service-result.js';

import type { ReservationJoinRow } from './reservations.repository.js';

import { ReservationsRepository } from './reservations.repository.js';

@Injectable()
export class ReservationsService {
  constructor(private readonly reservations: ReservationsRepository) {}

  /** date는 계약이 2000~2099년의 YYYY-MM-DD로 확인한 값이다. */
  async getReservations(date: string, includeCancelled: boolean): Promise<Reservation[]> {
    const { from, to } = kst.parseDate(date)!.dayRange();
    const rows = await this.reservations.findAll(new Date(from), new Date(to), includeCancelled);
    return toReservations(rows);
  }

  createReservation(_input: ReservationInput): Promise<CreateReservationResult> {
    throw new Error('단위 4에서 구현');
  }

  async updateReservation(_input: ReservationUpdateInput): Promise<UpdateReservationResult> {
    await this.reservations.transaction(async (tx) => {
      // 업데이트
      // reservaton treatment
    });
    throw new Error('단위 6에서 구현');
  }

  cancelReservation(_input: ReservationCancelInput): Promise<CancelReservationResult> {
    throw new Error('단위 7에서 구현');
  }
}

function toReservations(rows: ReservationJoinRow[]): Reservation[] {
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

// 서비스는 HTTP와 oRPC를 모른다. 무슨 일이 있었는지(kind)만 돌려주고, 응답 코드로 바꾸는 일은 컨트롤러가 한다.
// 거부·없음·이미 취소는 예외가 아니라 결과다. 예외는 '저장이 실패했다'는 뜻으로만 남겨 둔다.
type AlreadyCancelled = ServiceResult<'already_cancelled', { reservation: Reservation }>;

export type CreateReservationResult =
  | Created<{ reservation: Reservation }>
  | Rejected<ReservationRejection>;

export type UpdateReservationResult =
  | Updated<{ reservation: Reservation }>
  | NotFound
  | AlreadyCancelled
  | Rejected<ReservationRejection>;

export type CancelReservationResult =
  | ServiceResult<'cancelled', { reservation: Reservation }>
  | NotFound
  | AlreadyCancelled;
