import * as stylex from "@stylexjs/stylex";

// 오류 문구 앞의 경고 표시. 글자색을 따르고, 위아래 여백으로 18px 줄 높이의 첫 줄에 맞춘다
export function AlertIcon() {
  return (
    <svg
      aria-hidden="true"
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      {...stylex.props(styles.icon)}
    >
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 4.75v3.75M8 11.1v.15" />
    </svg>
  );
}

const styles = stylex.create({
  icon: {
    flexShrink: 0,
    marginBlock: "2px",
  },
});
