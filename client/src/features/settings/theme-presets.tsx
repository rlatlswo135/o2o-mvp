import type { ThemeSetting } from "@o2o/shared/contracts";

import * as stylex from "@stylexjs/stylex";
import { useId } from "react";

import { a11yStyles, groupStyles } from "@/shared/ui/internal/control-styles.ts";

import { breakpoints } from "../../shared/ui/breakpoints.stylex.ts";
import { colors, controls } from "../../shared/ui/theme.stylex.ts";
import { themeClassName } from "./document-theme.ts";
import { accentNames, bgNames, isSameTheme, themePresets } from "./theme-choices.ts";

type ThemePresetsProps = {
  value: ThemeSetting;
  onChange: (theme: ThemeSetting) => void;
  disabled: boolean;
};

/** 추천 조합 타일. 지금 고른 한 쌍과 같은 조합이 없으면 어느 타일도 선택되지 않는다. */
export function ThemePresets({ value, onChange, disabled }: ThemePresetsProps) {
  const name = useId();

  return (
    <fieldset disabled={disabled} {...stylex.props(groupStyles.fieldset, styles.group)}>
      <legend {...stylex.props(styles.legend)}>추천 조합</legend>
      <p {...stylex.props(styles.description)}>
        바탕과 포인트를 어울리게 묶어 두었어요. 누르면 둘이 함께 바뀌어요.
      </p>
      <div {...stylex.props(styles.tiles)}>
        {themePresets.map(({ name: presetName, theme }) => {
          const checked = isSameTheme(theme, value);
          return (
            <label key={presetName} {...stylex.props(styles.tile, disabled && styles.tileDisabled)}>
              <input
                type="radio"
                name={name}
                checked={checked}
                onChange={() => onChange(theme)}
                {...stylex.props(a11yStyles.visuallyHidden, stylex.defaultMarker())}
              />
              <span {...stylex.props(styles.face, checked && styles.faceChecked)}>
                <MiniScreen theme={theme} />
                <span {...stylex.props(styles.caption, checked && styles.captionChecked)}>
                  <span {...stylex.props(styles.dot, checked && styles.dotChecked)} />
                  {presetName}
                  <span {...stylex.props(a11yStyles.visuallyHidden)}>
                    {` (${accentNames[theme.accent]} · ${bgNames[theme.base]})`}
                  </span>
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

// 그 조합의 실제 색 네 가지(바탕·패널·글자·포인트)를 그 조합의 테마 클래스로 그린다
function MiniScreen({ theme }: { theme: ThemeSetting }) {
  return (
    <span aria-hidden="true" className={`${themeClassName(theme)} ${miniClassName}`}>
      <span {...stylex.props(styles.side)}>
        <span {...stylex.props(styles.bar, styles.sideBar, styles.sideBarCurrent)} />
        <span {...stylex.props(styles.bar, styles.sideBar)} />
        <span {...stylex.props(styles.bar, styles.sideBar)} />
      </span>
      <span {...stylex.props(styles.main)}>
        <span {...stylex.props(styles.bar, styles.titleBar)} />
        <span {...stylex.props(styles.bar, styles.textBar)} />
        <span {...stylex.props(styles.bar, styles.buttonBar)} />
      </span>
    </span>
  );
}

const styles = stylex.create({
  group: {
    marginTop: "16px",
  },
  legend: {
    padding: 0,
    fontSize: "13px",
    fontWeight: 500,
    lineHeight: "20px",
  },
  description: {
    margin: 0,
    color: colors.textMuted,
    fontSize: "12px",
    lineHeight: "18px",
  },
  tiles: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(6, minmax(0, 1fr))",
      [breakpoints.narrow]: "repeat(3, minmax(0, 1fr))",
    },
    gap: "8px",
    marginTop: "8px",
  },
  tile: {
    display: "flex",
    minWidth: 0,
    cursor: "pointer",
  },
  tileDisabled: {
    cursor: "not-allowed",
    opacity: 0.5,
  },
  // 숨긴 라디오(marker)의 포커스를 바로 뒤 타일 전체에 그린다
  face: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minWidth: 0,
    overflow: "hidden",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: {
      default: colors.border,
      ":hover": colors.borderHover,
    },
    borderRadius: "4px",
    outlineStyle: {
      default: "none",
      [stylex.when.siblingBefore(":focus-visible")]: "solid",
    },
    outlineWidth: "2px",
    outlineOffset: "2px",
    outlineColor: colors.focusRing,
  },
  // 색만이 아니라 테두리·채운 표시·굵은 이름으로 선택을 읽는다
  faceChecked: {
    borderColor: {
      default: colors.text,
      ":hover": colors.text,
    },
    boxShadow: `0 0 0 1px ${colors.text}`,
  },
  mini: {
    display: "grid",
    gridTemplateColumns: "24px minmax(0, 1fr)",
    height: "64px",
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
    backgroundColor: colors.canvas,
  },
  side: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    paddingBlock: "8px",
    paddingInline: "4px",
    borderRightWidth: "1px",
    borderRightStyle: "solid",
    borderRightColor: colors.border,
  },
  main: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    padding: "8px",
    backgroundColor: colors.surface,
  },
  bar: {
    height: "4px",
    borderRadius: "2px",
  },
  sideBar: {
    backgroundColor: colors.border,
  },
  sideBarCurrent: {
    backgroundColor: colors.accent,
  },
  titleBar: {
    width: "40%",
    backgroundColor: colors.text,
  },
  textBar: {
    width: "80%",
    backgroundColor: colors.disabledText,
  },
  buttonBar: {
    alignSelf: "flex-end",
    width: "24px",
    height: "12px",
    marginTop: "auto",
    backgroundColor: colors.accent,
  },
  caption: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    minHeight: controls.buttonHeight,
    paddingInline: "8px",
    fontSize: "12px",
    whiteSpace: "nowrap",
  },
  captionChecked: {
    fontWeight: 650,
  },
  dot: {
    flexShrink: 0,
    width: "12px",
    height: "12px",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: colors.borderHover,
    borderRadius: "50%",
  },
  dotChecked: {
    borderWidth: "4px",
    borderColor: colors.text,
  },
});

const miniClassName = stylex.props(styles.mini).className ?? "";
