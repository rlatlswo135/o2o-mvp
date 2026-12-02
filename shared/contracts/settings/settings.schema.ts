import { z } from "zod";

// 화면의 색 선택지(client theme.stylex.ts의 accentThemes·baseThemes)와 같은 목록이다. 어긋나면 client 타입 검사가 실패한다.
export const accentThemeIds = [
  "indigo",
  "teal",
  "terracotta",
  "plum",
  "forest",
  "graphite",
] as const;
export const baseThemeIds = ["paper", "cream", "mist"] as const;

export const themeSettingSchema = z.object({
  accent: z.enum(accentThemeIds),
  base: z.enum(baseThemeIds),
});

export type ThemeSetting = z.output<typeof themeSettingSchema>;

/** 저장한 적이 없을 때의 테마. */
export const defaultThemeSetting: ThemeSetting = { accent: "indigo", base: "paper" };
