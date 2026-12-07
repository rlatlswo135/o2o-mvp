import { kst } from "@o2o/shared/date";
import * as stylex from "@stylexjs/stylex";

import { formatPhone } from "@/shared/format/phone.ts";
import { Badge } from "@/shared/ui";

import type { ReservationActionsProps } from "./reservation-actions.tsx";

import { colors, controls } from "../../shared/ui/theme.stylex.ts";
import { ReservationActions } from "./reservation-actions.tsx";
import {
  formatDay,
  formatMoment,
  formatTreatmentTotal,
  formatWon,
  paymentMethodLabels,
} from "./reservations.util.ts";

export type ReservationItemProps = ReservationActionsProps & {
  // 담당자가 두 명 이상일 때만 고객 줄에 담당자를 붙인다
  showStaff: boolean;
};

// 좁은 화면에서 표 행 대신 쓰는 예약 한 건. 표의 칸과 같은 내용을 옆으로 밀지 않아도 보이게 쌓는다.
// 열 머리가 없어 첫 줄(시간)이 덩어리의 제목 노릇을 한다
export function ReservationItem({ reservation, showStaff, ...actions }: ReservationItemProps) {
  const { customer, staff, treatments, startAt, endAt, cancelledAt, cancelReason, payment } =
    reservation;
  const cancelled = cancelledAt !== null;
  const start = kst(startAt);

  return (
    <div {...stylex.props(styles.root)}>
      <span {...stylex.props(styles.time, cancelled && styles.muted)}>
        {start.time()} – {kst(endAt).time()}
      </span>
      <span {...stylex.props(styles.status)}>
        {cancelled ? (
          <Badge tone="danger">취소</Badge>
        ) : payment ? (
          <Badge tone="success">완료</Badge>
        ) : (
          <Badge tone="info">예약</Badge>
        )}
      </span>
      <div {...stylex.props(styles.details, cancelled && styles.muted)}>
        {!start.isSameDay(kst(endAt)) && (
          <span {...stylex.props(styles.sub)}>
            종료 {formatDay(endAt, start.year)} {kst(endAt).time()}
          </span>
        )}
        <span {...stylex.props(styles.name)}>
          {customer.name}
          <span {...stylex.props(styles.sub)}>
            {" · "}
            {formatPhone(customer.phone).slice(-4)}
            {/* 숫자 뒤에 이름만 오면 무엇인지 알 수 없어 '담당'을 붙인다 */}
            {showStaff && ` · 담당 ${staff.name}`}
          </span>
        </span>
        <span {...stylex.props(styles.treatments)}>
          {treatments.map((treatment) => treatment.name).join(" · ")}{" "}
          <span {...stylex.props(styles.sub, styles.nowrap)}>
            {formatTreatmentTotal(treatments.map((treatment) => treatment.duration))}
          </span>
        </span>
        {payment && (
          <span>
            <span {...stylex.props(styles.amount)}>{formatWon(payment.amount)}</span>
            <span {...stylex.props(styles.sub)}> · {paymentMethodLabels[payment.method]}</span>
          </span>
        )}
        {cancelled && (
          <>
            <span {...stylex.props(styles.sub)}>{formatMoment(cancelledAt, start.year)} 취소</span>
            {cancelReason && <span {...stylex.props(styles.sub)}>사유: {cancelReason}</span>}
          </>
        )}
      </div>
      {/* 취소된 예약은 바꿀 수 없어 버튼을 두지 않는다. 미완료는 버튼이 셋이라 내용 아래 한 줄로 내린다 */}
      {!cancelled && (
        <div {...stylex.props(styles.actions, !payment && styles.actionsRow)}>
          <ReservationActions reservation={reservation} {...actions} />
        </div>
      )}
    </div>
  );
}

const styles = stylex.create({
  // 첫 줄은 시간과 딱지, 둘째 줄부터 왼쪽 내용과 오른쪽 아래 버튼
  root: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) auto",
    alignItems: "center",
    gap: "4px 12px",
  },
  time: {
    fontSize: "13px",
    fontWeight: 650,
    lineHeight: "20px",
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  status: {
    display: "flex",
    justifyContent: "flex-end",
  },
  details: {
    display: "flex",
    flexDirection: "column",
    gap: "2px",
    minWidth: 0,
    fontSize: "13px",
    lineHeight: "20px",
  },
  name: {
    fontWeight: 500,
    overflowWrap: "anywhere",
  },
  treatments: {
    overflowWrap: "anywhere",
  },
  sub: {
    color: colors.textMuted,
    fontSize: controls.hintFontSize,
    fontWeight: 400,
    lineHeight: "18px",
    fontVariantNumeric: "tabular-nums",
  },
  nowrap: {
    whiteSpace: "nowrap",
  },
  amount: {
    fontWeight: 500,
    fontVariantNumeric: "tabular-nums",
  },
  actions: {
    display: "flex",
    alignSelf: "end",
    gap: "8px",
  },
  actionsRow: {
    gridColumn: "1 / -1",
    justifyContent: "flex-end",
    paddingBlockStart: "4px",
  },
  muted: {
    color: colors.textMuted,
  },
});
