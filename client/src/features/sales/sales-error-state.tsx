import * as stylex from "@stylexjs/stylex";
import { useState } from "react";

import { Badge, Button } from "@/shared/ui";
import { a11yStyles } from "@/shared/ui/internal/control-styles.ts";

import { breakpoints } from "../../shared/ui/breakpoints.stylex.ts";
import { colors, radius } from "../../shared/ui/theme.stylex.ts";
import { formatMonth } from "./sales.util.ts";

export type SalesErrorStateProps = {
  // 올바른 달(YYYY-MM)
  month: string;
  onRetry: () => void;
  retrying: boolean;
};

// 공용 ErrorState보다 넉넉한 매출 전용 오류 상태. 다른 화면의 오류 모양은 바꾸지 않는다(design.md)
// 조회 영역의 정적 상태라 live region은 다시 시도 결과 안내에만 둔다
export function SalesErrorState({ month, onRetry, retrying }: SalesErrorStateProps) {
  const [attempted, setAttempted] = useState(false);

  const handleRetry = () => {
    setAttempted(true);
    onRetry();
  };

  const notice = retrying ? "다시 불러오는 중이에요." : attempted ? "다시 불러오지 못했어요." : "";

  return (
    <div {...stylex.props(styles.root)}>
      <span aria-hidden="true" {...stylex.props(styles.icon)}>
        <svg
          width="20"
          height="20"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M10 3.5 2.5 16.5h15L10 3.5z" />
          <path d="M10 8.5v3.5" />
          <path d="M10 14.4v.1" />
        </svg>
      </span>
      <Badge tone="danger">불러오기 실패</Badge>
      <p {...stylex.props(styles.title)}>{formatMonth(month)} 매출을 불러오지 못했어요.</p>
      <p {...stylex.props(styles.description)}>
        기록해 둔 결제는 그대로 있어요. 인터넷 연결을 확인한 뒤 다시 시도해주세요.
      </p>
      <div {...stylex.props(styles.actions)}>
        <span {...stylex.props(styles.retry)}>
          <Button variant="secondary" loading={retrying} onClick={handleRetry}>
            {retrying ? "다시 시도 중" : "다시 시도"}
          </Button>
        </span>
        <span {...stylex.props(styles.hint)}>달을 옮겨 다른 달을 볼 수도 있어요.</span>
      </div>
      <span aria-live="polite" {...stylex.props(a11yStyles.visuallyHidden)}>
        {notice}
      </span>
    </div>
  );
}

const styles = stylex.create({
  root: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: "8px",
    maxWidth: "480px",
    paddingBlock: {
      default: "48px",
      [breakpoints.compact]: "32px",
    },
    paddingInline: {
      default: "24px",
      [breakpoints.compact]: "16px",
    },
  },
  icon: {
    display: "grid",
    placeItems: "center",
    width: "40px",
    height: "40px",
    marginBottom: "8px",
    borderRadius: radius.card,
    backgroundColor: colors.dangerSurface,
    color: colors.danger,
  },
  title: {
    margin: 0,
    color: colors.text,
    fontSize: "16px",
    fontWeight: 650,
    lineHeight: 1.25,
    overflowWrap: "anywhere",
  },
  description: {
    margin: 0,
    color: colors.textMuted,
    fontSize: "13px",
    lineHeight: "20px",
  },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "8px 12px",
    marginTop: "12px",
  },
  // 버튼이 칸 폭을 채우게 해 1024px 미만에서 최소 120px로 넓힌다
  retry: {
    display: "inline-grid",
    minWidth: {
      default: null,
      [breakpoints.compact]: "120px",
    },
  },
  hint: {
    color: colors.textMuted,
    fontSize: "12px",
    lineHeight: "18px",
  },
});
