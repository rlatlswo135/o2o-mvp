import type { FormEvent, KeyboardEvent } from "react";

import { isSupportedDate, maxYear, minYear } from "@o2o/shared/contracts";
import { kst } from "@o2o/shared/date";
import * as stylex from "@stylexjs/stylex";
import { useId, useRef, useState } from "react";

import { Button, Input, Switch } from "@/shared/ui";

import { breakpoints } from "../../shared/ui/breakpoints.stylex.ts";
import { colors, controls, radius } from "../../shared/ui/theme.stylex.ts";
import { AlertIcon } from "./alert-icon.tsx";
import { formatBarDate, formatDay, formatMonthDay } from "./reservations.util.ts";

export type ReservationDateBarProps = {
  // 지금 조회 중인(확정된) 날짜(YYYY-MM-DD)
  date: string;
  today: string;
  includeCancelled: boolean;
  onChange: (date: string) => void;
  onIncludeCancelledChange: (include: boolean) => void;
};

// 입력·달력에서 바꾼 값은 초안이다. [조회]나 Enter로 확정할 때만 조회 날짜가 바뀐다.
type Draft = { value: string; error: string | null };

const incompleteMessage = "조회할 날짜를 연·월·일까지 모두 입력해주세요.";
const rangeMessage = `${minYear}~${maxYear}년 사이의 날짜만 조회할 수 있어요.`;

// 머리말과 표 사이의 조건 줄. 날짜는 [조회]로 확정하고 '취소 포함'은 누르는 즉시 적용한다
export function ReservationDateBar({
  date,
  today,
  includeCancelled,
  onChange,
  onIncludeCancelledChange,
}: ReservationDateBarProps) {
  const messageId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  // 포커스가 빠져도 지우지 않는다. 휴대폰에서 날짜를 고른 뒤 [조회]를 누르면 먼저 포커스가 빠진다
  const [draft, setDraft] = useState<Draft | null>(null);
  // 확정 날짜가 바뀌면(뒤로/앞으로·저장 후 이동) 초안을 버린다. 숨기기만 하면 원래 날짜로 돌아왔을 때 되살아난다
  const [draftDate, setDraftDate] = useState(date);
  if (draftDate !== date) {
    setDraftDate(date);
    setDraft(null);
  }
  const dirty = draft !== null && draft.value !== date;
  // 확정 날짜는 늘 올바른 날짜다. 만일 아니면 이동하지 않는다
  const current = kst.parseDate(date);
  const previous = current?.addDays(-1).date() ?? date;
  const next = current?.addDays(1).date() ?? date;

  const go = (target: string) => {
    setDraft(null);
    if (isSupportedDate(target) && target !== date) onChange(target);
  };

  const handleConfirm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // 같은 날짜를 다시 확정하면 조회하지 않는다
    if (!draft || draft.value === date) {
      setDraft(null);
      return;
    }
    // 덜 입력한 날짜는 브라우저가 빈 값으로 준다
    if (draft.value === "" || !isSupportedDate(draft.value)) {
      setDraft({ ...draft, error: draft.value === "" ? incompleteMessage : rangeMessage });
      inputRef.current?.focus();
      return;
    }
    setDraft(null);
    onChange(draft.value);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape" && draft) {
      event.preventDefault();
      setDraft(null);
    }
  };

  const hint = dirty && draft.error === null ? draftHint(draft.value, date) : null;

  return (
    <div role="search" aria-label="조회 조건" {...stylex.props(styles.root)}>
      {/* 폼 상자를 풀어 컨트롤이 조건 줄에 바로 놓이게 한다. 스위치는 날짜 확정과 묶이지 않게 폼 밖에 둔다 */}
      <form noValidate onSubmit={handleConfirm} {...stylex.props(styles.form)}>
        <div {...stylex.props(styles.nav)}>
          <DayButton
            direction="previous"
            label={`이전 날 (${formatMonthDay(previous)})`}
            unavailable={!isSupportedDate(previous)}
            onClick={() => go(previous)}
          />
          <div {...stylex.props(styles.input)}>
            <Input
              ref={inputRef}
              type="date"
              size="button"
              aria-label="조회 날짜"
              aria-describedby={draft?.error || hint ? messageId : undefined}
              invalid={draft?.error ? true : undefined}
              min={`${minYear}-01-01`}
              max={`${maxYear}-12-31`}
              value={draft?.value ?? date}
              onChange={(event) => setDraft({ value: event.target.value, error: null })}
              onKeyDown={handleKeyDown}
            />
          </div>
          <DayButton
            direction="next"
            label={`다음 날 (${formatMonthDay(next)})`}
            unavailable={!isSupportedDate(next)}
            onClick={() => go(next)}
          />
        </div>
        <div {...stylex.props(styles.actions)}>
          <Button variant="secondary" onClick={() => go(today)}>
            오늘
          </Button>
          {/* 초안이 없어도 비활성으로 만들지 않는다. 확정 직후 비활성이 되면 키보드 포커스를 잃는다 */}
          <Button type="submit" variant={dirty ? "primary" : "secondary"}>
            조회
          </Button>
        </div>
      </form>
      <div {...stylex.props(styles.filter)}>
        <Switch
          checked={includeCancelled}
          onChange={(event) => onIncludeCancelledChange(event.target.checked)}
        >
          <span {...stylex.props(styles.switchText)}>취소 포함</span>
        </Switch>
      </div>
      <span aria-hidden="true" {...stylex.props(styles.label)}>
        {formatBarDate(date)}
        {date === today && <span {...stylex.props(styles.today)}> · 오늘</span>}
      </span>
      {/* 입력 안에서 Enter로 확정하면 포커스가 움직이지 않아 오류는 alert로 읽힌다. 안내는 글자마다 바뀌어 live로 두지 않는다 */}
      {draft?.error ? (
        <p id={messageId} role="alert" {...stylex.props(styles.message, styles.error)}>
          <AlertIcon />
          {draft.error}
        </p>
      ) : (
        hint && (
          <p id={messageId} {...stylex.props(styles.message)}>
            {hint}
          </p>
        )
      )}
    </div>
  );
}

type DayButtonProps = {
  direction: "previous" | "next";
  label: string;
  // 지원 범위 밖 날짜. 누르면 아무것도 하지 않고, 포커스를 잃지 않게 disabled 대신 aria-disabled로 알린다
  unavailable: boolean;
  onClick: () => void;
};

// 공용 Button은 좌우 여백이 있어 정사각 아이콘 버튼을 여기서 그린다. 모양은 보조 버튼과 같다
function DayButton({ direction, label, unavailable, onClick }: DayButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={unavailable || undefined}
      onClick={onClick}
      {...stylex.props(styles.dayButton)}
    >
      <svg
        aria-hidden="true"
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={direction === "previous" ? "M10 3L5 8l5 5" : "M6 3l5 5-5 5"} />
      </svg>
    </button>
  );
}

// 휴대폰에는 Enter가 없어 안내에 Enter를 적지 않는다
function draftHint(value: string, date: string) {
  if (value === "") return "날짜를 끝까지 입력한 뒤 조회를 눌러주세요.";
  const day = isSupportedDate(value) ? kst.parseDate(value) : null;
  if (!day) return rangeMessage;
  return (
    <>
      조회를 눌러야{" "}
      <span {...stylex.props(styles.hintDate)}>{formatDay(day.ms, kst.parseDate(date)?.year)}</span>{" "}
      예약으로 바뀌어요.
    </>
  );
}

// 넓은 화면은 한 줄: ‹ 입력 › 오늘 조회 …… 취소 포함 확정 날짜.
// 좁은 화면은 세 줄: 확정 날짜 / ‹ 입력 › / 오늘 조회 …… 취소 포함. DOM 순서(탭 순서)는 바꾸지 않는다
const styles = stylex.create({
  root: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "8px",
    paddingBlock: "8px",
    paddingInline: {
      default: "24px",
      [breakpoints.compact]: "16px",
    },
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  form: {
    display: "contents",
  },
  nav: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    flexBasis: {
      default: "auto",
      [breakpoints.narrow]: "100%",
    },
    minWidth: 0,
  },
  actions: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
  },
  input: {
    width: {
      default: "152px",
      [breakpoints.narrow]: "auto",
    },
    flexGrow: {
      default: 0,
      [breakpoints.narrow]: 1,
    },
    flexShrink: {
      default: 0,
      [breakpoints.narrow]: 1,
    },
    flexBasis: {
      default: "auto",
      [breakpoints.narrow]: 0,
    },
    minWidth: 0,
  },
  dayButton: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    width: controls.buttonHeight,
    height: controls.buttonHeight,
    padding: 0,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: colors.border,
    borderRadius: radius.pill,
    backgroundColor: {
      default: colors.surface,
      ":hover": colors.neutralSurface,
    },
    color: colors.text,
    cursor: "pointer",
    outlineStyle: {
      default: "none",
      ":focus-visible": "solid",
    },
    outlineWidth: "2px",
    outlineOffset: "2px",
    outlineColor: colors.focusRing,
  },
  filter: {
    display: "flex",
    marginInlineStart: "auto",
  },
  // 공용 스위치 글자(16px)를 조건 줄 글자 크기에 맞춘다
  switchText: {
    fontSize: "13px",
    lineHeight: "20px",
  },
  // 포커스를 받지 않아 order로 위에 올려도 탭 순서와 어긋나지 않는다
  label: {
    order: {
      default: 0,
      [breakpoints.narrow]: -1,
    },
    flexBasis: {
      default: "auto",
      [breakpoints.narrow]: "100%",
    },
    // 스위치와 12px 띄운다(줄 간격 8px + 4px)
    marginInlineStart: {
      default: "4px",
      [breakpoints.narrow]: 0,
    },
    color: colors.text,
    fontSize: "13px",
    fontWeight: 650,
    lineHeight: "20px",
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  today: {
    color: colors.accentText,
  },
  // 컨트롤 줄 아래 한 줄
  message: {
    order: 1,
    flexBasis: "100%",
    margin: 0,
    color: colors.textMuted,
    fontSize: controls.hintFontSize,
    lineHeight: "18px",
  },
  hintDate: {
    color: colors.text,
    fontWeight: 650,
  },
  error: {
    display: "flex",
    alignItems: "flex-start",
    gap: "4px",
    color: colors.danger,
    fontWeight: 500,
  },
});
