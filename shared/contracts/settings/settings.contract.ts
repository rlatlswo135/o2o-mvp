import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";

import { themeSettingSchema } from "./settings.schema.ts";

// 앱 전체에 하나뿐인 설정이다(샵·인증 개념이 아직 없다). 목록에 없는 색 id는 계약 검증이 400으로 돌려준다.
export const settingsContract = {
  getTheme: oc.meta(openapi({ method: "GET", path: "/settings/theme" })).output(themeSettingSchema),
  saveTheme: oc
    .meta(openapi({ method: "PUT", path: "/settings/theme" }))
    .input(themeSettingSchema)
    .output(themeSettingSchema),
};
