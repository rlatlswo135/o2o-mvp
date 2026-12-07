import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { z } from "zod";

import {
  paymentInputSchema,
  reservationCancelInputSchema,
  reservationConflictSchema,
  reservationInputSchema,
  reservationListQuerySchema,
  reservationRejectionSchema,
  reservationSchema,
  reservationUpdateInputSchema,
} from "./reservations.schema.ts";

// 오류 구분: 없는 예약 404, 이미 취소·완료된 예약 409(확인한 예약 포함), 서버가 확정한 입력 거부 422(사유 포함).
// 형식이 틀린 입력은 계약 검증이 400으로 돌려준다.
export const reservationsContract = {
  list: oc
    .meta(openapi({ method: "GET", path: "/reservations" }))
    .input(reservationListQuerySchema)
    .output(z.array(reservationSchema)),
  create: oc
    .meta(openapi({ method: "POST", path: "/reservations", successStatus: 201 }))
    .input(reservationInputSchema)
    .output(reservationSchema)
    .errors({ UNPROCESSABLE_CONTENT: { data: reservationRejectionSchema } }),
  update: oc
    .meta(openapi({ method: "PUT", path: "/reservations/{id}" }))
    .input(reservationUpdateInputSchema)
    .output(reservationSchema)
    .errors({
      NOT_FOUND: {},
      CONFLICT: { data: reservationConflictSchema },
      UNPROCESSABLE_CONTENT: { data: reservationRejectionSchema },
    }),
  cancel: oc
    .meta(openapi({ method: "POST", path: "/reservations/{id}/cancel" }))
    .input(reservationCancelInputSchema)
    .output(reservationSchema)
    .errors({ NOT_FOUND: {}, CONFLICT: { data: reservationConflictSchema } }),
  // 결제를 기록하면 예약이 완료된다. 예약 한 건에 한 번이다
  recordPayment: oc
    .meta(openapi({ method: "POST", path: "/reservations/{id}/payment" }))
    .input(paymentInputSchema)
    .output(reservationSchema)
    .errors({ NOT_FOUND: {}, CONFLICT: { data: reservationConflictSchema } }),
};
