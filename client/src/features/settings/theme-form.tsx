import type { ThemeSetting } from "@o2o/shared/contracts";

import { accentThemeIds, baseThemeIds } from "@o2o/shared/contracts";
import * as stylex from "@stylexjs/stylex";
import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { Button, toast } from "@/shared/ui";

import { colors } from "../../shared/ui/theme.stylex.ts";
import { applyDocumentTheme } from "./document-theme.ts";
import { saveTheme, settingsMutationKeys, settingsQueries } from "./settings.api.ts";
import { accentNames, bgNames, isSameTheme } from "./theme-choices.ts";
import { AccentSwatch, BgSwatch, ThemePicker } from "./theme-picker.tsx";
import { ThemePresets } from "./theme-presets.tsx";

const accentOptions = accentThemeIds.map((id) => ({ id, name: accentNames[id] }));
const bgOptions = baseThemeIds.map((id) => ({ id, name: bgNames[id] }));

/** 고른 색(초안)은 이 화면에만 있다. 고르면 앱 전체에 바로 입혀 보이고, 저장해야 서버로 간다. */
export function ThemeForm({ saved }: { saved: ThemeSetting }) {
  const queryClient = useQueryClient();
  // 고르지 않았으면 저장된 색을 따른다. 다른 화면에서 끝난 저장도 그대로 보인다
  const [draft, setDraft] = useState<ThemeSetting | null>(null);
  // 펼침 목록은 한 번에 하나만 열린다
  const [openPicker, setOpenPicker] = useState<"accent" | "bg" | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const left = useRef(false);
  const inFlight = useRef(false);
  // 떠났다 돌아와도 앞서 시작한 저장이 끝날 때까지 막는다
  const saving = useIsMutating({ mutationKey: settingsMutationKeys.all() }) > 0;

  const { mutate } = useMutation({
    mutationKey: settingsMutationKeys.saveTheme(),
    mutationFn: (theme: ThemeSetting) => saveTheme(queryClient, theme),
    // 화면을 떠난 뒤 끝나도 저장된 색을 입히고, 실패는 이 화면 대신 토스트로 알린다
    onSuccess: (savedTheme) => applyDocumentTheme(savedTheme),
    onError: () => {
      if (left.current) toast.error({ title: "테마를 저장하지 못했어요." });
    },
  });

  // 저장하지 않고 떠나면 미리 보던 색을 버리고 저장된 색으로 돌아간다
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
      const latest = queryClient.getQueryData(settingsQueries.theme().queryKey);
      if (latest) applyDocumentTheme(latest);
    };
  }, [queryClient]);

  const current = draft ?? saved;
  const changed = !isSameTheme(current, saved);

  const choose = (theme: ThemeSetting) => {
    setDraft(theme);
    setSaveFailed(false);
    applyDocumentTheme(theme);
  };

  const handleSave = () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setOpenPicker(null);
    setSaveFailed(false);
    mutate(current, {
      onSettled: () => {
        inFlight.current = false;
      },
      onSuccess: () => {
        setDraft(null);
        toast.success({ title: "테마를 저장했어요." });
      },
      onError: () => setSaveFailed(true),
    });
  };

  return (
    <>
      <ThemePresets value={current} onChange={choose} disabled={saving} />

      <h3 {...stylex.props(styles.subTitle)}>직접 고르기</h3>
      <div {...stylex.props(styles.rows)}>
        <ThemePicker
          label="포인트 색"
          description="주 버튼·현재 메뉴·포커스 표시에 쓰여요."
          options={accentOptions}
          value={current.accent}
          onChange={(accent) => choose({ ...current, accent })}
          swatch={(id) => <AccentSwatch id={id} />}
          open={openPicker === "accent"}
          onOpenChange={(open) => setOpenPicker(open ? "accent" : null)}
          disabled={saving}
        />
        <ThemePicker
          label="바탕 색"
          description="페이지 바탕·패널·경계선·글자색이 함께 바뀌어요."
          options={bgOptions}
          value={current.base}
          onChange={(base) => choose({ ...current, base })}
          swatch={(id) => <BgSwatch id={id} />}
          open={openPicker === "bg"}
          onOpenChange={(open) => setOpenPicker(open ? "bg" : null)}
          disabled={saving}
        />
        <div {...stylex.props(styles.saveRow)}>
          <p aria-live="polite" {...stylex.props(styles.status, saveStatusStyle())}>
            {saving ? null : saveFailed ? (
              <>
                <AlertIcon />
                저장하지 못했어요. 다시 시도해 주세요.
              </>
            ) : changed ? (
              "저장하지 않은 변경이 있어요."
            ) : (
              "저장된 색을 쓰고 있어요."
            )}
          </p>
          <Button loading={saving} disabled={!changed && !saving} onClick={handleSave}>
            {saving ? "저장 중" : "저장"}
          </Button>
        </div>
      </div>
    </>
  );

  function saveStatusStyle() {
    if (saving) return null;
    if (saveFailed) return styles.statusFailed;
    return changed ? styles.statusChanged : null;
  }
}

function AlertIcon() {
  return (
    <svg
      aria-hidden="true"
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      {...stylex.props(styles.alertIcon)}
    >
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 4.75v3.75M8 11.1v.15" />
    </svg>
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
  // 묶음의 마지막 줄이라 아래 경계선이 없다
  saveRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px 24px",
    paddingBlock: "16px",
  },
  status: {
    minWidth: 0,
    margin: 0,
    color: colors.textMuted,
    fontSize: "12px",
    lineHeight: "18px",
  },
  statusChanged: {
    color: colors.text,
    fontWeight: 500,
  },
  statusFailed: {
    display: "flex",
    alignItems: "flex-start",
    gap: "4px",
    color: colors.danger,
    fontWeight: 500,
  },
  alertIcon: {
    flexShrink: 0,
    marginTop: "2px",
  },
});
