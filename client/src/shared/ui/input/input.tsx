import type { ComponentPropsWithRef } from "react";

import * as stylex from "@stylexjs/stylex";

import { joinIds, useFieldControl } from "../field/field.js";
import { colors, controls } from "../theme.stylex.js";

export type InputProps = Omit<ComponentPropsWithRef<"input">, "className" | "style"> & {
  /** Field 밖에서 오류 상태를 직접 지정한다. Field 안에서는 Field의 error가 기본값이다. */
  invalid?: boolean | undefined;
};

export function Input({
  id,
  invalid,
  required,
  disabled = false,
  "aria-describedby": describedBy,
  ...props
}: InputProps) {
  const field = useFieldControl();
  const isInvalid = invalid ?? field?.invalid ?? false;

  return (
    <input
      {...props}
      id={field?.id ?? id}
      required={required ?? field?.required}
      disabled={disabled}
      aria-invalid={isInvalid || undefined}
      aria-describedby={joinIds(field?.describedBy, describedBy)}
      {...stylex.props(styles.base, isInvalid && styles.invalid, disabled && styles.disabled)}
    />
  );
}

const styles = stylex.create({
  base: {
    width: "100%",
    minHeight: controls.height,
    paddingInline: controls.paddingX,
    borderWidth: "1px",
    borderStyle: "solid",
    borderRadius: controls.radius,
    borderColor: colors.borderHover,
    backgroundColor: {
      default: colors.surface,
      ":read-only": colors.neutralSurface,
    },
    color: {
      default: colors.text,
      ":read-only": colors.textMuted,
    },
    fontFamily: "inherit",
    fontSize: controls.fontSize,
    outlineStyle: {
      default: "none",
      ":focus-visible": "solid",
    },
    outlineWidth: "2px",
    outlineOffset: "2px",
    outlineColor: colors.focusRing,
    "::placeholder": {
      color: colors.disabledText,
    },
  },
  // 색만이 아니라 두께로도 구분한다(1px 경계 + 안쪽 1px)
  invalid: {
    borderColor: colors.danger,
    boxShadow: `inset 0 0 0 1px ${colors.danger}`,
  },
  disabled: {
    borderColor: colors.disabledSurface,
    backgroundColor: colors.disabledSurface,
    color: colors.disabledText,
    cursor: "not-allowed",
  },
});
