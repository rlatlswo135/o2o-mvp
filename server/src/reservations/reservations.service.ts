import type {
  Reservation,
  ReservationCancelInput,
  ReservationInput,
  ReservationRejection,
  ReservationUpdateInput,
} from '@o2o/shared/contracts';

import { Injectable } from '@nestjs/common';

import type {
  Created,
  NotFound,
  Rejected,
  ServiceResult,
  Updated,
} from '@/shared/service-result.js';

import { ReservationsRepository } from './reservations.repository.js';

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

@Injectable()
export class ReservationsService {
  constructor(private readonly reservations: ReservationsRepository) {}

  /** date는 계약이 2000~2099년의 YYYY-MM-DD로 확인한 값이다. */
  getReservations(_date: string, _includeCancelled: boolean): Promise<Reservation[]> {
    throw new Error('단위 5에서 구현');
  }

  createReservation(_input: ReservationInput): Promise<CreateReservationResult> {
    throw new Error('단위 4에서 구현');
  }

  updateReservation(_input: ReservationUpdateInput): Promise<UpdateReservationResult> {
    throw new Error('단위 6에서 구현');
  }

  cancelReservation(_input: ReservationCancelInput): Promise<CancelReservationResult> {
    throw new Error('단위 7에서 구현');
  }
}
