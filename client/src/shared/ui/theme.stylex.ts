import * as stylex from "@stylexjs/stylex";

// 촘촘한 목록 방향의 의미 토큰(.harness/design/base.css). 이름(의미)은 유지하고 값만 바꾼다.
// 색은 두 축이다: 바탕 축(바탕·패널·경계·글자·오버레이·그림자)과 포인트 축. 오류·경고·성공은 고정이다.
// 아래 기본값은 indigo + paper 선택지와 같다.
export const colors = stylex.defineVars({
  // 바탕 축
  canvas: "#f6f6f7",
  surface: "#ffffff",
  neutralSurface: "#eeeef0",
  infoSurface: "#eeeef0",
  disabledSurface: "#eeeef0",
  border: "#dedee2",
  borderHover: "#8b8b94",
  text: "#18181b",
  textMuted: "#5a5a63",
  neutralText: "#5a5a63",
  disabledText: "#8b8b94",
  overlay: "rgba(24, 24, 27, 0.42)",

  // 포인트 축(주 버튼 채움·활성 메뉴·브랜드 마크·포커스·포인트 색 글자)
  primary: "#4b47d6",
  primaryHover: "#413db8",
  onPrimary: "#ffffff",
  focusRing: "#4b47d6",
  focusRingSoft: "#e9e8fb",
  accent: "#4b47d6",
  accentSurface: "#e9e8fb",
  accentText: "#4b47d6",

  // 고정
  success: "#1f6f43",
  successSurface: "#e7f2ea",
  warning: "#8a5200",
  warningSurface: "#fcf1dc",
  danger: "#b3261e",
  dangerSurface: "#fdf0ee",
  dangerBorder: "#f0c3bd",
  dangerRingSoft: "rgba(179, 38, 30, 0.16)",
});

// 1024px 미만(터치)에서는 컨트롤을 키운다
const touch = "@media (max-width: 1023px)";

export const controls = stylex.defineVars({
  // 입력 높이. 버튼은 buttonHeight를 쓴다
  height: { default: "40px", [touch]: "44px" },
  buttonHeight: { default: "32px", [touch]: "40px" },
  buttonHeightSmall: { default: "28px", [touch]: "36px" },
  radius: "4px",
  paddingX: "12px",
  // 입력 글자. 16px 미만이면 iOS가 입력 시 화면을 확대한다
  fontSize: "16px",
  labelFontSize: "13px",
  hintFontSize: "12px",
});

export const radius = stylex.defineVars({
  pill: "4px",
  small: "4px",
  card: "8px",
  sheet: "8px",
});

export const shadows = stylex.defineVars({
  card: "none",
  sheet: "0 8px 24px rgba(24, 24, 27, 0.14)",
  toast: "0 8px 24px rgba(24, 24, 27, 0.14)",
});

// 선택지 테마. 값은 .harness/stories/S036/design.md '색 선택지'와 같다.
// 다른 토큰을 참조한 값은 선언된 요소에서 풀리므로, 같은 색을 쓰는 토큰마다 값을 직접 적는다.
// 바탕 테마는 colors·shadows 두 그룹이라 { colors, shadows }를 함께 입힌다.
const paperColors = stylex.createTheme(colors, {
  canvas: "#f6f6f7",
  surface: "#ffffff",
  neutralSurface: "#eeeef0",
  infoSurface: "#eeeef0",
  disabledSurface: "#eeeef0",
  border: "#dedee2",
  borderHover: "#8b8b94",
  text: "#18181b",
  textMuted: "#5a5a63",
  neutralText: "#5a5a63",
  disabledText: "#8b8b94",
  overlay: "rgba(24, 24, 27, 0.42)",
});
const paperShadows = stylex.createTheme(shadows, {
  sheet: "0 8px 24px rgba(24, 24, 27, 0.14)",
  toast: "0 8px 24px rgba(24, 24, 27, 0.14)",
});
const creamColors = stylex.createTheme(colors, {
  canvas: "#f7f3ec",
  surface: "#fffdf8",
  neutralSurface: "#efe8dd",
  infoSurface: "#efe8dd",
  disabledSurface: "#efe8dd",
  border: "#e2d8c9",
  borderHover: "#9a8c7a",
  text: "#231c15",
  textMuted: "#655848",
  neutralText: "#655848",
  disabledText: "#9a8c7a",
  overlay: "rgba(35, 28, 21, 0.42)",
});
const creamShadows = stylex.createTheme(shadows, {
  sheet: "0 8px 24px rgba(35, 28, 21, 0.14)",
  toast: "0 8px 24px rgba(35, 28, 21, 0.14)",
});
const mistColors = stylex.createTheme(colors, {
  canvas: "#eff3f5",
  surface: "#fbfcfd",
  neutralSurface: "#e3eaee",
  infoSurface: "#e3eaee",
  disabledSurface: "#e3eaee",
  border: "#d2dce2",
  borderHover: "#7f8d99",
  text: "#14202a",
  textMuted: "#4d5c69",
  neutralText: "#4d5c69",
  disabledText: "#7f8d99",
  overlay: "rgba(20, 32, 42, 0.42)",
});
const mistShadows = stylex.createTheme(shadows, {
  sheet: "0 8px 24px rgba(20, 32, 42, 0.14)",
  toast: "0 8px 24px rgba(20, 32, 42, 0.14)",
});
export const baseThemes = {
  paper: { colors: paperColors, shadows: paperShadows },
  cream: { colors: creamColors, shadows: creamShadows },
  mist: { colors: mistColors, shadows: mistShadows },
} as const;

const indigoAccent = stylex.createTheme(colors, {
  primary: "#4b47d6",
  primaryHover: "#413db8",
  onPrimary: "#ffffff",
  focusRing: "#4b47d6",
  focusRingSoft: "#e9e8fb",
  accent: "#4b47d6",
  accentSurface: "#e9e8fb",
  accentText: "#4b47d6",
});
const tealAccent = stylex.createTheme(colors, {
  primary: "#0b6e69",
  primaryHover: "#095f5a",
  onPrimary: "#ffffff",
  focusRing: "#0b6e69",
  focusRingSoft: "#dcf0ee",
  accent: "#0b6e69",
  accentSurface: "#dcf0ee",
  accentText: "#0b6e69",
});
const terracottaAccent = stylex.createTheme(colors, {
  primary: "#ad3f1b",
  primaryHover: "#953617",
  onPrimary: "#ffffff",
  focusRing: "#ad3f1b",
  focusRingSoft: "#f9e4db",
  accent: "#ad3f1b",
  accentSurface: "#f9e4db",
  accentText: "#ad3f1b",
});
const plumAccent = stylex.createTheme(colors, {
  primary: "#8c2f6b",
  primaryHover: "#78285c",
  onPrimary: "#ffffff",
  focusRing: "#8c2f6b",
  focusRingSoft: "#f5e1ee",
  accent: "#8c2f6b",
  accentSurface: "#f5e1ee",
  accentText: "#8c2f6b",
});
const forestAccent = stylex.createTheme(colors, {
  primary: "#2e6a3c",
  primaryHover: "#285b34",
  onPrimary: "#ffffff",
  focusRing: "#2e6a3c",
  focusRingSoft: "#e0efe3",
  accent: "#2e6a3c",
  accentSurface: "#e0efe3",
  accentText: "#2e6a3c",
});
const graphiteAccent = stylex.createTheme(colors, {
  primary: "#2b2e34",
  primaryHover: "#25282d",
  onPrimary: "#ffffff",
  focusRing: "#2b2e34",
  focusRingSoft: "#e6e7ea",
  accent: "#2b2e34",
  accentSurface: "#e6e7ea",
  accentText: "#2b2e34",
});
export const accentThemes = {
  indigo: indigoAccent,
  teal: tealAccent,
  terracotta: terracottaAccent,
  plum: plumAccent,
  forest: forestAccent,
  graphite: graphiteAccent,
} as const;

export type BaseThemeId = keyof typeof baseThemes;
export type AccentThemeId = keyof typeof accentThemes;
export const DEFAULT_BASE_THEME: BaseThemeId = "paper";
export const DEFAULT_ACCENT_THEME: AccentThemeId = "indigo";
