import { accentThemes, baseThemes } from "../shared/ui/theme.stylex.ts";

// 개발 서버에서만 ?accent=<id>&base=<id>로 테마 조합을 확인한다(설정 화면 전까지의 확인 수단).
// 처음 연 주소에서 한 번만 읽어 메뉴로 이동해도 유지하고, 모르는 id는 기본값으로 둔다.
const params = import.meta.env.DEV ? new URLSearchParams(window.location.search) : null;

export const devTheme = {
  accent: pickOption(params?.get("accent"), accentThemes),
  base: pickOption(params?.get("base"), baseThemes),
};

function pickOption<TOptions extends object>(
  id: string | null | undefined,
  options: TOptions,
): keyof TOptions | undefined {
  return id && Object.hasOwn(options, id) ? (id as keyof TOptions) : undefined;
}
