import type { FormEvent } from "react";

import * as stylex from "@stylexjs/stylex";
import { useForm } from "@tanstack/react-form";
import { useId, useRef } from "react";
import { flushSync } from "react-dom";

import type { NoticeContent } from "@/shared/ui";

import { AmountInput, Button, Field, Input, LiveNotice, useSheetTitleId } from "@/shared/ui";

import type { TreatmentFieldErrors } from "../treatments.api.ts";
import type { TreatmentInput } from "../treatments.schema.ts";

import { breakpoints } from "../../../shared/ui/breakpoints.stylex.ts";
import { colors, controls, radius } from "../../../shared/ui/theme.stylex.ts";
import { treatmentFieldNames } from "../treatments.api.ts";
import { treatmentInputSchema } from "../treatments.schema.ts";

export type TreatmentFormValues = { name: string; duration: string; price: string };

export type TreatmentFormProps = {
  title: string;
  closeLabel: string;
  submitLabel: string;
  defaultValues: TreatmentFormValues;
  saving: boolean;
  notice: NoticeContent | null;
  onSave: (input: TreatmentInput, showErrors: (errors: TreatmentFieldErrors) => void) => void;
  onClose: () => void;
};

export function TreatmentForm({
  title,
  closeLabel,
  submitLabel,
  defaultValues,
  saving,
  notice,
  onSave,
  onClose,
}: TreatmentFormProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const generatedTitleId = useId();
  const titleId = useSheetTitleId() ?? generatedTitleId;
  const form = useForm({
    defaultValues,
    validators: { onSubmit: treatmentInputSchema },
    // 확인 결과는 다듬은 값을 돌려주지 않아 다시 parse한다
    onSubmit: ({ value }) => onSave(treatmentInputSchema.parse(value), showErrors),
    onSubmitInvalid: ({ formApi }) => {
      focusField(treatmentFieldNames.find((name) => formApi.getFieldMeta(name)?.errors.length));
    },
  });

  const focusField = (name: string | undefined) => {
    rootRef.current?.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.focus();
  };

  const showErrors = (errors: TreatmentFieldErrors) => {
    // 오류 설명이 입력에 연결된 뒤 포커스를 옮기도록 동기로 그린다
    flushSync(() => {
      for (const name of treatmentFieldNames) {
        const message = errors[name];
        if (message === undefined) continue;
        form.setFieldMeta(name, (meta) => ({
          ...meta,
          errorMap: { ...meta.errorMap, onSubmit: message },
        }));
      }
    });
    focusField(treatmentFieldNames.find((name) => errors[name] !== undefined));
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
          {/* handleBlur를 두면 포커스만 옮겨도 제출 오류가 지워진다. 입력을 고칠 때만 지운다 */}
          <form.Field name="name">
            {(field) => (
              <Field label="시술명" error={firstError(field.state.meta.errors)} required>
                <Input
                  name={field.name}
                  autoComplete="off"
                  placeholder="예: 젤 원컬러"
                  value={field.state.value}
                  readOnly={saving}
                  onChange={(event) => field.handleChange(event.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <form.Field name="duration">
            {(field) => (
              <Field
                label="소요시간"
                description="분 단위 정수로 입력해주세요."
                error={firstError(field.state.meta.errors)}
                required
              >
                <AmountInput
                  name={field.name}
                  unit="분"
                  inputMode="numeric"
                  placeholder="60"
                  value={field.state.value}
                  readOnly={saving}
                  onChange={(event) => field.handleChange(event.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <form.Field name="price">
            {(field) => (
              <Field
                label="가격"
                description="원 단위로 입력해주세요. 무료 시술은 0을 입력해요."
                error={firstError(field.state.meta.errors)}
                required
              >
                <AmountInput
                  name={field.name}
                  inputMode="numeric"
                  placeholder="0"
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
                취소
              </Button>
            </div>
            <div {...stylex.props(styles.action)}>
              <Button type="submit" loading={saving}>
                {saving ? "저장 중" : submitLabel}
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
