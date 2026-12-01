import type { ComponentPropsWithRef } from "react";

import * as stylex from "@stylexjs/stylex";

import { breakpoints } from "../breakpoints.stylex.js";
import { joinIds, useFieldControl } from "../field/field.js";
import { controlStyles } from "../internal/control-styles.js";
import { colors, controls } from "../theme.stylex.js";

export type SelectProps = Omit<
  ComponentPropsWithRef<"select">,
  "className" | "style" | "multiple" | "size"
> & {
  /** Field 밖에서 오류 상태를 직접 지정한다. Field 안에서는 Field의 error가 기본값이다. */
  invalid?: boolean | undefined;
  /** button·small은 버튼 옆에 둘 때 쓴다(button은 기본 버튼, small은 작은 버튼과 같은 높이). */
  size?: "medium" | "button" | "small" | undefined;
};

/** 네이티브 단일 select. 옵션은 option 요소로 전달한다. */
export function Select({
  id,
  invalid,
  required,
  disabled = false,
  size = "medium",
  "aria-describedby": describedBy,
  children,
  ...props
}: SelectProps) {
  const field = useFieldControl();
  const isInvalid = invalid ?? field?.invalid ?? false;

  return (
    <div {...stylex.props(styles.wrapper)}>
      <select
        {...props}
        id={field?.id ?? id}
        required={required ?? field?.required}
        disabled={disabled}
        aria-invalid={isInvalid || undefined}
        aria-describedby={joinIds(field?.describedBy, describedBy)}
        {...stylex.props(
          controlStyles.base,
          styles.select,
          size !== "medium" && styles.dense,
          size === "button" && styles.button,
          size === "small" && styles.small,
          isInvalid && controlStyles.invalid,
          disabled && controlStyles.disabled,
        )}
      >
        {children}
      </select>
      <span
        aria-hidden="true"
        {...stylex.props(styles.chevron, disabled && styles.chevronDisabled)}
      />
    </div>
  );
}

const styles = stylex.create({
  wrapper: {
    position: "relative",
    width: "100%",
  },
  select: {
    appearance: "none",
    paddingRight: `calc(${controls.paddingX} + 20px)`,
    cursor: "pointer",
  },
  // 터치 화면에서는 16px 미만이면 iOS가 선택 시 화면을 확대한다
  dense: {
    paddingLeft: "8px",
    fontSize: {
      default: "13px",
      [breakpoints.compact]: controls.fontSize,
    },
  },
  button: {
    minHeight: controls.buttonHeight,
  },
  small: {
    minHeight: controls.buttonHeightSmall,
  },
  // 네이티브 화살표 대신 같은 위치에 그리는 꺾쇠. 클릭은 select로 통과시킨다.
  chevron: {
    position: "absolute",
    top: "50%",
    right: controls.paddingX,
    width: "8px",
    height: "8px",
    borderRightWidth: "2px",
    borderBottomWidth: "2px",
    borderRightStyle: "solid",
    borderBottomStyle: "solid",
    borderColor: colors.text,
    transform: "translateY(-70%) rotate(45deg)",
    pointerEvents: "none",
  },
  chevronDisabled: {
    borderColor: colors.disabledText,
  },
});
