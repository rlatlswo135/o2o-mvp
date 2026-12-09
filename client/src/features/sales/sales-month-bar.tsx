import * as stylex from "@stylexjs/stylex";

import { Button } from "@/shared/ui";

import { breakpoints } from "../../shared/ui/breakpoints.stylex.ts";
import { colors, controls, radius } from "../../shared/ui/theme.stylex.ts";
import { formatMonth, isSupportedMonth, shiftMonth } from "./sales.util.ts";

export type SalesMonthBarProps = {
  // 지금 보는 달(YYYY-MM)
  month: string;
  current: string;
  onChange: (month: string) => void;
};

// 머리말과 본문 사이의 조건 줄: ‹ 달 이름 › 이번 달. 달을 옮겨도 포커스는 누른 버튼에 그대로 둔다
export function SalesMonthBar({ month, current, onChange }: SalesMonthBarProps) {
  const previous = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  const go = (target: string) => {
    if (isSupportedMonth(target) && target !== month) onChange(target);
  };

  return (
    <div role="search" aria-label="조회 조건" {...stylex.props(styles.root)}>
      <div role="group" aria-label="조회할 달" {...stylex.props(styles.nav)}>
        <MonthButton
          direction="previous"
          label={`이전 달 (${formatMonth(previous)})`}
          unavailable={!isSupportedMonth(previous)}
          onClick={() => go(previous)}
        />
        <span aria-live="polite" {...stylex.props(styles.label)}>
          {formatMonth(month)}
          {month === current && <span {...stylex.props(styles.current)}> · 이번 달</span>}
        </span>
        <MonthButton
          direction="next"
          label={`다음 달 (${formatMonth(next)})`}
          unavailable={!isSupportedMonth(next)}
          onClick={() => go(next)}
        />
        <Button variant="secondary" onClick={() => go(current)}>
          이번 달
        </Button>
      </div>
    </div>
  );
}

type MonthButtonProps = {
  direction: "previous" | "next";
  label: string;
  // 지원 범위 밖 달. 누르면 아무것도 하지 않고, 포커스를 잃지 않게 disabled 대신 aria-disabled로 알린다
  unavailable: boolean;
  onClick: () => void;
};

// 예약 날짜 줄의 이전·다음 날 버튼과 같은 모양이다
function MonthButton({ direction, label, unavailable, onClick }: MonthButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={unavailable || undefined}
      onClick={onClick}
      {...stylex.props(styles.monthButton, unavailable && styles.unavailable)}
    >
      <svg
        aria-hidden="true"
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={direction === "previous" ? "M10 3L5 8l5 5" : "M6 3l5 5-5 5"} />
      </svg>
    </button>
  );
}

// 좁은 화면에서도 한 줄이고 달 이름이 남는 폭을 채운다
const styles = stylex.create({
  root: {
    display: "flex",
    alignItems: "center",
    paddingBlock: "8px",
    paddingInline: {
      default: "24px",
      [breakpoints.compact]: "16px",
    },
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  nav: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    flexGrow: {
      default: 0,
      [breakpoints.narrow]: 1,
    },
    minWidth: 0,
  },
  label: {
    flexGrow: {
      default: 0,
      [breakpoints.narrow]: 1,
    },
    minWidth: "96px",
    color: colors.text,
    fontSize: "13px",
    fontWeight: 650,
    lineHeight: "20px",
    textAlign: "center",
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  current: {
    color: colors.accentText,
  },
  monthButton: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    width: controls.buttonHeight,
    height: controls.buttonHeight,
    padding: 0,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: colors.border,
    borderRadius: radius.pill,
    backgroundColor: {
      default: colors.surface,
      ":hover": colors.neutralSurface,
    },
    color: colors.text,
    cursor: "pointer",
    outlineStyle: {
      default: "none",
      ":focus-visible": "solid",
    },
    outlineWidth: "2px",
    outlineOffset: "2px",
    outlineColor: colors.focusRing,
  },
  unavailable: {
    backgroundColor: colors.surface,
    color: colors.disabledText,
    cursor: "default",
  },
});
