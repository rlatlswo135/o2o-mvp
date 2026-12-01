import type { ComponentPropsWithRef, ReactNode } from "react";

import * as stylex from "@stylexjs/stylex";
import { useId } from "react";

import type { NoticeContent } from "@/shared/ui";

import { LiveNotice, useSheetTitleId } from "@/shared/ui";

import { breakpoints } from "../../../shared/ui/breakpoints.stylex.ts";
import { colors, controls, radius } from "../../../shared/ui/theme.stylex.ts";

type LayoutSlotProps = { children: ReactNode };

function Root({ children, ref }: Pick<ComponentPropsWithRef<"div">, "ref"> & LayoutSlotProps) {
  return (
    <div ref={ref} {...stylex.props(styles.root)}>
      {children}
    </div>
  );
}

function Header({ children }: LayoutSlotProps) {
  return <div {...stylex.props(styles.header)}>{children}</div>;
}

function Title({ children }: LayoutSlotProps) {
  const generatedTitleId = useId();
  const titleId = useSheetTitleId() ?? generatedTitleId;
  return (
    <h2 id={titleId} {...stylex.props(styles.title)}>
      {children}
    </h2>
  );
}

function CloseButton(
  props: Pick<ComponentPropsWithRef<"button">, "disabled" | "onClick"> & { "aria-label": string },
) {
  return (
    <button {...props} type="button" {...stylex.props(styles.closeButton)}>
      <svg
        aria-hidden="true"
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path d="M3 3l10 10M13 3L3 13" />
      </svg>
    </button>
  );
}

function Form(props: Omit<ComponentPropsWithRef<"form">, "className" | "style">) {
  return <form {...props} {...stylex.props(styles.form)} />;
}

function Body({ children }: LayoutSlotProps) {
  return <div {...stylex.props(styles.body)}>{children}</div>;
}

function Footer({ children }: LayoutSlotProps) {
  return <div {...stylex.props(styles.footer)}>{children}</div>;
}

function Notice({ notice }: { notice: NoticeContent | null }) {
  return (
    <div {...stylex.props(notice && styles.noticeShown)}>
      <LiveNotice notice={notice} />
    </div>
  );
}

function Actions({ children }: LayoutSlotProps) {
  return <div {...stylex.props(styles.actions)}>{children}</div>;
}

function Action({ children }: LayoutSlotProps) {
  return <div {...stylex.props(styles.action)}>{children}</div>;
}

function Footnote({ children }: LayoutSlotProps) {
  return <p {...stylex.props(styles.footnote)}>{children}</p>;
}

export const DialogLayout = {
  Root,
  Header,
  Title,
  CloseButton,
  Form,
  Body,
  Footer,
  Notice,
  Actions,
  Action,
  Footnote,
};

const styles = stylex.create({
  // 창 높이 안에서 본문만 스크롤하고 머리·발은 항상 보이게 한다.
  root: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minHeight: 0,
  },
  header: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    padding: "16px 16px 8px 24px",
  },
  title: {
    minWidth: 0,
    margin: 0,
    fontSize: "16px",
    fontWeight: 650,
    lineHeight: "24px",
  },
  closeButton: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    width: controls.buttonHeight,
    height: controls.buttonHeight,
    padding: 0,
    borderWidth: 0,
    borderRadius: radius.small,
    backgroundColor: {
      default: "transparent",
      ":hover:not(:disabled)": colors.neutralSurface,
    },
    color: {
      default: colors.textMuted,
      ":hover:not(:disabled)": colors.text,
      ":disabled": colors.disabledText,
    },
    cursor: {
      default: "pointer",
      ":disabled": "not-allowed",
    },
    outlineStyle: {
      default: "none",
      ":focus-visible": "solid",
    },
    outlineWidth: "2px",
    outlineOffset: "2px",
    outlineColor: colors.focusRing,
  },
  form: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minHeight: 0,
  },
  body: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    gap: "16px",
    minHeight: 0,
    padding: "12px 24px 24px",
    overflowY: "auto",
    overscrollBehavior: "contain",
  },
  // 알림이 있을 때만 버튼 줄 위 간격이 생기도록 gap을 두지 않는다
  footer: {
    display: "flex",
    flexShrink: 0,
    flexDirection: "column",
    paddingTop: "16px",
    paddingInline: "24px",
    paddingBottom: {
      default: "16px",
      [breakpoints.narrow]: "max(16px, env(safe-area-inset-bottom))",
    },
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: colors.border,
  },
  actions: {
    display: "flex",
    justifyContent: "flex-end",
    gap: "8px",
  },
  // 좁은 화면에서는 두 버튼이 폭을 반씩 나눈다
  action: {
    display: "flex",
    flexDirection: "column",
    flexGrow: {
      default: 0,
      [breakpoints.narrow]: 1,
    },
    flexBasis: {
      default: "auto",
      [breakpoints.narrow]: 0,
    },
  },
  noticeShown: {
    marginBottom: "12px",
  },
  footnote: {
    marginTop: "8px",
    marginBottom: 0,
    marginInline: 0,
    color: colors.textMuted,
    fontSize: controls.hintFontSize,
    lineHeight: "18px",
  },
});
