import type { ThemeSetting } from "@o2o/shared/contracts";
import type { FocusEvent, KeyboardEvent, MouseEvent, ReactNode } from "react";

import * as stylex from "@stylexjs/stylex";
import { useEffect, useEffectEvent, useId, useRef } from "react";

import { a11yStyles } from "@/shared/ui/internal/control-styles.ts";

import { breakpoints } from "../../shared/ui/breakpoints.stylex.ts";
import {
  accentThemes,
  bgThemes,
  colors,
  controls,
  radius,
  shadows,
} from "../../shared/ui/theme.stylex.ts";

type ThemePickerProps<Id extends string> = {
  label: string;
  description: string;
  options: ReadonlyArray<{ id: Id; name: string }>;
  value: Id;
  onChange: (id: Id) => void;
  swatch: (id: Id) => ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  disabled: boolean;
};

/**
 * 설정 줄 하나: 이름·설명 + 그 자리에 뜨는 색 목록. 네이티브 select는 항목에 견본을 못 그려 버튼 + 라디오 목록이다.
 * 여러 색을 이어서 눌러 보도록 골라도 닫지 않는다. 바깥 누르기·Esc·Tab 이탈로 닫는다.
 */
export function ThemePicker<Id extends string>({
  label,
  description,
  options,
  value,
  onChange,
  swatch,
  open,
  onOpenChange,
  disabled,
}: ThemePickerProps<Id>) {
  const labelId = useId();
  const valueId = useId();
  const groupName = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // 키보드로 열었을 때만 선택된 항목으로 포커스를 옮긴다
  const focusSelected = useRef(false);

  const closeOnOutside = useEffectEvent((event: PointerEvent) => {
    if (!wrapRef.current?.contains(event.target as Node)) onOpenChange(false);
  });

  useEffect(() => {
    if (!open) return;
    document.addEventListener("pointerdown", closeOnOutside);
    return () => document.removeEventListener("pointerdown", closeOnOutside);
  }, [open]);

  const handleToggle = (event: MouseEvent) => {
    focusSelected.current = !open && event.detail === 0;
    onOpenChange(!open);
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (!open || event.key !== "Escape") return;
    event.preventDefault();
    onOpenChange(false);
    buttonRef.current?.focus();
  };

  const handleBlur = (event: FocusEvent) => {
    if (open && !wrapRef.current?.contains(event.relatedTarget)) onOpenChange(false);
  };

  const current = options.find((option) => option.id === value);

  return (
    <div {...stylex.props(styles.row)}>
      <div {...stylex.props(styles.label)}>
        <span id={labelId} {...stylex.props(styles.name)}>
          {label}
        </span>
        <span {...stylex.props(styles.description)}>{description}</span>
      </div>
      <div
        ref={wrapRef}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        {...stylex.props(styles.wrap)}
      >
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={open}
          aria-labelledby={`${labelId} ${valueId}`}
          disabled={disabled}
          onClick={handleToggle}
          {...stylex.props(styles.button, disabled && styles.buttonDisabled)}
        >
          {swatch(value)}
          <span id={valueId}>{current?.name}</span>
          <Chevron />
        </button>
        {open && (
          <fieldset
            role="radiogroup"
            aria-labelledby={labelId}
            // 항목(label)은 포커스를 받지 않아, 누를 때 포커스가 바깥 묶음으로 빠지며
            // Tab 이탈처럼 목록이 닫힌다. 누름의 포커스 이동만 막고 클릭(고르기)은 그대로 둔다
            onMouseDown={(event) => event.preventDefault()}
            {...stylex.props(styles.list)}
          >
            {options.map((option) => {
              const checked = option.id === value;
              return (
                <label key={option.id} {...stylex.props(styles.option)}>
                  <input
                    ref={checked ? focusOnOpen : undefined}
                    type="radio"
                    name={groupName}
                    checked={checked}
                    onChange={() => onChange(option.id)}
                    {...stylex.props(a11yStyles.visuallyHidden, stylex.defaultMarker())}
                  />
                  <span {...stylex.props(styles.item)}>
                    {swatch(option.id)}
                    <span {...stylex.props(checked && styles.itemNameChecked)}>{option.name}</span>
                    {checked && <Check />}
                  </span>
                </label>
              );
            })}
          </fieldset>
        )}
      </div>
    </div>
  );

  function focusOnOpen(input: HTMLInputElement | null) {
    if (!input || !focusSelected.current) return;
    focusSelected.current = false;
    input.focus();
  }
}

export function AccentSwatch({ id }: { id: ThemeSetting["accent"] }) {
  return (
    <span
      aria-hidden="true"
      {...stylex.props(accentThemes[id], styles.swatch, styles.accentSwatch)}
    />
  );
}

// 세 바탕이 모두 밝아 한 색으로는 구분이 안 되어 페이지 바탕 40% / 패널 60%로 나눠 그린다
export function BgSwatch({ id }: { id: ThemeSetting["base"] }) {
  return (
    <span aria-hidden="true" {...stylex.props(bgThemes[id].colors, styles.swatch, styles.bgSwatch)}>
      <span {...stylex.props(styles.bgSwatchPanel)} />
    </span>
  );
}

function Chevron() {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      {...stylex.props(styles.chevron)}
    >
      <path d="M4 6l4 4 4-4" />
    </svg>
  );
}

function Check() {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      {...stylex.props(styles.check)}
    >
      <path d="M3.5 8.5l3 3 6-7" />
    </svg>
  );
}

const styles = stylex.create({
  row: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px 24px",
    paddingBlock: "16px",
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  label: {
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
  },
  name: {
    fontSize: "13px",
    fontWeight: 500,
    lineHeight: "20px",
  },
  description: {
    color: colors.textMuted,
    fontSize: "12px",
    lineHeight: "18px",
  },
  // 본문에 overflow가 없어 목록을 absolute로 띄워도 잘리지 않는다
  wrap: {
    position: "relative",
    flexShrink: 0,
  },
  button: {
    display: "inline-flex",
    alignItems: "center",
    gap: "8px",
    minWidth: {
      default: "144px",
      [breakpoints.narrow]: "128px",
    },
    minHeight: controls.buttonHeight,
    margin: 0,
    paddingInline: "8px",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: colors.borderHover,
    borderRadius: controls.radius,
    backgroundColor: {
      default: colors.surface,
      ":hover": colors.neutralSurface,
    },
    color: colors.text,
    fontFamily: "inherit",
    fontSize: "13px",
    fontWeight: 500,
    cursor: "pointer",
    outlineStyle: {
      default: "none",
      ":focus-visible": "solid",
    },
    outlineWidth: "2px",
    outlineOffset: "2px",
    outlineColor: colors.focusRing,
  },
  buttonDisabled: {
    cursor: "not-allowed",
    opacity: 0.5,
  },
  chevron: {
    flexShrink: 0,
    marginInlineStart: "auto",
    color: colors.textMuted,
  },
  list: {
    position: "absolute",
    top: "calc(100% + 4px)",
    right: 0,
    zIndex: 5,
    width: "208px",
    margin: 0,
    padding: "4px",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: colors.border,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    boxShadow: shadows.sheet,
  },
  option: {
    display: "flex",
    cursor: "pointer",
  },
  // 숨긴 라디오(marker)의 포커스를 바로 뒤 항목 전체에 그린다
  item: {
    display: "flex",
    flexGrow: 1,
    alignItems: "center",
    gap: "8px",
    minHeight: {
      default: "32px",
      [breakpoints.compact]: "44px",
    },
    paddingInline: "8px",
    borderRadius: radius.small,
    backgroundColor: {
      default: "transparent",
      ":hover": colors.neutralSurface,
    },
    fontSize: "13px",
    outlineStyle: {
      default: "none",
      [stylex.when.siblingBefore(":focus-visible")]: "solid",
    },
    outlineWidth: "2px",
    outlineOffset: "-2px",
    outlineColor: colors.focusRing,
  },
  itemNameChecked: {
    fontWeight: 650,
  },
  check: {
    flexShrink: 0,
    marginInlineStart: "auto",
  },
  swatch: {
    position: "relative",
    display: "inline-flex",
    flexShrink: 0,
    width: "16px",
    height: "16px",
    overflow: "hidden",
    borderRadius: radius.small,
  },
  accentSwatch: {
    backgroundColor: colors.accent,
  },
  bgSwatch: {
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: colors.borderHover,
    backgroundColor: colors.canvas,
  },
  bgSwatchPanel: {
    position: "absolute",
    inset: "0 0 0 40%",
    borderLeftWidth: "1px",
    borderLeftStyle: "solid",
    borderLeftColor: colors.border,
    backgroundColor: colors.surface,
  },
});
