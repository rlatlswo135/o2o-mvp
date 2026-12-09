import * as stylex from "@stylexjs/stylex";
import { createFileRoute, Link, Outlet } from "@tanstack/react-router";

import { Brand } from "@/shared/brand/brand.tsx";

import { breakpoints } from "../shared/ui/breakpoints.stylex.ts";
import { colors, radius } from "../shared/ui/theme.stylex.ts";

// 사장님 업무 화면 공통 레이아웃. 인증 guard는 아직 없다(인증 연결 스토리에서 추가).
export const Route = createFileRoute("/_app")({ component: AppShell });

function AppShell() {
  return (
    <div {...stylex.props(styles.shell)}>
      <header {...stylex.props(styles.side)}>
        <span {...stylex.props(styles.brand)}>
          <Brand />
        </span>
        {/* 메뉴는 만든 화면(고객·시술·담당자·예약·매출·설정)만 둔다 */}
        <nav aria-label="주요 메뉴" {...stylex.props(styles.nav)}>
          <Link to="/customers" activeProps={navLinkActive} inactiveProps={navLinkIdle}>
            고객
          </Link>
          <Link to="/treatments" activeProps={navLinkActive} inactiveProps={navLinkIdle}>
            시술
          </Link>
          <Link to="/staff" activeProps={navLinkActive} inactiveProps={navLinkIdle}>
            담당자
          </Link>
          {/* search 없이 열어 메뉴로 들어오면 항상 오늘 날짜다 */}
          <Link to="/reservations" activeProps={navLinkActive} inactiveProps={navLinkIdle}>
            예약
          </Link>
          {/* search 없이 열어 메뉴로 들어오면 항상 이번 달이다 */}
          <Link to="/sales" activeProps={navLinkActive} inactiveProps={navLinkIdle}>
            매출
          </Link>
          <Link to="/settings" activeProps={navLinkActive} inactiveProps={navLinkIdle}>
            설정
          </Link>
        </nav>
        {/* 보호되지 않은 로컬 확인용 화면이라는 사실 표시. 인증이 연결되면 지운다. */}
        <span {...stylex.props(styles.chip)}>
          <span aria-hidden="true" {...stylex.props(styles.chipDot)} />
          로그인 연결 전
        </span>
      </header>
      {/* 여백과 최대 폭은 화면이 정한다 */}
      <main {...stylex.props(styles.main)}>
        <Outlet />
      </main>
    </div>
  );
}

// 1024px 미만에서는 왼쪽 메뉴가 위쪽 머리와 가로 탭으로 접힌다.
const styles = stylex.create({
  shell: {
    display: {
      default: "grid",
      [breakpoints.compact]: "flex",
    },
    flexDirection: "column",
    gridTemplateColumns: "208px minmax(0, 1fr)",
    minHeight: "100dvh",
  },
  side: {
    position: {
      default: "sticky",
      [breakpoints.compact]: "static",
    },
    top: 0,
    display: {
      default: "flex",
      [breakpoints.compact]: "grid",
    },
    flexDirection: "column",
    gridTemplateColumns: "minmax(0, 1fr) auto",
    alignItems: {
      default: "stretch",
      [breakpoints.compact]: "center",
    },
    gap: {
      default: "24px",
      [breakpoints.compact]: "8px 12px",
    },
    height: {
      default: "100dvh",
      [breakpoints.compact]: "auto",
    },
    paddingBlock: {
      default: "16px",
      [breakpoints.compact]: "12px 0",
    },
    paddingInline: {
      default: "12px",
      [breakpoints.compact]: "16px",
    },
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
  brand: {
    display: "flex",
    paddingInline: {
      default: "8px",
      [breakpoints.compact]: 0,
    },
  },
  nav: {
    display: "flex",
    flexDirection: {
      default: "column",
      [breakpoints.compact]: "row",
    },
    gap: {
      default: "4px",
      [breakpoints.compact]: 0,
    },
    gridColumn: "1 / -1",
    minWidth: 0,
    overflowX: {
      default: "visible",
      [breakpoints.compact]: "auto",
    },
  },
  chip: {
    display: "inline-flex",
    gridRow: 1,
    gridColumn: 2,
    alignItems: "center",
    gap: "8px",
    marginTop: {
      default: "auto",
      [breakpoints.compact]: 0,
    },
    paddingInline: {
      default: "8px",
      [breakpoints.compact]: 0,
    },
    color: colors.textMuted,
    fontSize: "12px",
    whiteSpace: "nowrap",
  },
  chipDot: {
    width: "6px",
    height: "6px",
    borderRadius: "50%",
    backgroundColor: colors.warning,
  },
  navLink: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    height: {
      default: "32px",
      [breakpoints.compact]: "44px",
    },
    paddingInline: {
      default: "8px",
      [breakpoints.compact]: "16px",
    },
    borderRadius: {
      default: radius.small,
      [breakpoints.compact]: 0,
    },
    fontSize: "13px",
    textDecoration: "none",
    whiteSpace: "nowrap",
    outlineStyle: {
      default: "none",
      ":focus-visible": "solid",
    },
    outlineWidth: "2px",
    outlineOffset: "-2px",
    outlineColor: colors.focusRing,
  },
  navLinkIdle: {
    backgroundColor: {
      default: "transparent",
      ":hover": colors.neutralSurface,
    },
    color: {
      default: colors.textMuted,
      ":hover": colors.text,
    },
    fontWeight: 500,
  },
  // 색만이 아니라 굵기와 띠로도 현재 위치를 구분한다
  navLinkActive: {
    backgroundColor: {
      default: colors.accentSurface,
      [breakpoints.compact]: "transparent",
    },
    boxShadow: {
      default: `inset 2px 0 0 ${colors.accent}`,
      [breakpoints.compact]: `inset 0 -2px 0 ${colors.accent}`,
    },
    color: colors.text,
    fontWeight: 650,
  },
  main: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minWidth: 0,
    backgroundColor: colors.surface,
  },
});

// 현재 화면 메뉴는 Link가 aria-current="page"와 함께 activeProps를 적용한다.
const navLinkActive = stylex.props(styles.navLink, styles.navLinkActive);
const navLinkIdle = stylex.props(styles.navLink, styles.navLinkIdle);
