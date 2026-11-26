import type { ComponentPropsWithRef } from "react";

import * as stylex from "@stylexjs/stylex";
import { useId } from "react";

import { breakpoints } from "../breakpoints.stylex.js";
import { a11yStyles } from "../internal/control-styles.js";
import { colors, controls } from "../theme.stylex.js";

type CellAlign = "start" | "end";

export type TableProps = Omit<ComponentPropsWithRef<"table">, "className" | "style"> & {
  /** 표 이름. caption이 되어 보조기기가 표 이름으로 읽고, 스크롤 영역의 이름으로도 쓴다. */
  caption: string;
  /** caption을 화면에서만 숨긴다. 표 이름은 보조기기에 계속 제공된다. */
  hideCaption?: boolean | undefined;
};

/**
 * 네이티브 table. 좁은 화면에서는 표 영역만 가로 스크롤되며,
 * 스크롤 영역에 키보드 포커스를 줄 수 있어 화살표 키로도 내용을 볼 수 있다.
 */
export function Table({ caption, hideCaption = false, children, ...props }: TableProps) {
  const captionId = useId();

  return (
    <div role="region" aria-labelledby={captionId} tabIndex={0} {...stylex.props(styles.scroller)}>
      <table {...props} {...stylex.props(styles.table)}>
        <caption
          id={captionId}
          {...stylex.props(styles.caption, hideCaption && a11yStyles.visuallyHidden)}
        >
          {caption}
        </caption>
        {children}
      </table>
    </div>
  );
}

export function TableHead(props: Omit<ComponentPropsWithRef<"thead">, "className" | "style">) {
  return <thead {...props} />;
}

export function TableBody(props: Omit<ComponentPropsWithRef<"tbody">, "className" | "style">) {
  return <tbody {...props} />;
}

export function TableRow(props: Omit<ComponentPropsWithRef<"tr">, "className" | "style">) {
  return <tr {...props} {...stylex.props(styles.row)} />;
}

export type TableHeaderCellProps = Omit<
  ComponentPropsWithRef<"th">,
  "className" | "style" | "align"
> & {
  /** 숫자 열은 end로 오른쪽 정렬한다. */
  align?: CellAlign | undefined;
  /** 1024px 이상에서의 열 폭. 미만에서는 내용 폭이다. */
  width?: string | undefined;
};

/** 열 머리글. scope 기본값은 col. */
export function TableHeaderCell({
  align = "start",
  scope = "col",
  width,
  ...props
}: TableHeaderCellProps) {
  return (
    <th
      {...props}
      scope={scope}
      {...stylex.props(
        styles.cell,
        styles.headerCell,
        align === "end" && styles.alignEnd,
        width !== undefined && styles.width(width),
      )}
    />
  );
}

export type TableCellProps = Omit<ComponentPropsWithRef<"td">, "className" | "style" | "align"> & {
  /** 숫자 열은 end로 오른쪽 정렬한다. */
  align?: CellAlign | undefined;
};

export function TableCell({ align = "start", ...props }: TableCellProps) {
  return (
    <td
      {...props}
      {...stylex.props(styles.cell, styles.bodyCell, align === "end" && styles.alignEnd)}
    />
  );
}

// 화면 폭 전체를 쓰는 표. 바깥 테두리 없이 칸 아래 선으로만 나눈다.
const styles = stylex.create({
  scroller: {
    maxWidth: "100%",
    overflowX: "auto",
    outlineStyle: {
      default: "none",
      ":focus-visible": "solid",
    },
    outlineWidth: "2px",
    outlineOffset: "-2px",
    outlineColor: colors.focusRing,
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    color: colors.text,
    fontSize: "13px",
  },
  caption: {
    padding: "12px 24px 0",
    color: colors.text,
    fontSize: controls.labelFontSize,
    fontWeight: 650,
    textAlign: "start",
  },
  // 머리글 행은 칸 바탕이 덮어 본문 행만 hover가 보인다.
  row: {
    backgroundColor: {
      default: "transparent",
      ":hover": colors.canvas,
    },
  },
  cell: {
    paddingInline: {
      default: "24px",
      [breakpoints.compact]: "16px",
    },
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
    textAlign: "start",
    verticalAlign: "middle",
    whiteSpace: "nowrap",
  },
  headerCell: {
    height: "32px",
    backgroundColor: colors.canvas,
    color: colors.textMuted,
    fontSize: controls.hintFontSize,
    fontWeight: 500,
  },
  bodyCell: {
    height: {
      default: "40px",
      [breakpoints.compact]: "48px",
    },
    paddingBlock: "4px",
    fontVariantNumeric: "tabular-nums",
  },
  alignEnd: {
    textAlign: "end",
  },
  width: (width: string) => ({
    width: {
      default: width,
      [breakpoints.compact]: "auto",
    },
  }),
});
