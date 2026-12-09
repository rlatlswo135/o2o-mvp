import * as stylex from "@stylexjs/stylex";
import { getRouteApi } from "@tanstack/react-router";

import { breakpoints } from "../../shared/ui/breakpoints.stylex.ts";
import { colors } from "../../shared/ui/theme.stylex.ts";
import { SalesMonthBar } from "./sales-month-bar.tsx";
import { SalesOverview } from "./sales-overview.tsx";
import { isSupportedMonth, thisMonth } from "./sales.util.ts";

const route = getRouteApi("/_app/sales");

export function SalesPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const current = thisMonth();
  const month =
    search.month !== undefined && isSupportedMonth(search.month) ? search.month : current;

  return (
    <div {...stylex.props(styles.page)}>
      <div {...stylex.props(styles.header)}>
        <h1 {...stylex.props(styles.title)}>매출</h1>
        <p {...stylex.props(styles.description)}>실제 결제액 기준 · 예약 날짜로 세요</p>
      </div>
      <SalesMonthBar
        month={month}
        current={current}
        onChange={(next) => void navigate({ search: { month: next } })}
      />
      <SalesOverview month={month} />
    </div>
  );
}

// 머리말은 설정 화면과 같은 수치다(목록 화면의 DataTable.PageHeader는 표 상태에 묶여 있어 쓰지 못한다)
const styles = stylex.create({
  page: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minWidth: 0,
  },
  header: {
    display: "flex",
    flexWrap: {
      default: "nowrap",
      [breakpoints.compact]: "wrap",
    },
    alignItems: "center",
    gap: "8px 12px",
    minHeight: "56px",
    paddingBlock: {
      default: "16px",
      [breakpoints.compact]: "12px",
    },
    paddingInline: {
      default: "24px",
      [breakpoints.compact]: "16px",
    },
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  title: {
    alignSelf: "baseline",
    marginBlock: {
      default: "4px",
      [breakpoints.compact]: 0,
    },
    marginInline: 0,
    fontSize: "20px",
    fontWeight: 650,
    lineHeight: "24px",
    whiteSpace: "nowrap",
  },
  // 넓은 화면에서는 남는 폭에서 말줄임, 1024px 미만에서는 둘째 줄로 내려 줄바꿈한다
  description: {
    alignSelf: "baseline",
    flexGrow: 1,
    flexBasis: {
      default: 0,
      [breakpoints.compact]: "100%",
    },
    order: {
      default: 0,
      [breakpoints.compact]: 1,
    },
    minWidth: 0,
    margin: 0,
    overflow: "hidden",
    color: colors.textMuted,
    fontSize: "13px",
    lineHeight: "20px",
    textOverflow: "ellipsis",
    whiteSpace: {
      default: "nowrap",
      [breakpoints.compact]: "normal",
    },
  },
});
