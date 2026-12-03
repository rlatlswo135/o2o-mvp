import type { ThemeSetting } from "@o2o/shared/contracts";

import * as stylex from "@stylexjs/stylex";

import type { AccentThemeId, BgThemeId } from "../../shared/ui/theme.stylex.ts";

import { accentThemes, bgThemes, colors } from "../../shared/ui/theme.stylex.ts";

// 계약의 색 id와 theme.stylex.ts의 테마 키가 어긋나면 이 줄이 타입 오류가 난다.
// 공용 UI는 업무 계약을 모르므로 둘이 만나는 이곳에서 맞춘다.
true satisfies SameIds<ThemeSetting["accent"], AccentThemeId>;
true satisfies SameIds<ThemeSetting["base"], BgThemeId>;
type SameIds<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;

/**
 * 이 테마의 토큰 값을 입히는 클래스. 두 축을 같은 요소에 함께 둔다:
 * 테마 클래스에는 그룹 기본값 클래스가 따라붙어, 한 축만 자식 요소에 두면
 * 그 아래에서 다른 축의 토큰이 기본값으로 되돌아간다. 계약의 `base`가 바탕(bg)이다.
 */
export function themeClassName({ accent, base: bg }: ThemeSetting) {
  const bgTheme = bgThemes[bg];
  // 같은 colors 그룹인 두 테마를 한 stylex.props에 넘기면 한쪽이 사라져 따로 만든다
  const bgClasses = stylex.props(bgTheme.colors, bgTheme.shadows).className ?? "";
  const accentClasses = stylex.props(accentThemes[accent]).className ?? "";
  return `${bgClasses} ${accentClasses}`.trim();
}

let appliedClasses: string[] = [];

/** `<html>`의 테마 클래스를 이 테마로 바꿔 끼운다. 앱 시작·미리 보기·저장이 모두 이것을 부른다. */
export function applyDocumentTheme(theme: ThemeSetting) {
  const nextClasses = `${themeClassName(theme)} ${stylex.props(styles.page).className ?? ""}`
    .split(" ")
    .filter(Boolean);

  // 이전 테마 클래스가 남으면 어느 쪽 값이 이길지 스타일 순서에 달려 색이 섞인다
  const html = document.documentElement;
  html.classList.remove(...appliedClasses);
  html.classList.add(...nextClasses);
  appliedClasses = nextClasses;
}

const styles = stylex.create({
  page: {
    backgroundColor: colors.canvas,
    color: colors.text,
  },
});
