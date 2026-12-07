import type { Reservation } from "@o2o/shared/contracts";
import type { ReactNode } from "react";

import { kst } from "@o2o/shared/date";
import * as stylex from "@stylexjs/stylex";

import { formatPhone } from "@/shared/format/phone.ts";
import { colors, controls } from "@/shared/ui/theme.stylex.ts";

import { formatDay, formatMinutes } from "../reservations.util.ts";

export type ReservationSummaryProps = {
  reservation: Reservation;
  // 요약 상자 안 아래쪽에 덧붙일 내용(결제 정정 창의 지금 결제 금액)
  children?: ReactNode;
};

// 취소·결제 기록·결제 정정 창 위쪽의 예약 요약(고객·전화 / 날짜·시간 / 시술과 소요시간)
export function ReservationSummary({ reservation, children }: ReservationSummaryProps) {
  const { customer, treatments, startAt, endAt } = reservation;
  const totalMinutes = treatments.reduce((sum, treatment) => sum + treatment.duration, 0);

  return (
    <div {...stylex.props(styles.summary)}>
      <p {...stylex.props(styles.summaryWho)}>
        {customer.name} · {formatPhone(customer.phone)}
      </p>
      <p {...stylex.props(styles.summaryWhen)}>
        <span {...stylex.props(styles.nowrap)}>
          {formatDay(startAt)} {kst(startAt).time()}
        </span>{" "}
        –{" "}
        <span {...stylex.props(styles.nowrap)}>
          {kst(startAt).isSameDay(kst(endAt))
            ? kst(endAt).time()
            : `${formatDay(endAt, kst(startAt).year)} ${kst(endAt).time()}`}
        </span>
      </p>
      {treatments.length === 1 ? (
        treatments.map((treatment) => (
          <p key={treatment.id} {...stylex.props(styles.summaryTreatment)}>
            {treatment.name} ·{" "}
            <span {...stylex.props(styles.nowrap)}>{formatMinutes(treatment.duration)}</span>
          </p>
        ))
      ) : (
        <>
          <ul {...stylex.props(styles.treatments)}>
            {treatments.map((treatment) => (
              <li key={treatment.id}>
                {treatment.name} ·{" "}
                <span {...stylex.props(styles.nowrap)}>{formatMinutes(treatment.duration)}</span>
              </li>
            ))}
          </ul>
          <p {...stylex.props(styles.summaryTreatment)}>
            시술 {treatments.length}개 · 총 {formatMinutes(totalMinutes)}
          </p>
        </>
      )}
      {children}
    </div>
  );
}

const styles = stylex.create({
  summary: {
    display: "flex",
    flexDirection: "column",
    gap: "2px",
    padding: "12px 16px",
    borderRadius: controls.radius,
    backgroundColor: colors.neutralSurface,
  },
  summaryWho: {
    margin: 0,
    fontSize: "13px",
    fontWeight: 650,
    lineHeight: "20px",
    overflowWrap: "anywhere",
  },
  summaryWhen: {
    margin: 0,
    fontSize: "13px",
    lineHeight: "20px",
    fontVariantNumeric: "tabular-nums",
  },
  treatments: {
    marginTop: "2px",
    marginBottom: 0,
    marginInline: 0,
    paddingLeft: "18px",
    color: colors.textMuted,
    fontSize: controls.hintFontSize,
    lineHeight: "18px",
    overflowWrap: "anywhere",
  },
  summaryTreatment: {
    margin: 0,
    color: colors.textMuted,
    fontSize: controls.hintFontSize,
    lineHeight: "18px",
    overflowWrap: "anywhere",
  },
  nowrap: {
    whiteSpace: "nowrap",
  },
});
