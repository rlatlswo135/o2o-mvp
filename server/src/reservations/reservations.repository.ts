import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { reservations, reservationTreatments } from '@db/schemas/reservations.schema.js';
import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, eq, gte, isNull, lt } from 'drizzle-orm';

// 이미 시작된 트랜잭션 안에서 쿼리하는 통로. 한 작업의 모든 쿼리는 루트 db가 아니라 이것으로 한다.
export type Transaction = Parameters<Parameters<NodePgDatabase['transaction']>[0]>[0];

@Injectable()
export class ReservationsRepository {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  /**
   * 서비스가 '여기부터 여기까지 한 작업'을 정한다. work가 정상 종료하면 커밋, 예외를 던지면 롤백한다.
   * work의 반환값과 예외는 그대로 호출자에게 간다. 거부 결과를 반환하는 것은 롤백 신호가 아니므로
   * 거부 판단은 쓰기 전에 끝내야 한다.
   */
  transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.db.transaction(work);
  }

  async findAll(from: Date, to: Date, includeCancelled: boolean): Promise<ReservationJoinRow[]> {
    return this.db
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
  }
}

export type ReservationJoinRow = {
  reservations: typeof reservations.$inferSelect;
  reservationTreatments: typeof reservationTreatments.$inferSelect;
};
