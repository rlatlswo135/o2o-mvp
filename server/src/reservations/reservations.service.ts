import type {
  PaymentCorrection,
  PaymentCorrectionInput,
  PaymentInput,
  Reservation,
  ReservationCancelInput,
  ReservationInput,
  ReservationRejection,
  ReservationTreatment,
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
import type { Transaction } from '@/shared/transaction/transaction.service.js';

import { TransactionService } from '@/shared/transaction/transaction.service.js';

import type { ReservationDraft } from './reservations.repository.js';

import { CustomersRepository } from '../customers/customers.repository.js';
import { StaffRepository } from '../staff/staff.repository.js';
import { TreatmentsRepository } from '../treatments/treatments.repository.js';
import { ReservationsRepository } from './reservations.repository.js';

@Injectable()
export class ReservationsService {
  constructor(
    private readonly transaction: TransactionService,
    private readonly reservations: ReservationsRepository,
    private readonly customers: CustomersRepository,
    private readonly staff: StaffRepository,
    private readonly treatments: TreatmentsRepository,
  ) {}

  /** date는 계약이 2000~2099년의 YYYY-MM-DD로 확인한 값이다. */
  async getReservations(date: string, includeCancelled: boolean): Promise<Reservation[]> {
    const { from, to } = kst.parseDate(date)!.dayRange();
    return this.reservations.findAll(new Date(from), new Date(to), includeCancelled);
  }

  // 클라이언트는 id와 시작 시각만 보낸다. 이름·전화·시술명·소요시간은 마스터에서, 종료 시각은 계산으로 정한다(I4).
  // 확인·계산(거부 판단)을 모두 끝낸 뒤에 쓴다. 거부는 반환일 뿐 롤백 신호가 아니라서,
  // 쓰고 나서 거부하면 쓴 행이 커밋된다.
  createReservation(input: ReservationInput): Promise<CreateReservationResult> {
    return this.transaction.run(async (tx) => {
      const customer = await this.resolveCustomer(input.customerId, tx);
      if (customer.kind === 'rejected') return customer;

      const staff = await this.resolveStaff(input.staffId, tx);
      if (staff.kind === 'rejected') return staff;

      const treatments = await this.snapshotTreatments(input.treatmentIds, tx);
      if (treatments.kind === 'rejected') return treatments;

      const endAt = computeEndAt(input.startAt, treatments.snapshot);
      if (endAt.kind === 'rejected') return endAt;

      const reservation = await this.reservations.insert(
        {
          customer: customer.customer,
          staff: staff.staff,
          treatments: treatments.snapshot,
          startAt: input.startAt,
          endAt: endAt.endAt,
        },
        tx,
      );
      return { kind: 'created', reservation };
    });
  }

  // 먼저 본문 행을 잠그고 읽은 뒤 판단한다. 같은 예약을 다루는 수정·취소는 이 잠금 앞에서 줄을 서므로
  // 읽은 '미취소·미완료'가 쓰기 때까지 유지된다(I5). 그대로 둔 고객·시술은 예약 당시 값을 쓰고, 새로 고른 것만
  // 마스터에서 확인한다(I3). 담당자도 같다. 종료 시각은 합친 스냅샷으로 다시 계산한다(I1).
  updateReservation(input: ReservationUpdateInput): Promise<UpdateReservationResult> {
    return this.transaction.run(async (tx) => {
      const current = await this.reservations.findForUpdate(input.id, tx);
      if (!current) return { kind: 'not_found' };

      if (isClosed(current)) return { kind: 'closed', reservation: current };

      const customer =
        input.customerId === current.customer.id
          ? { kind: 'ok' as const, customer: current.customer }
          : await this.resolveCustomer(input.customerId, tx);

      if (customer.kind === 'rejected') return customer;

      // 그대로 둔 담당자는 지금 쓰지 않는 담당자여도 예약 당시 값으로 둔다
      const staff =
        input.staffId === current.staff.id
          ? { kind: 'ok' as const, staff: current.staff }
          : await this.resolveStaff(input.staffId, tx);

      if (staff.kind === 'rejected') return staff;

      const kept = new Map(current.treatments.map((item) => [item.id, item]));
      const added = await this.snapshotTreatments(
        input.treatmentIds.filter((id) => !kept.has(id)),
        tx,
      );
      if (added.kind === 'rejected') return added;

      // 요청 순서대로 기존 것은 예약 당시 값, 새것은 방금 확인한 마스터 값으로 합친다
      const fresh = new Map(added.snapshot.map((item) => [item.id, item]));
      const snapshot = input.treatmentIds.flatMap((id) => kept.get(id) ?? fresh.get(id) ?? []);

      const endAt = computeEndAt(input.startAt, snapshot);
      if (endAt.kind === 'rejected') return endAt;

      const reservation = await this.reservations.update(
        current.id,
        {
          customer: customer.customer,
          staff: staff.staff,
          treatments: snapshot,
          startAt: input.startAt,
          endAt: endAt.endAt,
        },
        tx,
      );
      return { kind: 'updated', reservation };
    });
  }

  // 수정과 같은 순서(잠금 → 판단 → 쓰기)로 행을 다룬다. 두 취소나 수정·취소가 겹치면 뒤 요청은 잠금에서
  // 기다렸다가 앞 요청이 남긴 취소를 읽고 409로 끝나므로, 최초 취소가 덮이거나 되살아나지 않는다(I5).
  cancelReservation(input: ReservationCancelInput): Promise<CancelReservationResult> {
    return this.transaction.run(async (tx) => {
      const current = await this.reservations.findForUpdate(input.id, tx);
      if (!current) return { kind: 'not_found' };

      if (isClosed(current)) return { kind: 'closed', reservation: current };

      const reservation = await this.reservations.cancel(current.id, input.reason, tx);
      return { kind: 'cancelled', reservation };
    });
  }

  // 취소와 같은 순서로 다룬다. 같은 예약에 결제 기록이 겹치면 뒤 요청은 앞 요청이 남긴 완료를 읽고 409로 끝나
  // 결제는 한 번만 기록된다. 시작 시각 전에도 기록할 수 있다(선결제)
  recordPayment({ id, ...payment }: PaymentInput): Promise<RecordPaymentResult> {
    return this.transaction.run(async (tx) => {
      const current = await this.reservations.findForUpdate(id, tx);
      if (!current) return { kind: 'not_found' };

      if (isClosed(current)) return { kind: 'closed', reservation: current };

      const reservation = await this.reservations.complete(current.id, payment, tx);
      return { kind: 'recorded', reservation };
    });
  }

  // 결제 기록과 같은 순서로 다룬다. 같은 기준 금액으로 정정이 겹치면 뒤 요청은 앞 정정이 바꾼 금액을 읽고
  // 409로 끝나 한 번만 반영된다. 같은 저장 시도를 다시 보내면 금액 비교 전에 이미 반영된 것을 알아보고
  // 지금 예약을 돌려준다. 정정 후 금액(기준 금액 + 증감액)의 범위는 계약이 확인했다
  correctPayment({
    id,
    attemptId,
    expectedAmount,
    delta,
    reason,
  }: PaymentCorrectionInput): Promise<CorrectPaymentResult> {
    return this.transaction.run(async (tx) => {
      const current = await this.reservations.findForUpdate(id, tx);
      if (!current) return { kind: 'not_found' };

      if (current.payment === null) return { kind: 'not_completed', reservation: current };
      if (await this.reservations.hasCorrectionAttempt(current.id, attemptId, tx)) {
        return { kind: 'corrected', reservation: current };
      }
      if (current.payment.amount !== expectedAmount) {
        return { kind: 'amount_changed', reservation: current };
      }

      const reservation = await this.reservations.correctPayment(
        current.id,
        { delta, reason, amountAfter: expectedAmount + delta, attemptId },
        tx,
      );
      return { kind: 'corrected', reservation };
    });
  }

  async getPaymentCorrections(
    id: number,
  ): Promise<ServiceResult<'ok', { corrections: PaymentCorrection[] }> | NotFound> {
    const corrections = await this.reservations.findCorrections(id);
    return corrections ? { kind: 'ok', corrections } : { kind: 'not_found' };
  }

  private async resolveCustomer(
    customerId: number,
    tx: Transaction,
  ): Promise<
    ServiceResult<'ok', { customer: ReservationDraft['customer'] }> | Rejected<ReservationRejection>
  > {
    const customer = await this.customers.findById(customerId, tx);
    if (!customer) return { kind: 'rejected', reason: 'customer_not_found' };
    return { kind: 'ok', customer };
  }

  /** 새로 고른 담당자는 있고 쓰는 담당자여야 한다. 없음·쓰지 않음은 화면 문구가 같아 한 사유로 거절한다. */
  private async resolveStaff(
    staffId: number,
    tx: Transaction,
  ): Promise<
    ServiceResult<'ok', { staff: ReservationDraft['staff'] }> | Rejected<ReservationRejection>
  > {
    const member = await this.staff.findById(staffId, tx);
    if (!member?.active) return { kind: 'rejected', reason: 'staff_unavailable' };
    return { kind: 'ok', staff: { id: member.id, name: member.name } };
  }

  /** 받은 id 순서대로 마스터 값을 스냅샷으로 만든다. 수정에서는 새로 고른 id만 넘긴다(I3). */
  private async snapshotTreatments(
    treatmentIds: number[],
    tx: Transaction,
  ): Promise<
    ServiceResult<'ok', { snapshot: ReservationTreatment[] }> | Rejected<ReservationRejection>
  > {
    const rows = await this.treatments.findByIds(treatmentIds, tx);
    const found = new Map(rows.map((item) => [item.id, item]));

    const snapshot: ReservationTreatment[] = [];
    const missing: number[] = [];

    treatmentIds.forEach((id) => {
      const treatment = found.get(id);
      // 스냅샷에는 예약에 남길 필드만 담는다(가격은 담지 않는다).
      if (treatment)
        snapshot.push({ id: treatment.id, name: treatment.name, duration: treatment.duration });
      else missing.push(id);
    });

    if (missing.length > 0) {
      return { kind: 'rejected', reason: 'treatment_not_found', treatmentIds: missing };
    }
    return { kind: 'ok', snapshot };
  }
}

// I1: 종료 시각 = 시작 시각 + 이 예약 스냅샷의 소요시간 합. 달력 밖이면 계산할 수 없다
function computeEndAt(
  startAt: number,
  treatments: ReservationTreatment[],
): ServiceResult<'ok', { endAt: number }> | Rejected<ReservationRejection> {
  const minutes = treatments.reduce((sum, item) => sum + item.duration, 0);
  const endAt = kst(startAt).addMinutes(minutes);
  if (!endAt) return { kind: 'rejected', reason: 'schedule_out_of_range' };
  return { kind: 'ok', endAt: endAt.ms };
}

// 취소·완료된 예약은 더 바꿀 수 없다
const isClosed = ({ cancelledAt, completedAt }: Reservation) =>
  cancelledAt !== null || completedAt !== null;

// 서비스는 HTTP와 oRPC를 모른다. 무슨 일이 있었는지(kind)만 돌려주고, 응답 코드로 바꾸는 일은 컨트롤러가 한다.
// 거부·없음·이미 취소·완료는 예외가 아니라 결과다. 예외는 '저장이 실패했다'는 뜻으로만 남겨 둔다.
type Closed = ServiceResult<'closed', { reservation: Reservation }>;

export type CreateReservationResult =
  | Created<{ reservation: Reservation }>
  | Rejected<ReservationRejection>;

export type UpdateReservationResult =
  | Updated<{ reservation: Reservation }>
  | NotFound
  | Closed
  | Rejected<ReservationRejection>;

export type CancelReservationResult =
  | ServiceResult<'cancelled', { reservation: Reservation }>
  | NotFound
  | Closed;

export type CorrectPaymentResult =
  | ServiceResult<'corrected', { reservation: Reservation }>
  | NotFound
  // 완료되지 않은(미완료·취소) 예약
  | ServiceResult<'not_completed', { reservation: Reservation }>
  // 지금 금액이 창에 보이던 기준 금액과 다름
  | ServiceResult<'amount_changed', { reservation: Reservation }>;

export type RecordPaymentResult =
  | ServiceResult<'recorded', { reservation: Reservation }>
  | NotFound
  | Closed;
