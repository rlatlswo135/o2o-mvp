import { reservations } from '@db/schemas/reservations.schema.js';
import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, gte, isNotNull, lt } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';

/** 매출로 세는 예약 한 건. 담당자는 예약 당시 값이다. */
export type PaidReservation = {
  startAt: number;
  staffId: number;
  staffName: string;
  amount: number;
};

@Injectable()
export class SalesRepository {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  /** 기간 안에 시작하는 예약 가운데 결제를 기록한 것. 취소된 예약에는 결제가 없어 걸리지 않는다. */
  async findPaid(from: Date, to: Date): Promise<PaidReservation[]> {
    const rows = await this.db
      .select({
        startAt: reservations.startAt,
        staffId: reservations.staffId,
        staffName: reservations.staffName,
        amount: reservations.paymentAmount,
      })
      .from(reservations)
      .where(
        and(
          gte(reservations.startAt, from),
          lt(reservations.startAt, to),
          isNotNull(reservations.paymentAmount),
        ),
      );
    return rows.map((row) => ({ ...row, startAt: row.startAt.getTime(), amount: row.amount! }));
  }
}
