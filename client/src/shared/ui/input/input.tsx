import type { ComponentPropsWithRef } from "react";

import * as stylex from "@stylexjs/stylex";

import { breakpoints } from "../breakpoints.stylex.js";
import { joinIds, useFieldControl } from "../field/field.js";
import { controlStyles } from "../internal/control-styles.js";
import { colors, controls } from "../theme.stylex.js";

export type InputProps = Omit<ComponentPropsWithRef<"input">, "className" | "style" | "size"> & {
  /** Field 밖에서 오류 상태를 직접 지정한다. Field 안에서는 Field의 error가 기본값이다. */
  invalid?: boolean | undefined;
  /** button은 조건 줄처럼 버튼 옆에 둘 때 쓴다(기본 버튼과 같은 높이). */
  size?: "medium" | "button" | undefined;
};

export function Input({
  id,
  invalid,
  required,
  disabled = false,
  size = "medium",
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
      {...stylex.props(
        styles.base,
        size === "button" && styles.button,
        isInvalid && controlStyles.invalid,
        disabled && controlStyles.disabled,
      )}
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
    // Firefox·Safari의 자리 표시 기본 투명도를 없애 계산한 대비 그대로 보이게
    "::placeholder": {
      color: colors.textMuted,
      opacity: 1,
    },
  },
  // 터치 화면에서는 16px 미만이면 iOS가 입력 시 화면을 확대한다
  button: {
    minHeight: controls.buttonHeight,
    fontSize: {
      default: "13px",
      [breakpoints.compact]: controls.fontSize,
    },
  },
});
