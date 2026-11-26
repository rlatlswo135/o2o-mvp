import type { ReactNode } from "react";

import * as stylex from "@stylexjs/stylex";

import { breakpoints } from "../breakpoints.stylex.js";
import { colors } from "../theme.stylex.js";

export type ErrorStateProps = {
  /** 실패 설명. 빈 결과와 구분되는 문구를 소비자가 정한다. */
  message: string;
  /**
   * danger: 보여줄 내용이 없는 실패. 조회 영역 자리에 왼쪽 정렬로 보여준다.
   * warning: 이전 내용을 계속 보여주는 실패(다시 불러오기 실패 등). 내용 위 한 줄 띠로 보여준다.
   */
  tone?: "danger" | "warning" | undefined;
  /** danger 문구 위의 작은 딱지(예: 불러오기 실패). */
  label?: string | undefined;
  /** 선택적 재시도 등 액션. 전달한 경우에만 렌더한다. */
  children?: ReactNode;
};

/**
 * 조회 실패를 조회 영역 안에 보여주는 정적 표현. 띠 앞의 점은 보조 표시로 숨긴다.
 * 결과를 따로 알려야 하면 소비자가 LiveNotice·Toast를 쓴다.
 */
export function ErrorState({ message, tone = "danger", label, children }: ErrorStateProps) {
  if (tone === "warning") {
    return (
      <div {...stylex.props(styles.strip)}>
        <span aria-hidden="true" {...stylex.props(styles.dot)} />
        <p {...stylex.props(styles.message, styles.stripMessage)}>{message}</p>
        {children && <div {...stylex.props(styles.stripActions)}>{children}</div>}
      </div>
    );
  }

  return (
    <div {...stylex.props(styles.box)}>
      {label && <p {...stylex.props(styles.label)}>{label}</p>}
      <p {...stylex.props(styles.message)}>{message}</p>
      {children && <div {...stylex.props(styles.boxActions)}>{children}</div>}
    </div>
  );
}

const styles = stylex.create({
  box: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: "4px",
    paddingBlock: {
      default: "32px",
      [breakpoints.compact]: "24px",
    },
    paddingInline: {
      default: "24px",
      [breakpoints.compact]: "16px",
    },
  },
  label: {
    margin: 0,
    color: colors.danger,
    fontSize: "12px",
    fontWeight: 650,
    lineHeight: "18px",
  },
  message: {
    margin: 0,
    color: colors.text,
    fontSize: "13px",
    lineHeight: "20px",
    overflowWrap: "anywhere",
  },
  // 버튼 아래에 상태 문구가 올 수 있어 세로로 쌓는다
  boxActions: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: "4px",
    marginTop: "12px",
  },
  strip: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "8px 12px",
    paddingBlock: "8px",
    paddingInline: {
      default: "24px",
      [breakpoints.compact]: "16px",
    },
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
    backgroundColor: colors.warningSurface,
  },
  dot: {
    flexShrink: 0,
    width: "6px",
    height: "6px",
    borderRadius: "50%",
    backgroundColor: colors.warning,
  },
  stripMessage: {
    flexGrow: 1,
    flexBasis: "200px",
  },
  stripActions: {
    display: "flex",
    flexShrink: 0,
    gap: "8px",
    marginInlineStart: "auto",
  },
});
