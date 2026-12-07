import type { Reservation } from "@o2o/shared/contracts";
import type { ReactNode } from "react";

import { kst } from "@o2o/shared/date";
import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";

import { formatPhone } from "@/shared/format/phone.ts";
import { Badge, createAppColumnHelper, DataTable, EmptyState, Skeleton } from "@/shared/ui";

import { colors, controls } from "../../shared/ui/theme.stylex.ts";
import { staffQueries } from "../staff/staff.api.ts";
import { ReservationActions } from "./reservation-actions.tsx";
import { ReservationItem } from "./reservation-item.tsx";
import { reservationQueries } from "./reservations.api.ts";
import {
  formatDay,
  formatMoment,
  formatMonthDay,
  formatTreatmentTotal,
  formatWon,
  paymentMethodLabels,
} from "./reservations.util.ts";

export type ReservationListProps = {
  date: string;
  includeCancelled: boolean;
  actions: ReactNode;
  // 머리말과 표 사이의 조건 줄
  conditions: ReactNode;
  // 결제 기록·수정·취소 시트가 열려 있는 예약. 행 버튼의 aria-expanded에 쓴다
  recordingId: number | undefined;
  correctingId: number | undefined;
  editingId: number | undefined;
  cancellingId: number | undefined;
  onRecord: (reservation: Reservation, trigger: HTMLButtonElement) => void;
  onCorrect: (reservation: Reservation, trigger: HTMLButtonElement) => void;
  onEdit: (reservation: Reservation, trigger: HTMLButtonElement) => void;
  onCancel: (reservation: Reservation, trigger: HTMLButtonElement) => void;
};

export function ReservationList({
  date,
  includeCancelled,
  actions,
  conditions,
  recordingId,
  correctingId,
  editingId,
  cancellingId,
  onRecord,
  onCorrect,
  onEdit,
  onCancel,
}: ReservationListProps) {
  // 다른 날짜·조건의 이전 결과가 남지 않게 목록은 쓰는 동안만 캐시한다
  const query = useQuery({
    ...reservationQueries.list({ date, includeCancelled }),
    gcTime: 0,
  });
  const cancelledCount = query.data?.filter((row) => row.cancelledAt !== null).length ?? 0;
  // 1인샵에서는 늘 같은 이름이라 담당자가(쓰지 않는 담당자 포함) 두 명 이상일 때만 보인다. 목록을 받기 전·실패면 숨긴다
  const staffQuery = useQuery(staffQueries.list());
  // 재조회가 실패하면 이전 목록이 남아 있어도 숨긴다
  const showStaff = !staffQuery.isError && (staffQuery.data?.length ?? 0) >= 2;

  const columns = [
    ...leadColumns,
    ...(showStaff ? staffColumns : []),
    ...trailColumns,
    columnHelper.display({
      id: "actions",
      header: "관리",
      meta: { align: "end", width: "248px" },
      cell: ({ row: { original: reservation } }) => {
        if (reservation.cancelledAt !== null) {
          return (
            <span
              role="img"
              aria-label="취소된 예약은 변경할 수 없어요"
              {...stylex.props(styles.muted)}
            >
              –
            </span>
          );
        }
        return (
          <span {...stylex.props(styles.manage)}>
            <ReservationActions
              reservation={reservation}
              recording={reservation.id === recordingId}
              correcting={reservation.id === correctingId}
              editing={reservation.id === editingId}
              cancelling={reservation.id === cancellingId}
              onRecord={onRecord}
              onCorrect={onCorrect}
              onEdit={onEdit}
              onCancel={onCancel}
            />
          </span>
        );
      },
    }),
  ];

  const monthDay = formatMonthDay(date);

  const formatReservationCount = (count: number) => {
    const total = `${count.toLocaleString("ko-KR")}건`;
    if (!includeCancelled) return `예약 ${total}`;
    if (cancelledCount === 0) return total;
    return `${total} (취소 ${cancelledCount.toLocaleString("ko-KR")}건 포함)`;
  };

  return (
    <DataTable.Root
      title={`${monthDay} 예약 목록`}
      titleHeading={false}
      query={query}
      columns={columns}
      getRowId={(reservation) => String(reservation.id)}
    >
      <DataTable.PageHeader
        title="예약"
        count={formatReservationCount}
        description="날짜별로 예약을 확인하고 등록·수정·취소하고 결제를 기록해요."
        actions={actions}
      />
      {conditions}
      <DataTable.Content
        pending={<Skeleton label="예약 목록을 불러오는 중이에요." rows={3} />}
        error={
          <DataTable.RetryError message="예약 목록을 불러오지 못했어요. 예약이 없다는 뜻은 아니에요." />
        }
        empty={
          <EmptyState
            title={`${monthDay}에는 예약이 없어요`}
            description={
              includeCancelled
                ? "이 날짜에는 취소한 예약도 없어요."
                : "예약 등록으로 이 날짜에 예약을 추가해보세요. 취소한 예약은 '취소 포함'을 켜면 볼 수 있어요."
            }
          />
        }
        narrowItem={(reservation: Reservation) => (
          <ReservationItem
            reservation={reservation}
            showStaff={showStaff}
            recording={reservation.id === recordingId}
            correcting={reservation.id === correctingId}
            editing={reservation.id === editingId}
            cancelling={reservation.id === cancellingId}
            onRecord={onRecord}
            onCorrect={onCorrect}
            onEdit={onEdit}
            onCancel={onCancel}
          />
        )}
      />
      <DataTable.Footer>
        <DataTable.Pagination />
      </DataTable.Footer>
    </DataTable.Root>
  );
}

const styles = stylex.create({
  // 표 칸의 위아래 여백(4px)에 더해 쌓인 칸이 위아래 8px을 갖게 한다. 한 줄 행은 40px 그대로다
  stack: {
    display: "flex",
    flexDirection: "column",
    gap: "2px",
    paddingBlock: "4px",
  },
  time: {
    fontSize: "13px",
    fontVariantNumeric: "tabular-nums",
    fontWeight: 500,
    whiteSpace: "nowrap",
  },
  sub: {
    color: colors.textMuted,
    fontSize: controls.hintFontSize,
    fontVariantNumeric: "tabular-nums",
    fontWeight: 400,
  },
  // 표 칸의 nowrap을 풀고, 공백 없는 긴 이름도 줄바꿈한다.
  // 열 최소 폭(design §8: 고객·시술 120, 상태 110, 관리 170)으로 좁은 화면에서 표가 스크롤되게 하고
  // anywhere가 이름을 음절 단위로 끊지 않게 한다. 인라인 요소에는 min-width가 먹지 않아 block으로 둔다
  name: {
    display: "block",
    minWidth: "120px",
    fontWeight: 500,
    whiteSpace: "normal",
    wordBreak: "keep-all",
    overflowWrap: "anywhere",
  },
  treatmentName: {
    fontWeight: 400,
  },
  staffName: {
    display: "block",
    fontSize: "13px",
    fontWeight: 400,
    whiteSpace: "normal",
    wordBreak: "keep-all",
    overflowWrap: "anywhere",
  },
  names: {
    display: "flex",
    flexDirection: "column",
    gap: "2px",
    margin: 0,
    padding: 0,
    listStyle: "none",
  },
  // 고객 칸이 좁아져도 가운뎃점만 줄 끝에 남지 않게 묶는다
  phoneTail: {
    whiteSpace: "nowrap",
    color: colors.textMuted,
    fontSize: controls.hintFontSize,
    fontVariantNumeric: "tabular-nums",
    fontWeight: 400,
  },
  // 사유는 줄여 숨기지 않고 줄바꿈해 모두 보인다
  reason: {
    maxWidth: "16em",
    whiteSpace: "normal",
    overflowWrap: "anywhere",
  },
  muted: {
    color: colors.textMuted,
  },
  badge: {
    display: "flex",
  },
  statusColumn: {
    minWidth: "110px",
  },
  amount: {
    fontSize: "13px",
    fontVariantNumeric: "tabular-nums",
    fontWeight: 500,
    whiteSpace: "nowrap",
  },
  alignEnd: {
    alignItems: "flex-end",
  },
  manage: {
    display: "inline-flex",
    gap: "8px",
    minWidth: "206px",
    justifyContent: "flex-end",
  },
});

// 취소된 행은 취소선 대신 글자색을 낮춘다
const cancelledText = (reservation: Reservation) =>
  reservation.cancelledAt !== null && styles.muted;

const columnHelper = createAppColumnHelper<Reservation>();

const leadColumns = columnHelper.columns([
  columnHelper.display({
    id: "time",
    header: "시간",
    meta: { width: "152px" },
    cell: ({ row: { original: reservation } }) => (
      <span {...stylex.props(styles.stack, cancelledText(reservation))}>
        <span {...stylex.props(styles.time)}>
          {kst(reservation.startAt).time()} – {kst(reservation.endAt).time()}
        </span>
        {!kst(reservation.startAt).isSameDay(kst(reservation.endAt)) && (
          <span {...stylex.props(styles.sub)}>
            종료 {formatDay(reservation.endAt, kst(reservation.startAt).year)}{" "}
            {kst(reservation.endAt).time()}
          </span>
        )}
      </span>
    ),
  }),
  columnHelper.display({
    id: "customer",
    header: "고객",
    cell: ({ row: { original: reservation } }) => (
      <span {...stylex.props(styles.name, cancelledText(reservation))}>
        {reservation.customer.name}
        <span {...stylex.props(styles.phoneTail)}>
          {" · "}
          {formatPhone(reservation.customer.phone).slice(-4)}
        </span>
      </span>
    ),
  }),
]);

const staffColumns = columnHelper.columns([
  columnHelper.display({
    id: "staff",
    header: "담당자",
    meta: { width: "144px" },
    cell: ({ row: { original: reservation } }) => (
      <span {...stylex.props(styles.staffName, cancelledText(reservation))}>
        {reservation.staff.name}
      </span>
    ),
  }),
]);

const trailColumns = columnHelper.columns([
  columnHelper.display({
    id: "treatment",
    header: "시술",
    cell: ({ row: { original: reservation } }) => {
      const { treatments } = reservation;
      // 여러 개여도 '외 N개'로 줄이지 않고 이름을 모두 보인다
      return (
        <span {...stylex.props(styles.stack, cancelledText(reservation))}>
          {treatments.length === 1 ? (
            <span {...stylex.props(styles.name, styles.treatmentName)}>{treatments[0]?.name}</span>
          ) : (
            <ul {...stylex.props(styles.names)}>
              {treatments.map((treatment) => (
                <li key={treatment.id} {...stylex.props(styles.name, styles.treatmentName)}>
                  {treatment.name}
                </li>
              ))}
            </ul>
          )}
          <span {...stylex.props(styles.sub)}>
            {formatTreatmentTotal(treatments.map((treatment) => treatment.duration))}
          </span>
        </span>
      );
    },
  }),
  columnHelper.display({
    id: "status",
    header: "상태",
    meta: { width: "176px" },
    cell: ({ row: { original: reservation } }) =>
      reservation.cancelledAt === null ? (
        <span {...stylex.props(styles.badge, styles.statusColumn)}>
          {reservation.completedAt === null ? (
            <Badge tone="info">예약</Badge>
          ) : (
            <Badge tone="success">완료</Badge>
          )}
        </span>
      ) : (
        <span {...stylex.props(styles.stack, styles.statusColumn)}>
          <span {...stylex.props(styles.badge)}>
            <Badge tone="danger">취소</Badge>
          </span>
          <span {...stylex.props(styles.sub)}>
            {formatMoment(reservation.cancelledAt, kst(reservation.startAt).year)} 취소
          </span>
          {reservation.cancelReason && (
            <span {...stylex.props(styles.sub, styles.reason)}>
              사유: {reservation.cancelReason}
            </span>
          )}
        </span>
      ),
  }),
  columnHelper.display({
    id: "payment",
    header: "결제",
    meta: { align: "end", width: "112px" },
    // 미완료·취소는 빈 칸이다. 0원은 실제로 0원을 받은 완료 예약이라 쓰지 않는다
    cell: ({ row: { original: reservation } }) =>
      reservation.payment && (
        <span {...stylex.props(styles.stack, styles.alignEnd)}>
          <span {...stylex.props(styles.amount)}>{formatWon(reservation.payment.amount)}</span>
          <span {...stylex.props(styles.sub)}>
            {paymentMethodLabels[reservation.payment.method]}
          </span>
        </span>
      ),
  }),
]);
