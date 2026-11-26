import * as stylex from "@stylexjs/stylex";

import type { AccentThemeId, BaseThemeId } from "./shared/ui/theme.stylex.ts";

import { accentThemes, baseThemes, colors } from "./shared/ui/theme.stylex.ts";

export function applyInitialDocumentTheme({
  accent = "indigo",
  base = "paper",
}: {
  accent?: AccentThemeId | undefined;
  base?: BaseThemeId | undefined;
}) {
  const baseTheme = baseThemes[base];
  // 같은 colors 그룹인 두 테마를 한 stylex.props에 넘기면 한쪽이 사라져 따로 만든다.
  // 둘 다 html에 둔다: 테마 클래스에는 그룹 기본값 클래스가 따라붙어, 자식 요소에 두면
  // 그 아래에서 다른 축의 토큰이 기본값으로 되돌아간다.
  const baseClasses = stylex.props(baseTheme.colors, baseTheme.shadows, styles.page).className;
  const accentClasses = stylex.props(accentThemes[accent]).className;
  document.documentElement.classList.add(
    ...`${baseClasses ?? ""} ${accentClasses ?? ""}`.split(" ").filter(Boolean),
  );
}

const styles = stylex.create({
  page: {
    backgroundColor: colors.canvas,
    color: colors.text,
  },
});
