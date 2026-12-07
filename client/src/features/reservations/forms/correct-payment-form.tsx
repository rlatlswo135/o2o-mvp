import type { PaymentCorrection, Reservation, ReservationPayment } from "@o2o/shared/contracts";
import type { FormEvent } from "react";

import { kst } from "@o2o/shared/date";
import * as stylex from "@stylexjs/stylex";
import { useForm, useStore } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import type { NoticeContent } from "@/shared/ui";

import {
  AmountInput,
  Button,
  Field,
  SegmentedControl,
  Skeleton,
  Textarea,
  toast,
} from "@/shared/ui";
import { colors, controls } from "@/shared/ui/theme.stylex.ts";

import type { CorrectionFormInput, CorrectionFormValues } from "../reservations.schema.ts";

import {
  correctPayment,
  reservationMutationKeys,
  reservationQueries,
} from "../reservations.api.ts";
import { correctionInputSchema, correctionMessages } from "../reservations.schema.ts";
import {
  correctedAmount,
  firstPaymentAmount,
  formatMoment,
  formatSignedWon,
  formatWon,
  paymentMethodLabels,
} from "../reservations.util.ts";
import { DialogLayout } from "./dialog-layout.tsx";
import { listNote } from "./reservation-notices.ts";
import { ReservationSummary } from "./reservation-summary.tsx";

export type CorrectPaymentFormProps = {
  // 완료된 예약(결제가 있다)
  reservation: Reservation & { payment: ReservationPayment };
  onFinish: () => void;
  onClose: () => void;
};

const directionOptions = [
  { value: "add", label: "더하기" },
  { value: "subtract", label: "빼기" },
];

export function CorrectPaymentForm({ reservation, onFinish, onClose }: CorrectPaymentFormProps) {
  const queryClient = useQueryClient();
  const dismissRef = useRef<HTMLButtonElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const [notice, setNotice] = useState<NoticeContent | null>(null);
  // 완료가 아니거나 없는 예약이면 더 정정할 수 없다
  const [stale, setStale] = useState(false);
  // 창을 연 시각. 그 전에 캐시에 있던 이력은 지금 금액·이력으로 쓰지 않는다
  const [openedAt] = useState(() => Date.now());
  // 마지막으로 확인한 지금 금액과 확인한 시각(열 때 받은 금액, 409·결과 불명 뒤 함께 다시 불러온 이력)
  const [confirmed, setConfirmed] = useState(() => ({
    amount: reservation.payment.amount,
    at: openedAt,
  }));
  // 다른 곳의 정정이 보이게 열 때마다 다시 불러온다
  const history = useQuery({
    ...reservationQueries.corrections(reservation.id),
    refetchOnMount: "always",
  });
  // 금액은 정정으로만 바뀌므로 이력의 마지막 정정 후 금액이 지금 금액이다(없으면 처음 기록한 금액).
  // 확인한 값보다 나중에 받은 이력만 따르고, 다시 불러오는 중·실패에도 더 오래된 값으로 돌아가지 않는다
  const historyAmount =
    history.data && history.dataUpdatedAt > confirmed.at ? amountOf(history.data) : null;
  const current = historyAmount ?? confirmed.amount;
  const historyFresh = history.data !== undefined && history.dataUpdatedAt >= openedAt;
  // 사용자가 보고 저장하기로 한 기준 금액. 그사이 지금 금액이 바뀌면 저장하지 않고 다시 확인시킨다
  const [seen, setSeen] = useState(reservation.payment.amount);
  // 결과를 모르는 저장 요청. 입력을 바꾸지 않고 다시 저장하면 기준·증감액·사유·시도 id를 그대로 다시 보내
  // 서버가 한 번만 반영한다. 창을 닫으면 사라진다
  const pending = useRef<{ values: CorrectionFormValues; request: CorrectionRequest } | null>(null);
  // isPending은 다음 렌더에야 바뀌어 그 전에 들어온 연속 제출을 막지 못한다
  const inFlight = useRef(false);
  const { mutate, isPending: saving } = useMutation({
    mutationKey: reservationMutationKeys.correctPayment(),
    mutationFn: (request: CorrectionRequest) =>
      correctPayment(queryClient, reservation.id, request),
  });

  // 함께 다시 불러온 이력이 있으면 그 금액, 없으면 서버가 확인한 금액을 확인 값으로 둔다
  const confirm = (fallback: number, reloaded: PaymentCorrection[] | null) => {
    const amount = reloaded ? amountOf(reloaded) : fallback;
    // 이미 받아 둔 이력보다 나중이 아니면 확인 값이 이력에 밀리지 않게 그 받은 시각으로 둔다
    const { queryKey } = reservationQueries.corrections(reservation.id);
    const receivedAt = queryClient.getQueryState(queryKey)?.dataUpdatedAt ?? 0;
    setConfirmed({ amount, at: Math.max(openedAt, receivedAt) });
    setSeen(amount);
    return amount;
  };

  function amountOf(corrections: ReadonlyArray<PaymentCorrection>) {
    return corrections[0]?.amountAfter ?? reservation.payment.amount;
  }

  const send = (request: CorrectionRequest, values: CorrectionFormValues, retry: boolean) => {
    inFlight.current = true;
    pending.current = null;
    setNotice(null);
    mutate(request, {
      onSettled: () => {
        inFlight.current = false;
      },
      onSuccess: (result) => {
        switch (result.kind) {
          case "corrected": {
            const amount = formatWon(result.reservation.payment?.amount ?? 0);
            onFinish();
            toast.success({
              title: "결제 금액을 정정했어요.",
              // 다시 보낸 시도는 앞서 반영됐을 수 있어 바뀐 폭 대신 확인한 지금 금액만 알린다
              description: retry
                ? `${reservation.customer.name} · 지금 ${amount}`
                : `${reservation.customer.name} · ${formatWon(request.expectedAmount)} → ${amount}`,
            });
            break;
          }
          case "amount_changed":
            // 입력은 남겨 확인한 금액으로 다시 저장할 수 있게 한다
            setNotice(
              amountChanged(
                confirm(
                  result.reservation.payment?.amount ?? request.expectedAmount,
                  result.history,
                ),
              ),
            );
            break;
          case "not_completed":
            setStale(true);
            setNotice({
              tone: "warning",
              title: "정정할 수 없는 예약이에요.",
              description: `완료된 예약만 정정할 수 있어요. ${listNote(result.refreshed)}`,
            });
            break;
          case "not_found":
            setStale(true);
            setNotice({
              tone: "warning",
              title: "더 이상 없는 예약이에요.",
              description: listNote(result.refreshed),
            });
            break;
          case "rejected":
            // 범위는 화면에서도 확인하므로 기준 금액 + 증감액이 서버 범위를 벗어난 경우다
            flushSync(() =>
              form.setFieldMeta("amount", (meta) => ({
                ...meta,
                errorMap: {
                  ...meta.errorMap,
                  onSubmit: correctionMessages.belowZero(request.expectedAmount),
                },
              })),
            );
            amountRef.current?.focus();
            break;
          case "unknown": {
            pending.current = { values, request };
            if (result.history) confirm(request.expectedAmount, result.history);
            const reloaded = result.refreshed && result.history !== null;
            setNotice({
              tone: "warning",
              title: "정정됐는지 확인하지 못했어요.",
              description: `${
                reloaded
                  ? "목록과 이력을 다시 불러왔어요. 금액과 이력을 확인하고, 반영되지 않았으면 다시 저장해주세요."
                  : "목록이나 이력을 다시 불러오지 못했어요. 이력에서 다시 시도로 확인하고, 반영되지 않았으면 다시 저장해주세요."
              } 입력을 그대로 두고 다시 저장하면 한 번만 반영돼요. 창을 닫으면 새 정정으로 저장되니 이력을 먼저 확인해주세요.`,
            });
            break;
          }
        }
      },
    });
  };

  const schema = correctionInputSchema(current);
  const form = useForm({
    defaultValues: { direction: "", amount: "", reason: "" },
    validators: { onSubmit: schema },
    // 확인 결과는 다듬은 값을 돌려주지 않아 다시 parse한다
    onSubmit: ({ value }) =>
      send(
        { ...schema.parse(value), expectedAmount: current, attemptId: crypto.randomUUID() },
        value,
        false,
      ),
    onSubmitInvalid: ({ formApi }) => {
      if (formApi.getFieldMeta("amount")?.errors.length) {
        // 방향을 안 골랐으면 방향부터 고르게 한다
        const direction = formApi.getFieldValue("direction");
        if (direction === "") {
          amountRef.current
            ?.closest("fieldset")
            ?.querySelector<HTMLInputElement>('input[type="radio"]')
            ?.focus();
        } else amountRef.current?.focus();
      } else reasonRef.current?.focus();
    },
  });

  const values = useStore(form.store, (state) => state.values);
  const after = correctedAmount(current, values);

  // 저장 버튼이 disabled가 되면 포커스를 잃으므로 돌아가기 버튼으로 옮긴다
  useEffect(() => {
    if (stale) dismissRef.current?.focus();
  }, [stale]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || stale || inFlight.current) return;
    // 결과를 모르는 요청을 입력 그대로 다시 저장하면 지금 금액으로 다시 확인하지 않고 처음 요청을 보낸다
    const retry = pending.current;
    if (retry && sameValues(retry.values, values)) {
      send(retry.request, retry.values, true);
      return;
    }
    // 기준 금액이 바뀌었으면 입력 확인보다 먼저 알린다. 바뀐 금액으로 입력을 다시 확인하게 한다
    if (current !== seen) {
      setSeen(current);
      setNotice(amountChanged(current));
      return;
    }
    void form.handleSubmit();
  };

  const handleClose = () => {
    if (!saving) onClose();
  };

  const method = paymentMethodLabels[reservation.payment.method];
  const year = kst(reservation.startAt).year;

  return (
    <DialogLayout.Root>
      <DialogLayout.Header>
        <DialogLayout.Title>결제 정정</DialogLayout.Title>
        <DialogLayout.CloseButton
          aria-label="결제 정정 닫기"
          disabled={saving}
          onClick={handleClose}
        />
      </DialogLayout.Header>
      <DialogLayout.Form noValidate aria-busy={saving || undefined} onSubmit={handleSubmit}>
        <DialogLayout.Body>
          <ReservationSummary reservation={reservation}>
            <hr {...stylex.props(styles.rule)} />
            <p {...stylex.props(styles.line, styles.total)}>
              <span>
                지금 결제 금액 <span {...stylex.props(styles.sub)}>· {method}</span>
              </span>
              <span {...stylex.props(styles.money)}>{formatWon(current)}</span>
            </p>
          </ReservationSummary>

          <fieldset {...stylex.props(styles.fieldset)} disabled={stale}>
            <legend {...stylex.props(styles.legend)}>증감액</legend>
            <form.Field name="amount">
              {(amountField) => {
                const error = firstError(amountField.state.meta.errors);
                return (
                  <>
                    <div {...stylex.props(styles.pair)}>
                      <form.Field name="direction">
                        {(field) => (
                          <div
                            {...stylex.props(
                              styles.track,
                              error !== undefined &&
                                field.state.value === "" &&
                                styles.invalidTrack,
                            )}
                          >
                            <SegmentedControl
                              legend="더하기 또는 빼기"
                              hideLegend
                              name={field.name}
                              options={directionOptions}
                              value={field.state.value}
                              disabled={saving || stale}
                              onChange={(event) => field.handleChange(event.target.value)}
                            />
                          </div>
                        )}
                      </form.Field>
                      <div {...stylex.props(styles.amount)}>
                        <AmountInput
                          ref={amountRef}
                          name={amountField.name}
                          aria-label="증감액"
                          inputMode="numeric"
                          placeholder="0"
                          required
                          invalid={error !== undefined}
                          aria-describedby={error ? errorId(reservation.id) : undefined}
                          value={amountField.state.value}
                          readOnly={saving}
                          onChange={(event) => amountField.handleChange(event.target.value)}
                        />
                      </div>
                    </div>
                    {error && (
                      <p
                        id={errorId(reservation.id)}
                        {...stylex.props(styles.message, styles.error)}
                      >
                        {error}
                      </p>
                    )}
                  </>
                );
              }}
            </form.Field>
            <p {...stylex.props(styles.message)}>더 받았으면 더하기, 덜 받았으면 빼기를 골라요.</p>
            <p {...stylex.props(styles.line)}>
              <span {...stylex.props(styles.sub)}>정정 후</span>
              <output aria-live="polite" {...stylex.props(styles.money)}>
                {formatWon(after)}
              </output>
            </p>
          </fieldset>

          <form.Field name="reason">
            {(field) => (
              <Field
                label="정정 사유"
                required
                description="왜 고치는지 남겨요. 이력에 그대로 보여요."
                error={firstError(field.state.meta.errors)}
              >
                <Textarea
                  ref={reasonRef}
                  name={field.name}
                  rows={2}
                  maxLength={200}
                  value={field.state.value}
                  readOnly={saving}
                  disabled={stale}
                  onChange={(event) => field.handleChange(event.target.value)}
                />
              </Field>
            )}
          </form.Field>

          <CorrectionHistory
            // 창을 연 뒤 받은 이력만 보인다. 다시 불러오다 실패하면 예전 목록 대신 실패를 알린다
            history={{
              isPending: history.isFetching && !historyFresh,
              isError: history.isError || (!historyFresh && !history.isFetching),
              data: historyFresh ? history.data : undefined,
              refetch: history.refetch,
            }}
            current={current}
            method={method}
            completedAt={
              reservation.completedAt === null ? null : formatMoment(reservation.completedAt, year)
            }
            year={year}
          />
        </DialogLayout.Body>
        <DialogLayout.Footer>
          <DialogLayout.Notice notice={notice} />
          <DialogLayout.Actions>
            <DialogLayout.Action>
              <Button ref={dismissRef} variant="secondary" disabled={saving} onClick={handleClose}>
                돌아가기
              </Button>
            </DialogLayout.Action>
            <DialogLayout.Action>
              <Button type="submit" loading={saving} disabled={stale}>
                {saving ? "정정하는 중" : "결제 정정"}
              </Button>
            </DialogLayout.Action>
          </DialogLayout.Actions>
          <DialogLayout.Footnote>
            정정은 지울 수 없고 이력으로 남아요. 결제 수단은 바꿀 수 없어요.
          </DialogLayout.Footnote>
        </DialogLayout.Footer>
      </DialogLayout.Form>
    </DialogLayout.Root>
  );
}

type CorrectionHistoryProps = {
  history: {
    isPending: boolean;
    isError: boolean;
    data: ReadonlyArray<PaymentCorrection> | undefined;
    refetch: () => unknown;
  };
  current: number;
  method: string;
  completedAt: string | null;
  year: number;
};

// 이력이 없어도, 불러오지 못해도 정정은 저장할 수 있다
function CorrectionHistory({
  history,
  current,
  method,
  completedAt,
  year,
}: CorrectionHistoryProps) {
  if (history.isPending) {
    return (
      <section {...stylex.props(styles.history)}>
        <h3 {...stylex.props(styles.historyTitle)}>정정 이력</h3>
        <Skeleton label="정정 이력을 불러오는 중이에요." rows={2} />
      </section>
    );
  }
  if (history.isError || !history.data) {
    return (
      <section {...stylex.props(styles.history)}>
        <h3 {...stylex.props(styles.historyTitle)}>정정 이력</h3>
        <p {...stylex.props(styles.line)}>
          <span {...stylex.props(styles.sub)}>정정 이력을 불러오지 못했어요.</span>
          <Button variant="secondary" size="small" onClick={() => void history.refetch()}>
            다시 시도
          </Button>
        </p>
      </section>
    );
  }

  const corrections = history.data;
  const first = firstPaymentAmount(current, corrections);
  return (
    <section {...stylex.props(styles.history)}>
      <h3 {...stylex.props(styles.historyTitle)}>
        {corrections.length === 0 ? "정정 이력" : `정정 이력 ${corrections.length}건`}
      </h3>
      {corrections.length === 0 ? (
        <p {...stylex.props(styles.sub)}>아직 정정한 적이 없어요.</p>
      ) : (
        <ol {...stylex.props(styles.entries)}>
          {corrections.map((item) => (
            <li key={item.id} {...stylex.props(styles.entry)}>
              <span {...stylex.props(styles.line)}>
                <span>
                  <span {...stylex.props(styles.delta)}>{formatSignedWon(item.delta)}</span>{" "}
                  <span {...stylex.props(styles.sub)}>→ 정정 후 {formatWon(item.amountAfter)}</span>
                </span>
                <span {...stylex.props(styles.sub, styles.nowrap)}>
                  {formatMoment(item.correctedAt, year)}
                </span>
              </span>
              <span {...stylex.props(styles.sub, styles.reason)}>사유: {item.reason}</span>
            </li>
          ))}
        </ol>
      )}
      <p {...stylex.props(styles.sub)}>
        처음 기록: {formatWon(first)} · {method}
        {completedAt && ` · ${completedAt}`}
      </p>
    </section>
  );
}

type CorrectionRequest = CorrectionFormInput & { expectedAmount: number; attemptId: string };

const sameValues = (a: CorrectionFormValues, b: CorrectionFormValues) =>
  a.direction === b.direction && a.amount === b.amount && a.reason === b.reason;

const errorId = (id: number) => `correct-payment-${id}-error`;

const amountChanged = (amount: number): NoticeContent => ({
  tone: "warning",
  title: "결제 금액이 바뀌었어요.",
  description: `다른 곳에서 먼저 정정해 지금은 ${formatWon(amount)}이에요. 금액과 이력을 확인하고 다시 저장해주세요.`,
});

const styles = stylex.create({
  rule: {
    marginBlock: "8px 4px",
    marginInline: 0,
    borderWidth: 0,
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: colors.border,
  },
  line: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    margin: 0,
    fontSize: "13px",
    lineHeight: "20px",
  },
  total: {
    fontWeight: 650,
  },
  money: {
    fontVariantNumeric: "tabular-nums",
    fontWeight: 650,
    whiteSpace: "nowrap",
  },
  sub: {
    margin: 0,
    color: colors.textMuted,
    fontSize: controls.hintFontSize,
    fontWeight: 400,
    lineHeight: "18px",
  },
  fieldset: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    minWidth: 0,
    margin: 0,
    padding: 0,
    borderWidth: 0,
  },
  legend: {
    padding: 0,
    marginBottom: "4px",
    color: colors.text,
    fontSize: controls.labelFontSize,
    fontWeight: 500,
    lineHeight: "20px",
  },
  // 방향 묶음은 줄지 않고 금액 칸이 남은 폭을 쓴다
  pair: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
  },
  track: {
    display: "inline-flex",
    flexShrink: 0,
    borderRadius: controls.radius,
  },
  // 공용 SegmentedControl에 오류 표시가 없어 묶음 테두리(1px) 위에 같은 모서리로 겹쳐 그린다
  invalidTrack: {
    outlineWidth: "1px",
    outlineStyle: "solid",
    outlineColor: colors.danger,
    outlineOffset: "-1px",
  },
  amount: {
    flexGrow: 1,
    minWidth: 0,
  },
  message: {
    margin: 0,
    color: colors.textMuted,
    fontSize: controls.hintFontSize,
    lineHeight: "18px",
  },
  error: {
    color: colors.danger,
    fontWeight: 500,
  },
  history: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  },
  historyTitle: {
    margin: 0,
    fontSize: "13px",
    fontWeight: 650,
    lineHeight: "20px",
  },
  entries: {
    display: "flex",
    flexDirection: "column",
    margin: 0,
    padding: 0,
    listStyle: "none",
  },
  entry: {
    display: "flex",
    flexDirection: "column",
    gap: "2px",
    paddingBlock: "8px",
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: colors.border,
  },
  delta: {
    fontVariantNumeric: "tabular-nums",
    fontWeight: 500,
  },
  reason: {
    overflowWrap: "anywhere",
  },
  nowrap: {
    whiteSpace: "nowrap",
  },
});

// 스키마 오류는 issue 객체, 서버 오류는 문자열
function firstError(errors: ReadonlyArray<string | { message: string } | undefined>) {
  const [error] = errors;
  return typeof error === "string" ? error : error?.message;
}
