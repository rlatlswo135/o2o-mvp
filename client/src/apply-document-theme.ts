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
  // 같은 colors 그룹인 두 테마를 한 stylex.props에 넘기면 한쪽이 사라진다.
  const htmlTheme = stylex.props(baseTheme.colors, baseTheme.shadows, styles.page);
  const bodyTheme = stylex.props(accentThemes[accent]);
  document.documentElement.classList.add(...(htmlTheme.className?.split(" ") ?? []));
  document.body.classList.add(...(bodyTheme.className?.split(" ") ?? []));
}

const styles = stylex.create({
  page: {
    backgroundColor: colors.canvas,
    color: colors.text,
  },
});
