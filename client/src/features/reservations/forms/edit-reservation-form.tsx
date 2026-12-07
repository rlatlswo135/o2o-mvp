import type { Reservation, ReservationInput } from "@o2o/shared/contracts";

import { kst } from "@o2o/shared/date";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

import type { NoticeContent } from "@/shared/ui";

import { toast } from "@/shared/ui";

import type { ReservationFormProps } from "./reservation-form.tsx";

import { reservationMutationKeys, updateReservation } from "../reservations.api.ts";
import { rejectionErrors } from "../reservations.schema.ts";
import { formatDay, formatMoment } from "../reservations.util.ts";
import { ReservationForm } from "./reservation-form.tsx";
import { alreadyCompleted } from "./reservation-notices.ts";

export type EditReservationFormProps = {
  reservation: Reservation;
  onFinish: (result: { date: string }) => void;
  onClose: () => void;
};

const saveRejected: NoticeContent = {
  tone: "danger",
  title: "예약을 변경할 수 없어요.",
  description: "고객·시술·날짜·시각을 다시 확인해주세요.",
};

// 반영됐을 수도 있어 '예약은 바뀌지 않았다'고 단정하지 않는다
const saveUnknown: NoticeContent = {
  tone: "warning",
  title: "변경됐는지 확인하지 못했어요.",
  description:
    "서버에 반영됐을 수도 있어요. 입력 내용은 그대로 두었어요. 목록을 다시 불러오고 있으니 확인한 뒤 필요하면 다시 저장해주세요.",
};

// 서버가 확인한 처음 취소 시각·사유. 목록 재조회 결과에 기대지 않는다
const cancelledDescription = ({ cancelledAt, cancelReason, startAt }: Reservation) => {
  const when = cancelledAt === null ? "" : `${formatMoment(cancelledAt, kst(startAt).year)}에 `;
  const reason = cancelReason === null ? "" : ` · 사유: ${cancelReason}`;
  return `${when}취소됐어요${reason}. 수정할 수 없어요.`;
};

const staleDescription = (refreshed: boolean) =>
  refreshed
    ? "목록을 최신 상태로 바꿨어요. 이 예약은 수정할 수 없어요."
    : "이 예약은 수정할 수 없어요. 목록을 다시 불러오지 못했으니 목록에서 다시 시도해주세요.";

export function EditReservationForm({ reservation, onFinish, onClose }: EditReservationFormProps) {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<NoticeContent | null>(null);
  // 없어졌거나 취소·완료된 예약이면 더 고칠 수 없다
  const [stale, setStale] = useState(false);
  // isPending은 다음 렌더에야 바뀌어 그 전에 들어온 연속 제출을 막지 못한다
  const inFlight = useRef(false);
  const { mutate, isPending: saving } = useMutation({
    mutationKey: reservationMutationKeys.update(),
    mutationFn: (input: ReservationInput) => updateReservation(queryClient, reservation.id, input),
  });

  const handleSave: ReservationFormProps["onSave"] = (input, showErrors) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setNotice(null);
    mutate(input, {
      onSettled: () => {
        inFlight.current = false;
      },
      onSuccess: (result) => {
        switch (result.kind) {
          case "updated": {
            const { startAt } = result.reservation;
            const moved = kst(startAt).date() !== kst(reservation.startAt).date();
            onFinish({ date: kst(startAt).date() });
            toast.success({
              title: "예약을 수정했어요.",
              ...(moved && {
                description: `${formatDay(startAt, kst(reservation.startAt).year)} ${kst(startAt).time()}으로 옮겼어요.`,
              }),
            });
            break;
          }
          case "closed":
            setStale(true);
            setNotice(
              result.reservation.cancelledAt === null
                ? alreadyCompleted(result.reservation, result.refreshed)
                : {
                    tone: "warning",
                    title: "이미 취소된 예약이에요.",
                    description: cancelledDescription(result.reservation),
                  },
            );
            break;
          case "not_found":
            setStale(true);
            setNotice({
              tone: "warning",
              title: "더 이상 없는 예약이에요.",
              description: staleDescription(result.refreshed),
            });
            break;
          case "rejected": {
            const errors = rejectionErrors(result.reason);
            if (errors) showErrors(errors);
            else setNotice(saveRejected);
            break;
          }
          case "unknown":
            setNotice(saveUnknown);
            break;
        }
      },
    });
  };

  return (
    <ReservationForm
      title="예약 수정"
      closeLabel="수정 닫기"
      submitLabel="변경 저장"
      defaultValues={{
        customerId: String(reservation.customer.id),
        staffId: String(reservation.staff.id),
        treatmentIds: reservation.treatments.map((treatment) => String(treatment.id)),
        date: kst(reservation.startAt).date(),
        startTime: kst(reservation.startAt).time(),
      }}
      kept={{
        customer: reservation.customer,
        treatments: reservation.treatments,
        staff: reservation.staff,
      }}
      status={saving ? "saving" : stale ? "locked" : "idle"}
      notice={notice}
      onSave={handleSave}
      onClose={onClose}
    />
  );
}
