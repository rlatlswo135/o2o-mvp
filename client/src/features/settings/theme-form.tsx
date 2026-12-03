import type { ThemeSetting } from "@o2o/shared/contracts";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { applyDocumentTheme } from "./document-theme.ts";
import { settingsQueries } from "./settings.api.ts";
import { ThemePresets } from "./theme-presets.tsx";

/** 고른 색(초안)은 이 화면에만 있다. 고르면 앱 전체에 바로 입혀 보이고, 저장해야 서버로 간다. */
export function ThemeForm({ saved }: { saved: ThemeSetting }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(saved);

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

  return <ThemePresets value={draft} onChange={choose} />;
}
