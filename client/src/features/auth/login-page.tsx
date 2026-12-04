import type { FormEvent } from "react";

import * as stylex from "@stylexjs/stylex";
import { useId } from "react";

import { Brand } from "@/shared/brand/brand.tsx";
import { Button, Field, Input, Notice } from "@/shared/ui";

import { breakpoints } from "../../shared/ui/breakpoints.stylex.ts";
import { colors } from "../../shared/ui/theme.stylex.ts";

// 인증 방식이 정해지기 전의 화면 확인용 폼. 입력값은 전송·저장하지 않는다(name 속성도 두지 않는다).
// 업무 화면(_app)과 같은 틀을 빌리되 메뉴와 '로그인 연결 전' 표시는 두지 않는다.
export function LoginPage() {
  const noticeId = useId();
  const laterId = useId();

  // Enter 암시적 제출로도 요청·URL 변화가 생기지 않게 막는다
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
  };

  return (
    <div {...stylex.props(styles.page)}>
      {/* 화면 이름은 제목이 알리므로 브랜드 칸은 장식으로 둔다 */}
      <aside aria-hidden="true" {...stylex.props(styles.side)}>
        <Brand />
        <p {...stylex.props(styles.tagline)}>샵 운영을 한곳에서.</p>
      </aside>

      <main {...stylex.props(styles.main)}>
        <div {...stylex.props(styles.header)}>
          <h1 {...stylex.props(styles.title)}>사장님 로그인</h1>
          <p {...stylex.props(styles.description)}>샵 운영 화면에 들어가려면 로그인해요.</p>
        </div>

        <div {...stylex.props(styles.body)}>
          <form
            noValidate
            aria-describedby={noticeId}
            onSubmit={handleSubmit}
            {...stylex.props(styles.form)}
          >
            <Field label="아이디">
              <Input type="text" autoComplete="off" placeholder="아이디 입력" />
            </Field>
            <Field label="비밀번호">
              <Input type="password" autoComplete="off" placeholder="비밀번호 입력" />
            </Field>
            <div {...stylex.props(styles.submit)}>
              <Button type="submit" disabled aria-describedby={laterId}>
                로그인
              </Button>
              <p id={laterId} {...stylex.props(styles.later)}>
                인증이 연결되면 사용할 수 있어요.
              </p>
            </div>
          </form>

          {/* 입력이 먼저 보이도록 안내는 폼 뒤(넓은 화면은 오른쪽 열)에 둔다. 폼은 id로 이 안내를 읽는다 */}
          <div id={noticeId}>
            <Notice
              tone="info"
              title="인증 연결 예정"
              description="아직 로그인 기능이 연결되지 않았어요. 입력한 내용은 전송·저장되지 않아요."
            />
          </div>
        </div>
      </main>
    </div>
  );
}

// 왼쪽 칸은 _app의 세로 메뉴, 머리말은 설정 화면 머리말(DataTable.PageHeader와 같은 수치)과 같은 값이다.
// 1024px 미만에서는 왼쪽 칸이 위쪽 한 줄로 접힌다.
const styles = stylex.create({
  page: {
    display: {
      default: "grid",
      [breakpoints.compact]: "flex",
    },
    flexDirection: "column",
    gridTemplateColumns: "208px minmax(0, 1fr)",
    minHeight: "100dvh",
    color: colors.text,
  },
  side: {
    display: "flex",
    flexDirection: {
      default: "column",
      [breakpoints.compact]: "row",
    },
    alignItems: {
      default: "flex-start",
      [breakpoints.compact]: "center",
    },
    justifyContent: "space-between",
    gap: "12px",
    paddingBlock: {
      default: "16px",
      [breakpoints.compact]: "12px",
    },
    paddingInline: "16px",
    backgroundColor: colors.canvas,
    borderRightWidth: {
      default: "1px",
      [breakpoints.compact]: 0,
    },
    borderBottomWidth: {
      default: 0,
      [breakpoints.compact]: "1px",
    },
    borderRightStyle: "solid",
    borderBottomStyle: "solid",
    borderRightColor: colors.border,
    borderBottomColor: colors.border,
  },
  tagline: {
    margin: 0,
    color: colors.textMuted,
    fontSize: "12px",
    lineHeight: "18px",
  },
  main: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minWidth: 0,
    backgroundColor: colors.surface,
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
  // 폼 400px │ 안내 320px. 왼쪽 칸 208px와 여백을 더하면 1008px라 1024px부터 두 열이 들어간다
  body: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0, 400px) minmax(0, 320px)",
      [breakpoints.compact]: "minmax(0, 400px)",
    },
    alignItems: "start",
    alignContent: "start",
    gap: {
      default: "32px",
      [breakpoints.compact]: "24px",
    },
    paddingBlock: "24px",
    paddingInline: {
      default: "24px",
      [breakpoints.compact]: "16px",
    },
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "16px",
  },
  submit: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    marginTop: "8px",
  },
  later: {
    margin: 0,
    color: colors.textMuted,
    fontSize: "12px",
    lineHeight: "18px",
  },
});
