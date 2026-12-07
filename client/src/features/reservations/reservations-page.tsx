import type { Reservation } from "@o2o/shared/contracts";

import { isSupportedDate } from "@o2o/shared/contracts";
import { kst } from "@o2o/shared/date";
import * as stylex from "@stylexjs/stylex";
import { useIsMutating } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useRef, useState } from "react";

import { Button, Sheet } from "@/shared/ui";

import { CancelReservationForm } from "./forms/cancel-reservation-form.tsx";
import { CorrectPaymentForm } from "./forms/correct-payment-form.tsx";
import { CreateReservationForm } from "./forms/create-reservation-form.tsx";
import { EditReservationForm } from "./forms/edit-reservation-form.tsx";
import { RecordPaymentForm } from "./forms/record-payment-form.tsx";
import { ReservationDateBar } from "./reservation-date-bar.tsx";
import { ReservationList } from "./reservation-list.tsx";
import { reservationMutationKeys } from "./reservations.api.ts";

const panelId = "reservation-panel";

const route = getRouteApi("/_app/reservations");

type PanelState =
  | { mode: "create" }
  | { mode: "edit"; reservation: Reservation }
  | { mode: "cancel"; reservation: Reservation }
  | { mode: "record"; reservation: Reservation }
  | { mode: "correct"; reservation: Reservation };

type FinishOptions = {
  // 저장한 예약의 날짜. 지금 조회 날짜와 다르면 그 날짜로 옮긴다
  date?: string;
  // 누른 행 버튼이 사라지므로 등록 버튼으로 포커스를 돌린다
  focusOpen?: boolean;
  // 누른 결제 기록 버튼이 사라지므로 그 예약의 결제 정정 버튼으로 포커스를 돌린다
  focusCorrect?: number;
};

export function ReservationsPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const today = kst.now().date();
  const date = search.date !== undefined && isSupportedDate(search.date) ? search.date : today;
  const includeCancelled = search.cancelled !== undefined && String(search.cancelled) === "1";

  // 저장 중에 시트를 바꾸거나 닫으면 결과를 알릴 폼이 사라진다
  const saving = useIsMutating({ mutationKey: reservationMutationKeys.all() }) > 0;
  const [panel, setPanel] = useState<PanelState | null>(null);
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const rowTriggerRef = useRef<HTMLButtonElement | null>(null);
  const correctFocusRef = useRef<number | null>(null);

  const handleDateChange = (next: string) =>
    void navigate({ search: (prev) => ({ ...prev, date: next }) });

  const handleIncludeCancelledChange = (include: boolean) =>
    void navigate({
      search: (prev) => ({ ...prev, cancelled: include ? 1 : undefined }),
      replace: true,
    });

  const handleOpen = () => {
    if (saving) return;
    rowTriggerRef.current = null;
    setPanel({ mode: "create" });
  };

  const handleRowAction =
    (mode: "edit" | "cancel" | "record" | "correct") =>
    (reservation: Reservation, trigger: HTMLButtonElement) => {
      if (saving) return;
      rowTriggerRef.current = trigger;
      setPanel({ mode, reservation });
    };

  const handleClose = () => setPanel(null);

  const handleFinish = ({ date: savedDate, focusOpen, focusCorrect }: FinishOptions = {}) => {
    const moved = savedDate !== undefined && savedDate !== date;
    if (focusOpen || moved) rowTriggerRef.current = null;
    correctFocusRef.current = focusCorrect ?? null;
    if (moved) handleDateChange(savedDate);
    setPanel(null);
  };

  // 누른 행 버튼으로 포커스 복귀, 그 행이 사라졌으면 등록 버튼으로
  const findReturnFocus = () => {
    const correctId = correctFocusRef.current;
    correctFocusRef.current = null;
    const correct =
      correctId === null
        ? null
        : document.querySelector<HTMLButtonElement>(`[data-correct-payment="${correctId}"]`);
    if (correct) return correct;
    const trigger = rowTriggerRef.current;
    return trigger?.isConnected ? trigger : openButtonRef.current;
  };

  return (
    <div {...stylex.props(styles.page)}>
      <ReservationList
        date={date}
        includeCancelled={includeCancelled}
        recordingId={panel?.mode === "record" ? panel.reservation.id : undefined}
        correctingId={panel?.mode === "correct" ? panel.reservation.id : undefined}
        editingId={panel?.mode === "edit" ? panel.reservation.id : undefined}
        cancellingId={panel?.mode === "cancel" ? panel.reservation.id : undefined}
        onRecord={handleRowAction("record")}
        onCorrect={handleRowAction("correct")}
        onEdit={handleRowAction("edit")}
        onCancel={handleRowAction("cancel")}
        conditions={
          <ReservationDateBar
            date={date}
            today={today}
            includeCancelled={includeCancelled}
            onChange={handleDateChange}
            onIncludeCancelledChange={handleIncludeCancelledChange}
          />
        }
        actions={
          <Button
            ref={openButtonRef}
            aria-haspopup="dialog"
            aria-expanded={panel?.mode === "create"}
            aria-controls={panel?.mode === "create" ? panelId : undefined}
            onClick={handleOpen}
          >
            예약 등록
          </Button>
        }
      />

      <Sheet
        id={panelId}
        open={panel !== null}
        dismissible={!saving}
        returnFocus={findReturnFocus}
        onClose={handleClose}
      >
        {panel?.mode === "create" && (
          <CreateReservationForm viewDate={date} onFinish={handleFinish} onClose={handleClose} />
        )}
        {panel?.mode === "edit" && (
          <EditReservationForm
            // 예약이 바뀌면 입력을 새로 시작
            key={panel.reservation.id}
            reservation={panel.reservation}
            onFinish={handleFinish}
            onClose={handleClose}
          />
        )}
        {panel?.mode === "cancel" && (
          <CancelReservationForm
            key={panel.reservation.id}
            reservation={panel.reservation}
            onFinish={() => handleFinish({ focusOpen: true })}
            onClose={handleClose}
          />
        )}
        {panel?.mode === "record" && (
          <RecordPaymentForm
            key={panel.reservation.id}
            reservation={panel.reservation}
            onFinish={(recorded) => handleFinish({ focusCorrect: recorded.id })}
            onClose={handleClose}
          />
        )}
        {panel?.mode === "correct" && panel.reservation.payment && (
          <CorrectPaymentForm
            key={panel.reservation.id}
            reservation={{ ...panel.reservation, payment: panel.reservation.payment }}
            onFinish={() => handleFinish()}
            onClose={handleClose}
          />
        )}
      </Sheet>
    </div>
  );
}

// 공통 틀의 본문 영역(surface)을 그대로 쓰고 카드로 감싸지 않는다
const styles = stylex.create({
  page: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minWidth: 0,
  },
});
