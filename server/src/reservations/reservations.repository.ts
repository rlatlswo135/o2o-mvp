import type {
  PaymentCorrection,
  PaymentInput,
  Reservation,
  ReservationCustomer,
  ReservationStaff,
  ReservationTreatment,
} from '@o2o/shared/contracts';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import {
  paymentCorrections,
  reservations,
  reservationTreatments,
} from '@db/schemas/reservations.schema.js';
import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, desc, eq, gte, isNotNull, isNull, lt } from 'drizzle-orm';

import type { Transaction } from '@/shared/transaction/transaction.service.js';

import {
  toPaymentCorrection,
  toReservation,
  toReservationInsert,
  toReservations,
  toReservationTreatmentInserts,
} from './reservations.mapper.js';

// 수정·취소·결제 기록을 받을 수 있는 예약: 아직 취소되지도 완료되지도 않았다
const isOpen = and(isNull(reservations.cancelledAt), isNull(reservations.completedAt));

/** 저장할 예약. 고객·담당자·시술 스냅샷과 종료 시각은 서비스가 확인·계산해서 정한다. */
export type ReservationDraft = {
  customer: ReservationCustomer;
  staff: ReservationStaff;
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

  /**
   * 수정·취소·결제가 판단하기 전에 부른다. 본문 행을 FOR UPDATE로 잠가, 같은 예약을 다루는 다른 요청은
   * 이 트랜잭션이 끝날 때까지 여기서 기다린다. 잠금은 트랜잭션 안에서만 의미가 있어 tx를 꼭 받는다.
   */
  async findForUpdate(id: number, tx: Transaction): Promise<Reservation | undefined> {
    const [row] = await tx.select().from(reservations).where(eq(reservations.id, id)).for('update');
    if (!row) return undefined;

    // 시술은 잠금을 얻은 뒤 새 문장으로 읽는다. READ COMMITTED는 문장마다 새 시점을 보므로 앞선 요청이
    // 커밋한 시술까지 보인다. 조인 한 문장으로 잠그면 기다린 뒤 본문만 새 값이고 시술은 옛 값으로 남는다.
    return toReservation(row, await this.findTreatmentRows(id, tx));
  }

  /**
   * 취소 시각·사유만 채우고 본문·시술은 그대로 둔다. 취소·완료되지 않은 행만 고치므로 최초 취소가 덮이지 않고,
   * 잠금 없이 불려 다른 취소·결제 기록과 겹치면 예외로 롤백한다(I5).
   */
  async cancel(id: number, reason: string | null, tx?: Transaction): Promise<Reservation> {
    const [row] = await (tx ?? this.db)
      .update(reservations)
      .set({ cancelledAt: new Date(), cancelReason: reason })
      .where(and(eq(reservations.id, id), isOpen))
      .returning();
    if (!row) throw new Error('취소·완료되지 않은 예약을 찾지 못해 취소하지 않았어요.');

    const reservationTreatments = await this.findTreatmentRows(id, tx);
    return toReservation(row, reservationTreatments);
  }

  /** 결제를 기록해 완료한다. 취소와 같은 방식으로 취소·완료되지 않은 행만 고친다. */
  async complete(
    id: number,
    { amount, method }: Omit<PaymentInput, 'id'>,
    tx?: Transaction,
  ): Promise<Reservation> {
    const [row] = await (tx ?? this.db)
      .update(reservations)
      .set({ completedAt: new Date(), paymentAmount: amount, paymentMethod: method })
      .where(and(eq(reservations.id, id), isOpen))
      .returning();
    if (!row) throw new Error('취소·완료되지 않은 예약을 찾지 못해 결제를 기록하지 않았어요.');

    const reservationTreatments = await this.findTreatmentRows(id, tx);
    return toReservation(row, reservationTreatments);
  }

  /**
   * 지금 결제 금액을 정정 후 금액으로 바꾸고 정정 한 건을 남긴다. 둘을 함께 써야 해서 tx를 꼭 받는다.
   * 완료된 행만 고친다. 기준 금액 비교는 잠금 뒤 서비스가 한다.
   */
  async correctPayment(
    id: number,
    correction: Pick<PaymentCorrection, 'delta' | 'reason' | 'amountAfter'> & { attemptId: string },
    tx: Transaction,
  ): Promise<Reservation> {
    const [row] = await tx
      .update(reservations)
      .set({ paymentAmount: correction.amountAfter })
      .where(and(eq(reservations.id, id), isNotNull(reservations.completedAt)))
      .returning();
    if (!row) throw new Error('완료된 예약을 찾지 못해 결제를 정정하지 않았어요.');

    await tx
      .insert(paymentCorrections)
      .values({ reservationId: id, correctedAt: new Date(), ...correction });
    return toReservation(row, await this.findTreatmentRows(id, tx));
  }

  /** 이 저장 시도로 이미 남긴 정정이 있는지. 예약 행을 잠근 뒤 부른다. */
  async hasCorrectionAttempt(
    reservationId: number,
    attemptId: string,
    tx: Transaction,
  ): Promise<boolean> {
    const [found] = await tx
      .select({ id: paymentCorrections.id })
      .from(paymentCorrections)
      .where(
        and(
          eq(paymentCorrections.reservationId, reservationId),
          eq(paymentCorrections.attemptId, attemptId),
        ),
      );
    return found !== undefined;
  }

  /** 정정 이력을 최근 것부터 돌려준다. 예약이 없으면 undefined. */
  async findCorrections(reservationId: number): Promise<PaymentCorrection[] | undefined> {
    const [found] = await this.db
      .select({ id: reservations.id })
      .from(reservations)
      .where(eq(reservations.id, reservationId));
    if (!found) return undefined;

    const rows = await this.db
      .select()
      .from(paymentCorrections)
      .where(eq(paymentCorrections.reservationId, reservationId))
      .orderBy(desc(paymentCorrections.id));
    return rows.map(toPaymentCorrection);
  }

  /**
   * 본문을 고치고 그 예약의 시술 행만 지운 뒤 draft 순서대로 다시 넣는다.
   * 취소·완료되지 않은 행만 고친다. 잠금 없이 불려 취소·결제 기록과 겹쳐도 덮어쓰지 않고 예외로 롤백한다.
   */
  update(id: number, draft: ReservationDraft, tx?: Transaction): Promise<Reservation> {
    return tx
      ? this.updateWith(tx, id, draft)
      : this.db.transaction((own) => this.updateWith(own, id, draft));
  }

  private findTreatmentRows(reservationId: number, tx?: Transaction) {
    return (tx ?? this.db)
      .select()
      .from(reservationTreatments)
      .where(eq(reservationTreatments.reservationId, reservationId))
      .orderBy(asc(reservationTreatments.position));
  }

  private async insertWith(tx: Transaction, draft: ReservationDraft): Promise<Reservation> {
    const [row] = await tx.insert(reservations).values(toReservationInsert(draft)).returning();
    if (!row) throw new Error('예약을 저장했지만 저장한 행을 돌려받지 못했어요.');
    return this.insertTreatments(tx, row, draft.treatments);
  }

  private async updateWith(
    tx: Transaction,
    id: number,
    draft: ReservationDraft,
  ): Promise<Reservation> {
    const [row] = await tx
      .update(reservations)
      .set(toReservationInsert(draft))
      .where(and(eq(reservations.id, id), isOpen))
      .returning();
    if (!row) throw new Error('취소·완료되지 않은 예약을 찾지 못해 수정하지 않았어요.');

    await tx.delete(reservationTreatments).where(eq(reservationTreatments.reservationId, id));
    return this.insertTreatments(tx, row, draft.treatments);
  }

  private async insertTreatments(
    tx: Transaction,
    row: typeof reservations.$inferSelect,
    treatments: ReservationTreatment[],
  ): Promise<Reservation> {
    const treatmentRows = await tx
      .insert(reservationTreatments)
      .values(toReservationTreatmentInserts(row.id, treatments))
      .returning();

    return toReservation(
      row,
      treatmentRows.toSorted((a, b) => a.position - b.position),
    );
  }
}
