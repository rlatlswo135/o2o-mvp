import * as stylex from "@stylexjs/stylex";

import { colors, radius } from "../ui/theme.stylex.ts";

// 확정 제품명이 없어 index.html <title>과 같은 이름을 쓴다. 바뀌면 여기만 바꾼다.
export const APP_NAME = "O2O";

/** 브랜드 마크(포인트 색 사각) + 서비스 이름. */
export function Brand() {
  return (
    <span {...stylex.props(styles.root)}>
      <span aria-hidden="true" {...stylex.props(styles.mark)} />
      <span {...stylex.props(styles.wordmark)}>{APP_NAME}</span>
    </span>
  );
}

const styles = stylex.create({
  root: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    gap: "8px",
  },
  mark: {
    display: "inline-block",
    flexShrink: 0,
    width: "20px",
    height: "20px",
    borderRadius: radius.small,
    backgroundColor: colors.accent,
  },
  wordmark: {
    color: colors.text,
    fontSize: "13px",
    fontWeight: 650,
    letterSpacing: "0.06em",
  },
});
