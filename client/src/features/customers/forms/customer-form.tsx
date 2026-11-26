import type { CustomerInput } from "@o2o/shared/contracts";
import type { FormEvent } from "react";

import { customerInputSchema } from "@o2o/shared/contracts";
import * as stylex from "@stylexjs/stylex";
import { useForm } from "@tanstack/react-form";
import { useId, useRef } from "react";
import { flushSync } from "react-dom";

import { Button, Field, Input, useSheetTitleId } from "@/shared/ui";

import { breakpoints } from "../../../shared/ui/breakpoints.stylex.ts";
import { colors, controls, radius } from "../../../shared/ui/theme.stylex.ts";

export type CustomerFormValues = { name: string; phone: string };

export type CustomerFormProps = {
  title: string;
  closeLabel: string;
  submitLabel: string;
  defaultValues: CustomerFormValues;
  saving: boolean;
  onSave: (input: CustomerInput, showErrors: (errors: CustomerFieldErrors) => void) => void;
  onClose: () => void;
};

const fieldNames = ["name", "phone"] as const;

export type CustomerFieldErrors = Partial<Record<(typeof fieldNames)[number], string>>;

export function CustomerForm({
  title,
  closeLabel,
  submitLabel,
  defaultValues,
  saving,
  onSave,
  onClose,
}: CustomerFormProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const generatedTitleId = useId();
  const titleId = useSheetTitleId() ?? generatedTitleId;
  const form = useForm({
    defaultValues,
    validators: { onSubmit: customerInputSchema },
    // 확인 결과는 다듬은 값을 돌려주지 않아 다시 parse한다
    onSubmit: ({ value }) => onSave(customerInputSchema.parse(value), showErrors),
  });

  const showErrors = (errors: CustomerFieldErrors) => {
    // 오류 설명이 입력에 연결된 뒤 포커스를 옮기도록 동기로 그린다
    flushSync(() => {
      for (const name of fieldNames) {
        const message = errors[name];
        if (message === undefined) continue;
        form.setFieldMeta(name, (meta) => ({
          ...meta,
          errorMap: { ...meta.errorMap, onSubmit: message },
        }));
      }
    });
    const firstError = fieldNames.find((name) => errors[name] !== undefined);
    rootRef.current?.querySelector<HTMLInputElement>(`input[name="${firstError}"]`)?.focus();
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
    <div ref={rootRef} {...stylex.props(styles.root)}>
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
          <form.Field name="name">
            {(field) => (
              <Field label="이름" error={firstError(field.state.meta.errors)} required>
                <Input
                  name={field.name}
                  autoComplete="off"
                  placeholder="고객 이름 입력"
                  value={field.state.value}
                  readOnly={saving}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <form.Field name="phone">
            {(field) => (
              <Field
                label="전화번호"
                description="예약 안내에 사용할 연락처를 입력해주세요."
                error={firstError(field.state.meta.errors)}
                required
              >
                <Input
                  name={field.name}
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  placeholder="010-0000-0000"
                  value={field.state.value}
                  readOnly={saving}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <p {...stylex.props(styles.info)}>
            같은 전화번호가 이미 등록되어 있으면 저장할 때 알려드려요.
          </p>
        </div>

        <div {...stylex.props(styles.footer)}>
          <div {...stylex.props(styles.actions)}>
            <div {...stylex.props(styles.action)}>
              <Button variant="secondary" disabled={saving} onClick={handleClose}>
                취소
              </Button>
            </div>
            <div {...stylex.props(styles.action)}>
              <Button type="submit" loading={saving}>
                {saving ? "저장 중" : submitLabel}
              </Button>
            </div>
          </div>
          <p {...stylex.props(styles.footnote)}>저장한 고객 정보는 서버에 보관돼요.</p>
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
  info: {
    margin: 0,
    padding: "8px 12px",
    borderRadius: controls.radius,
    backgroundColor: colors.infoSurface,
    color: colors.text,
    fontSize: "12px",
    lineHeight: "18px",
  },
  footer: {
    display: "flex",
    flexShrink: 0,
    flexDirection: "column",
    gap: "8px",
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
  footnote: {
    margin: 0,
    color: colors.textMuted,
    fontSize: controls.hintFontSize,
    lineHeight: "18px",
  },
});
