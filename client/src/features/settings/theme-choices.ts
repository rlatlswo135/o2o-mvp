import type { ThemeSetting } from "@o2o/shared/contracts";

export const accentNames: Record<ThemeSetting["accent"], string> = {
  indigo: "인디고",
  teal: "틸",
  terracotta: "테라코타",
  plum: "플럼",
  forest: "포레스트",
  graphite: "그래파이트",
};

export const bgNames: Record<ThemeSetting["base"], string> = {
  paper: "페이퍼",
  cream: "크림",
  mist: "미스트",
};

// 바탕과 포인트를 한 번에 바꾸는 지름길이다. 서버는 모르고, 저장되는 값은 여전히 한 쌍이다
export const themePresets: ReadonlyArray<{ name: string; theme: ThemeSetting }> = [
  { name: "기본", theme: { accent: "indigo", base: "paper" } },
  { name: "따뜻한 살롱", theme: { accent: "terracotta", base: "cream" } },
  { name: "숲", theme: { accent: "forest", base: "cream" } },
  { name: "물빛", theme: { accent: "teal", base: "mist" } },
  { name: "플럼", theme: { accent: "plum", base: "paper" } },
  { name: "모노", theme: { accent: "graphite", base: "mist" } },
];

export function isSameTheme(a: ThemeSetting, b: ThemeSetting) {
  return a.accent === b.accent && a.base === b.base;
}
