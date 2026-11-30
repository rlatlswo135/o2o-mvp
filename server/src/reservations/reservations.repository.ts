import type { Reservation, ReservationCustomer, ReservationTreatment } from '@o2o/shared/contracts';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { reservations, reservationTreatments } from '@db/schemas/reservations.schema.js';
import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, eq, gte, isNull, lt } from 'drizzle-orm';

import type { Transaction } from '@/shared/transaction/transaction.service.js';

import { toReservation, toReservations } from './reservations.mapper.js';

/** 저장할 예약. 고객·시술 스냅샷과 종료 시각은 서비스가 확인·계산해서 정한다. */
export type ReservationDraft = {
  customer: ReservationCustomer;
  treatments: ReservationTreatment[];
  startAt: number;
  endAt: number;
};

@Injectable()
export class ReservationsRepository {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  async findAll(from: Date, to: Date, includeCancelled: boolean): Promise<Reservation[]> {
    const rows = await this.db
      .select({ reservations, reservationTreatments })
      .from(reservations)
      .innerJoin(reservationTreatments, eq(reservationTreatments.reservationId, reservations.id))
      .where(
        and(
          gte(reservations.startAt, from),
          lt(reservations.startAt, to),
          includeCancelled ? undefined : isNull(reservations.cancelledAt),
        ),
      )
      .orderBy(
        asc(reservations.startAt),
        asc(reservations.id),
        asc(reservationTreatments.position),
      );
    return toReservations(rows);
  }

  /**
   * 본문을 먼저 넣어 예약 id를 받고, 그 id로 시술 스냅샷을 요청 순서(position)대로 넣는다.
   * 두 번 쓰므로 tx가 없으면 스스로 트랜잭션을 열어 둘을 묶는다.
   */
  insert(draft: ReservationDraft, tx?: Transaction): Promise<Reservation> {
    return tx
      ? this.insertWith(tx, draft)
      : this.db.transaction((own) => this.insertWith(own, draft));
  }

  private async insertWith(tx: Transaction, draft: ReservationDraft): Promise<Reservation> {
    const [row] = await tx
      .insert(reservations)
      .values({
        customerId: draft.customer.id,
        customerName: draft.customer.name,
        customerPhone: draft.customer.phone,
        startAt: new Date(draft.startAt),
        endAt: new Date(draft.endAt),
      })
      .returning();
    if (!row) throw new Error('예약을 저장했지만 저장한 행을 돌려받지 못했어요.');

    const treatmentRows = await tx
      .insert(reservationTreatments)
      .values(
        draft.treatments.map((treatment, position) => ({
          reservationId: row.id,
          position,
          treatmentId: treatment.id,
          name: treatment.name,
          duration: treatment.duration,
        })),
      )
      .returning();

    return toReservation(
      treatmentRows
        .toSorted((a, b) => a.position - b.position)
        .map((treatmentRow) => ({ reservations: row, reservationTreatments: treatmentRow })),
    );
  }
}
