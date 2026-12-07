import type { Reservation } from "@o2o/shared/contracts";

import { kst } from "@o2o/shared/date";

import { Button } from "@/shared/ui";

export type ReservationActionsProps = {
  reservation: Reservation;
  // 이 예약의 결제 기록·수정·취소 시트가 열려 있는지. 버튼의 aria-expanded에 쓴다
  recording: boolean;
  editing: boolean;
  cancelling: boolean;
  onRecord: (reservation: Reservation, trigger: HTMLButtonElement) => void;
  onEdit: (reservation: Reservation, trigger: HTMLButtonElement) => void;
  onCancel: (reservation: Reservation, trigger: HTMLButtonElement) => void;
};

// 표의 관리 칸과 좁은 화면 덩어리가 함께 쓰는 행 버튼. 감싸는 배치는 쓰는 쪽이 정한다.
// 완료된 예약은 수정·취소할 수 없다
export function ReservationActions({
  reservation,
  recording,
  editing,
  cancelling,
  onRecord,
  onEdit,
  onCancel,
}: ReservationActionsProps) {
  const label = `${reservation.customer.name} ${kst(reservation.startAt).time()}`;
  if (reservation.completedAt !== null) return null;
  return (
    <>
      <Button
        variant="secondary"
        size="small"
        aria-label={`${label} 결제 기록`}
        aria-haspopup="dialog"
        aria-expanded={recording}
        onClick={(event) => onRecord(reservation, event.currentTarget)}
      >
        결제 기록
      </Button>
      <Button
        variant="secondary"
        size="small"
        aria-label={`${label} 예약 수정`}
        aria-haspopup="dialog"
        aria-expanded={editing}
        onClick={(event) => onEdit(reservation, event.currentTarget)}
      >
        수정
      </Button>
      <Button
        variant="secondary"
        size="small"
        aria-label={`${label} 예약 취소`}
        aria-haspopup="dialog"
        aria-expanded={cancelling}
        onClick={(event) => onCancel(reservation, event.currentTarget)}
      >
        예약 취소
      </Button>
    </>
  );
}
