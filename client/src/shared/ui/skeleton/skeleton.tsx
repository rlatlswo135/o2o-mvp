import * as stylex from "@stylexjs/stylex";

import { breakpoints } from "../breakpoints.stylex.js";
import { a11yStyles } from "../internal/control-styles.js";
import { colors, radius } from "../theme.stylex.js";

export type SkeletonProps = {
  /** 보이는 로딩 문구. 움직임 없이도 불러오는 중임을 알린다. */
  label: string;
  /** placeholder 행 수. */
  rows?: number | undefined;
};

/**
 * 목록을 불러오는 동안 표 자리에 두는 행 뼈대. 영역은 busy로 표시하고 문구는 보조기기에만 남기며,
 * 장식은 숨긴다. 막대는 느리게 깜빡이고 움직임 줄이기 설정이면 멈춘다.
 */
export function Skeleton({ label, rows = 3 }: SkeletonProps) {
  return (
    <div aria-busy="true">
      <p {...stylex.props(a11yStyles.visuallyHidden)}>{label}</p>
      <div aria-hidden="true">
        {Array.from({ length: rows }, (_, index) => (
          <span key={index} data-skeleton-row {...stylex.props(styles.row)}>
            <span {...stylex.props(styles.bar, leadWidths[index % leadWidths.length])} />
            <span {...stylex.props(styles.bar, styles.line)} />
          </span>
        ))}
      </div>
    </div>
  );
}

const pulse = stylex.keyframes({
  "50%": { opacity: 0.5 },
});

const styles = stylex.create({
  row: {
    display: "flex",
    alignItems: "center",
    gap: "24px",
    height: {
      default: "40px",
      [breakpoints.compact]: "48px",
    },
    paddingInline: {
      default: "24px",
      [breakpoints.compact]: "16px",
    },
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  bar: {
    display: "block",
    height: "12px",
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
  line: {
    width: "112px",
  },
});

const widths = stylex.create({
  short: { width: "56px" },
  medium: { width: "72px" },
  long: { width: "96px" },
});

// 행마다 첫 막대 폭을 바꿔 실제 목록처럼 보이게 한다
const leadWidths = [widths.medium, widths.long, widths.short, widths.medium];
