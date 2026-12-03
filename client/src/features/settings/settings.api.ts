import type { ThemeSetting } from "@o2o/shared/contracts";
import type { QueryClient } from "@tanstack/react-query";

import { defaultThemeSetting, themeSettingSchema } from "@o2o/shared/contracts";
import { queryOptions } from "@tanstack/react-query";

import { api } from "@/shared/api/api.ts";

// 서버가 응답 없이 멈춰도 앱이 뜨게 이 시간에 요청을 끊고 실패로 다룬다
const themeWaitLimit = 3000;
const rememberedThemeKey = "o2o.theme";

export const settingsQueries = {
  all: () => ["settings"] as const,
  theme: () =>
    queryOptions({
      queryKey: [...settingsQueries.all(), "theme"],
      queryFn: ({ signal }) => fetchTheme(signal),
      // 앱을 열 때 한 번 받은 값을 계속 쓴다. 설정 화면에 들어오거나 창에 돌아올 때 다시 받지 않고,
      // 실패했으면 들어와도 저절로 다시 받지 않아 '다시 시도'를 보인다. 보는 화면이 없어도 지우지 않는다
      staleTime: Infinity,
      gcTime: Infinity,
      retryOnMount: false,
    }),
};

async function fetchTheme(signal: AbortSignal): Promise<ThemeSetting> {
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), themeWaitLimit);
  try {
    const theme = await api.settings.getTheme(undefined, {
      signal: AbortSignal.any([signal, limit.signal]),
    });
    rememberTheme(theme);
    return theme;
  } finally {
    clearTimeout(timer);
  }
}

/** 앱을 열 때 입힐 테마. 서버 값을 못 받으면(실패·3초 초과) 이 기기가 마지막으로 받은 값, 없으면 기본이다. */
export async function loadStartupTheme(queryClient: QueryClient): Promise<ThemeSetting> {
  try {
    return await queryClient.fetchQuery(settingsQueries.theme());
  } catch {
    return readRememberedTheme();
  }
}

// 서버에서 받았거나 저장에 성공한 값만 기억한다. 미리 보기만 한 색은 남기지 않는다
export function rememberTheme(theme: ThemeSetting) {
  try {
    localStorage.setItem(rememberedThemeKey, JSON.stringify(theme));
  } catch {
    // 저장소를 못 쓰는 브라우저(사생활 보호 모드 등)는 기억 없이 동작한다
  }
}

export function readRememberedTheme(): ThemeSetting {
  try {
    const stored = localStorage.getItem(rememberedThemeKey);
    const parsed = themeSettingSchema.safeParse(stored === null ? null : JSON.parse(stored));
    return parsed.success ? parsed.data : defaultThemeSetting;
  } catch {
    return defaultThemeSetting;
  }
}
