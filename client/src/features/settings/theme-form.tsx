import type { ThemeSetting } from "@o2o/shared/contracts";

import { accentThemeIds, baseThemeIds } from "@o2o/shared/contracts";
import * as stylex from "@stylexjs/stylex";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { colors } from "../../shared/ui/theme.stylex.ts";
import { applyDocumentTheme } from "./document-theme.ts";
import { settingsQueries } from "./settings.api.ts";
import { accentNames, bgNames } from "./theme-choices.ts";
import { AccentSwatch, BgSwatch, ThemePicker } from "./theme-picker.tsx";
import { ThemePresets } from "./theme-presets.tsx";

const accentOptions = accentThemeIds.map((id) => ({ id, name: accentNames[id] }));
const bgOptions = baseThemeIds.map((id) => ({ id, name: bgNames[id] }));

/** 고른 색(초안)은 이 화면에만 있다. 고르면 앱 전체에 바로 입혀 보이고, 저장해야 서버로 간다. */
export function ThemeForm({ saved }: { saved: ThemeSetting }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(saved);
  // 펼침 목록은 한 번에 하나만 열린다
  const [openPicker, setOpenPicker] = useState<"accent" | "bg" | null>(null);

  // 저장하지 않고 떠나면 미리 보던 색을 버리고 저장된 색으로 돌아간다
  useEffect(
    () => () => {
      const latest = queryClient.getQueryData(settingsQueries.theme().queryKey);
      if (latest) applyDocumentTheme(latest);
    },
    [queryClient],
  );

  const choose = (theme: ThemeSetting) => {
    setDraft(theme);
    applyDocumentTheme(theme);
  };

  return (
    <>
      <ThemePresets value={draft} onChange={choose} />

      <h3 {...stylex.props(styles.subTitle)}>직접 고르기</h3>
      <div {...stylex.props(styles.rows)}>
        <ThemePicker
          label="포인트 색"
          description="주 버튼·현재 메뉴·포커스 표시에 쓰여요."
          options={accentOptions}
          value={draft.accent}
          onChange={(accent) => choose({ ...draft, accent })}
          swatch={(id) => <AccentSwatch id={id} />}
          open={openPicker === "accent"}
          onOpenChange={(open) => setOpenPicker(open ? "accent" : null)}
        />
        <ThemePicker
          label="바탕 색"
          description="페이지 바탕·패널·경계선·글자색이 함께 바뀌어요."
          options={bgOptions}
          value={draft.base}
          onChange={(base) => choose({ ...draft, base })}
          swatch={(id) => <BgSwatch id={id} />}
          open={openPicker === "bg"}
          onOpenChange={(open) => setOpenPicker(open ? "bg" : null)}
        />
      </div>
    </>
  );
}

const styles = stylex.create({
  subTitle: {
    marginTop: "32px",
    marginBottom: 0,
    fontSize: "13px",
    fontWeight: 500,
    lineHeight: "20px",
  },
  rows: {
    marginTop: "8px",
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: colors.border,
  },
});
