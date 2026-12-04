import type { StaffInput } from "@o2o/shared/contracts";
import type { FormEvent } from "react";

import { staffInputSchema } from "@o2o/shared/contracts";
import * as stylex from "@stylexjs/stylex";
import { useForm } from "@tanstack/react-form";
import { useId, useRef } from "react";
import { flushSync } from "react-dom";

import type { NoticeContent } from "@/shared/ui";

import { Button, Field, Input, LiveNotice, useSheetTitleId } from "@/shared/ui";

import { breakpoints } from "../../../shared/ui/breakpoints.stylex.ts";
import { colors, controls, radius } from "../../../shared/ui/theme.stylex.ts";

export type StaffFormProps = {
  title: string;
  closeLabel: string;
  defaultName: string;
  saving: boolean;
  notice: NoticeContent | null;
  onSave: (input: StaffInput, showNameError: (message: string) => void) => void;
  onClose: () => void;
};

/** 담당자 등록·수정 창의 본문. 칸은 이름 하나다. */
export function StaffForm({
  title,
  closeLabel,
  defaultName,
  saving,
  notice,
  onSave,
  onClose,
}: StaffFormProps) {
  const nameRef = useRef<HTMLInputElement>(null);
  const generatedTitleId = useId();
  const titleId = useSheetTitleId() ?? generatedTitleId;
  const form = useForm({
    defaultValues: { name: defaultName },
    validators: { onSubmit: staffInputSchema },
    // 확인 결과는 다듬은 값을 돌려주지 않아 다시 parse한다
    onSubmit: ({ value }) => onSave(staffInputSchema.parse(value), showNameError),
    onSubmitInvalid: () => nameRef.current?.focus(),
  });

  const showNameError = (message: string) => {
    // 오류 설명이 입력에 연결된 뒤 포커스를 옮기도록 동기로 그린다
    flushSync(() => {
      form.setFieldMeta("name", (meta) => ({
        ...meta,
        errorMap: { ...meta.errorMap, onSubmit: message },
      }));
    });
    nameRef.current?.focus();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    void form.handleSubmit();
  };

  const handleClose = () => {
    if (!saving) onClose();
  };

  return (
    <div {...stylex.props(styles.root)}>
      <div {...stylex.props(styles.header)}>
        <h2 id={titleId} {...stylex.props(styles.title)}>
          {title}
        </h2>
        <button
          type="button"
          aria-label={closeLabel}
          disabled={saving}
          onClick={handleClose}
          {...stylex.props(styles.closeButton)}
        >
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
      </div>

      <form
        noValidate
        aria-busy={saving || undefined}
        onSubmit={handleSubmit}
        {...stylex.props(styles.form)}
      >
        <div {...stylex.props(styles.body)}>
          {/* handleBlur를 두면 포커스만 옮겨도 제출 오류가 지워진다. 입력을 고칠 때만 지운다 */}
          <form.Field name="name">
            {(field) => (
              <Field
                label="이름"
                description="예약 폼과 예약 목록에 이 이름으로 보여요. 20자까지 쓸 수 있어요."
                error={firstError(field.state.meta.errors)}
                required
              >
                <Input
                  ref={nameRef}
                  name={field.name}
                  autoComplete="off"
                  placeholder="예: 김실장"
                  value={field.state.value}
                  readOnly={saving}
                  onChange={(event) => field.handleChange(event.target.value)}
                />
              </Field>
            )}
          </form.Field>
        </div>

        <div {...stylex.props(styles.footer)}>
          {/* 알림이 없을 때 빈 알림 영역이 버튼 줄 위 간격을 만들지 않게 한다 */}
          <div {...stylex.props(notice && styles.noticeShown)}>
            <LiveNotice notice={notice} />
          </div>
          <div {...stylex.props(styles.actions)}>
            <div {...stylex.props(styles.action)}>
              <Button variant="secondary" disabled={saving} onClick={handleClose}>
                닫기
              </Button>
            </div>
            <div {...stylex.props(styles.action)}>
              <Button type="submit" loading={saving}>
                {saving ? "저장 중" : "담당자 저장"}
              </Button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}

// 스키마 오류는 issue 객체, 서버 오류는 문자열
function firstError(errors: ReadonlyArray<string | { message: string } | undefined>) {
  const [error] = errors;
  return typeof error === "string" ? error : error?.message;
}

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
});
