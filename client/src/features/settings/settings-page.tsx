import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";
import { useId, useRef } from "react";

import { RetryErrorState } from "@/shared/ui";

import { breakpoints } from "../../shared/ui/breakpoints.stylex.ts";
import { colors } from "../../shared/ui/theme.stylex.ts";
import { applyDocumentTheme } from "./document-theme.ts";
import { settingsQueries } from "./settings.api.ts";
import { ThemeForm } from "./theme-form.tsx";

export function SettingsPage() {
  // 앱을 열 때 받은 값을 쓴다. 들어오거나 창·네트워크가 돌아와도 저절로 다시 받지 않는다.
  // 실패했으면 '다시 시도'로만 다시 받는다(서버 값을 모르는 채로 색을 바꾸지 않게)
  const theme = useQuery({
    ...settingsQueries.theme(),
    staleTime: Infinity,
    gcTime: Infinity,
    retryOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const headingId = useId();
  const sectionRef = useRef<HTMLElement>(null);
  // 값 없이 실패한 조회는 다시 받는 동안 '대기'로 돌아가므로 실패 이력으로 오류 상자를 유지한다
  const loadFailed = !theme.data && theme.errorUpdateCount > 0;

  const retry = async () => {
    const result = await theme.refetch();
    // 앱은 이 기기의 마지막 색(또는 기본)으로 열렸으므로 받은 서버 색을 입힌다
    if (result.isSuccess) applyDocumentTheme(result.data);
  };

  return (
    <div {...stylex.props(styles.page)}>
      <div {...stylex.props(styles.header)}>
        <h1 {...stylex.props(styles.title)}>설정</h1>
        <p {...stylex.props(styles.description)}>
          샵 화면의 색을 골라요. 저장하면 다른 기기에서도 같은 색으로 열려요.
        </p>
      </div>

      <section
        ref={sectionRef}
        tabIndex={-1}
        aria-labelledby={theme.data ? headingId : undefined}
        {...stylex.props(styles.section, theme.data && styles.sectionContent)}
      >
        {theme.data ? (
          <>
            <h2 id={headingId} {...stylex.props(styles.groupTitle)}>
              테마
            </h2>
            <ThemeForm saved={theme.data} />
          </>
        ) : (
          // 서버 값을 모르는 채로 덮어쓰지 않게 색 고르기 대신 다시 시도만 둔다
          loadFailed && (
            <RetryErrorState
              message="테마를 불러오지 못했어요."
              retrying={theme.isFetching}
              onRetry={() => void retry()}
              // 성공하면 버튼이 사라지므로 설정 묶음으로 옮긴다
              returnFocus={() => sectionRef.current}
            />
          )
        )}
      </section>
    </div>
  );
}

// 머리말은 목록 화면의 DataTable.PageHeader와 같은 수치다. 그 컴포넌트는 표 상태에 묶여 있어 여기서 쓰지 못한다.
const styles = stylex.create({
  page: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minWidth: 0,
  },
  header: {
    display: "flex",
    flexWrap: {
      default: "nowrap",
      [breakpoints.compact]: "wrap",
    },
    alignItems: "center",
    gap: "8px 12px",
    minHeight: "56px",
    paddingBlock: {
      default: "16px",
      [breakpoints.compact]: "12px",
    },
    paddingInline: {
      default: "24px",
      [breakpoints.compact]: "16px",
    },
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  title: {
    alignSelf: "baseline",
    marginBlock: {
      default: "4px",
      [breakpoints.compact]: 0,
    },
    marginInline: 0,
    fontSize: "20px",
    fontWeight: 650,
    lineHeight: "24px",
    whiteSpace: "nowrap",
  },
  // 넓은 화면에서는 남는 폭에서 말줄임, 1024px 미만에서는 둘째 줄로 내려 줄바꿈한다
  description: {
    alignSelf: "baseline",
    flexGrow: 1,
    flexBasis: {
      default: 0,
      [breakpoints.compact]: "100%",
    },
    order: {
      default: 0,
      [breakpoints.compact]: 1,
    },
    minWidth: 0,
    margin: 0,
    overflow: "hidden",
    color: colors.textMuted,
    fontSize: "13px",
    lineHeight: "20px",
    textOverflow: "ellipsis",
    whiteSpace: {
      default: "nowrap",
      [breakpoints.compact]: "normal",
    },
  },
  section: {
    maxWidth: "720px",
    outlineStyle: {
      default: "none",
      ":focus-visible": "solid",
    },
    outlineWidth: "2px",
    outlineOffset: "-2px",
    outlineColor: colors.focusRing,
  },
  // 카드로 감싸지 않고 본문 영역 위에 바로 둔다. 오류 상자는 자기 여백이 있어 이 여백을 두지 않는다
  sectionContent: {
    paddingTop: {
      default: "24px",
      [breakpoints.compact]: "16px",
    },
    paddingInline: {
      default: "24px",
      [breakpoints.compact]: "16px",
    },
    paddingBottom: "32px",
  },
  groupTitle: {
    margin: 0,
    fontSize: "13px",
    fontWeight: 650,
    lineHeight: "20px",
  },
});
