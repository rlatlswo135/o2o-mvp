import type { SalesDay, SalesStaff, SalesSummary } from "@o2o/shared/contracts";
import type { ReactNode } from "react";

import { kst } from "@o2o/shared/date";
import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";

import {
  Badge,
  EmptyState,
  formatAmount,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/shared/ui";
import { a11yStyles } from "@/shared/ui/internal/control-styles.ts";

import { breakpoints } from "../../shared/ui/breakpoints.stylex.ts";
import { colors, radius } from "../../shared/ui/theme.stylex.ts";
import { SalesErrorState } from "./sales-error-state.tsx";
import { salesQueries } from "./sales.api.ts";
import { formatCount, formatSalesDay, rangeOfMonth } from "./sales.util.ts";

export type SalesOverviewProps = {
  // 올바른 달(YYYY-MM)
  month: string;
};

// 합계 → 담당자별 → 날짜별. 달을 옮기면 이전 달 숫자를 남기지 않고 뼈대부터 보인다(다른 달 합계로 읽히지 않게)
export function SalesOverview({ month }: SalesOverviewProps) {
  const sales = useQuery(salesQueries.summary(rangeOfMonth(month)));

  if (sales.isPending) return <Loading />;
  if (sales.isError) {
    return (
      <SalesErrorState
        month={month}
        onRetry={() => void sales.refetch()}
        retrying={sales.isFetching}
      />
    );
  }
  return <Overview summary={sales.data} />;
}

function Overview({ summary }: { summary: SalesSummary }) {
  const { total, staff, days } = summary;
  const today = kst.now().date();

  return (
    <SalesBody
      total={
        <p {...stylex.props(styles.totalLine)}>
          <span {...stylex.props(styles.totalAmount)}>{formatAmount(total.amount)}원</span>
          <span {...stylex.props(styles.totalCount)}>{formatCount(total.count)}</span>
        </p>
      }
    >
      {total.count === 0 ? (
        <EmptyState
          title="이 달에 기록된 결제가 없어요."
          description="예약 화면에서 결제를 기록하면 예약 날짜의 매출로 더해져요."
        />
      ) : (
        <>
          <h2 {...stylex.props(styles.sectionTitle)}>담당자별</h2>
          <SumTable caption="담당자별 매출" first="담당자" rows={staff.map(staffRow)} />
          <h2 {...stylex.props(styles.sectionTitle)}>날짜별</h2>
          <SumTable
            caption="날짜별 매출"
            first="날짜"
            rows={days.map((day) => dayRow(day, today))}
          />
        </>
      )}
    </SalesBody>
  );
}

function SalesBody({ total, children }: { total: ReactNode; children: ReactNode }) {
  return (
    <div {...stylex.props(styles.body)}>
      <div {...stylex.props(styles.total)}>
        <span {...stylex.props(styles.totalLabel)}>전체 합계</span>
        {total}
      </div>
      {children}
    </div>
  );
}

type SumRow = { key: string; name: ReactNode; amount: number; count: number };

function staffRow(member: SalesStaff): SumRow {
  return {
    key: String(member.id),
    name: (
      <span {...stylex.props(styles.nameCell)}>
        <span {...stylex.props(styles.name)}>{member.name}</span>
        {!member.active && <Badge tone="neutral">쓰지 않음</Badge>}
      </span>
    ),
    amount: member.amount,
    count: member.count,
  };
}

function dayRow(day: SalesDay, today: string): SumRow {
  return {
    key: day.date,
    name: (
      <>
        {formatSalesDay(day.date)}
        {day.date === today && <span {...stylex.props(styles.today)}> · 오늘</span>}
      </>
    ),
    amount: day.amount,
    count: day.count,
  };
}

// 두 표 모두 이름 · 건수 · 금액 세 열이다. 숫자 두 열은 모든 폭에서 내용 폭이라 남는 폭을 첫 열이 가져
// 두 표의 숫자 열이 맞는다. 공용 머리글의 width는 1024px 미만에서 auto가 되어 열 폭은 colgroup으로 준다
function SumTable({ caption, first, rows }: { caption: string; first: string; rows: SumRow[] }) {
  return (
    <Table caption={caption} hideCaption>
      <colgroup>
        <col />
        <col {...stylex.props(styles.numberColumn)} />
        <col {...stylex.props(styles.numberColumn)} />
      </colgroup>
      <TableHead>
        <TableRow>
          <TableHeaderCell>{first}</TableHeaderCell>
          <TableHeaderCell align="end">건수</TableHeaderCell>
          <TableHeaderCell align="end">
            <span {...stylex.props(styles.amountHead)}>금액</span>
          </TableHeaderCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.key}>
            <TableCell>{row.name}</TableCell>
            <TableCell align="end">{formatCount(row.count)}</TableCell>
            <TableCell align="end">
              <span {...stylex.props(styles.amount)}>{formatAmount(row.amount)}원</span>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function Loading() {
  return (
    <>
      <p role="status" {...stylex.props(a11yStyles.visuallyHidden)}>
        매출을 불러오는 중
      </p>
      <SalesBody total={<span aria-hidden="true" {...stylex.props(styles.totalBar)} />}>
        <h2 {...stylex.props(styles.sectionTitle)}>담당자별</h2>
        <Skeleton label="담당자별 매출" rows={2} />
        <h2 {...stylex.props(styles.sectionTitle)}>날짜별</h2>
        <Skeleton label="날짜별 매출" rows={4} />
      </SalesBody>
    </>
  );
}

const pulse = stylex.keyframes({
  "50%": { opacity: 0.5 },
});

// 합계와 두 표는 읽는 줄 폭(720px)으로 왼쪽에 붙이고, 1024px 미만에서는 화면 전체를 쓴다
const styles = stylex.create({
  body: {
    width: "100%",
    maxWidth: {
      default: "720px",
      [breakpoints.compact]: "none",
    },
  },
  total: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    paddingTop: "24px",
    paddingBottom: "8px",
    paddingInline: {
      default: "24px",
      [breakpoints.compact]: "16px",
    },
  },
  totalLabel: {
    color: colors.textMuted,
    fontSize: "12px",
    lineHeight: "18px",
  },
  // 좁아서 넘치면 건수가 다음 줄로 내려간다
  totalLine: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    gap: "4px 12px",
    margin: 0,
  },
  totalAmount: {
    color: colors.text,
    fontSize: "24px",
    fontWeight: 650,
    lineHeight: "32px",
    letterSpacing: "-0.01em",
    fontVariantNumeric: "tabular-nums",
  },
  totalCount: {
    color: colors.textMuted,
    fontSize: "13px",
    fontWeight: 500,
    fontVariantNumeric: "tabular-nums",
  },
  totalBar: {
    display: "block",
    width: "176px",
    height: "24px",
    marginBlock: "4px",
    borderRadius: radius.small,
    backgroundColor: colors.neutralSurface,
    animationName: pulse,
    animationDuration: "1.4s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: {
      default: "infinite",
      "@media (prefers-reduced-motion: reduce)": 0,
    },
  },
  sectionTitle: {
    margin: 0,
    paddingTop: "24px",
    paddingBottom: "8px",
    paddingInline: {
      default: "24px",
      [breakpoints.compact]: "16px",
    },
    color: colors.text,
    fontSize: "13px",
    fontWeight: 650,
    lineHeight: "20px",
  },
  nameCell: {
    display: "inline-flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "4px 8px",
  },
  // 이름은 줄바꿈하고 숫자는 줄바꿈하지 않는다(표 칸의 nowrap을 이름만 푼다)
  name: {
    minWidth: "fit-content",
    fontWeight: 500,
    whiteSpace: "normal",
    wordBreak: "keep-all",
    overflowWrap: "anywhere",
  },
  numberColumn: {
    width: "1%",
  },
  // 칸 안쪽 여백을 뺀 폭이라 칸 전체는 128px(1024px 미만 104px) 이상이 된다
  amountHead: {
    display: "inline-block",
    minWidth: {
      default: "80px",
      [breakpoints.compact]: "72px",
    },
  },
  amount: {
    fontWeight: 500,
  },
  today: {
    color: colors.accentText,
    fontWeight: 650,
  },
});
