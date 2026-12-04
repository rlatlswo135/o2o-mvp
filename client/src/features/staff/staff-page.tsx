import * as stylex from "@stylexjs/stylex";

import { StaffList } from "./staff-list.tsx";

export function StaffPage() {
  return (
    <div {...stylex.props(styles.page)}>
      <StaffList />
    </div>
  );
}

// 공통 틀의 본문 영역(surface)을 그대로 쓰고 카드로 감싸지 않는다
const styles = stylex.create({
  page: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minWidth: 0,
  },
});
