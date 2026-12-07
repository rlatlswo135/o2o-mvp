import type { Reservation } from "@o2o/shared/contracts";
import type { FormEvent } from "react";

import * as stylex from "@stylexjs/stylex";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import type { NoticeContent } from "@/shared/ui";

import { AmountInput, Button, Field, SegmentedControl, toast } from "@/shared/ui";
import { colors, controls } from "@/shared/ui/theme.stylex.ts";

import type { PaymentFormInput } from "../reservations.schema.ts";

import { treatmentQueries } from "../../treatments/treatments.api.ts";
import { recordPayment, reservationMutationKeys } from "../reservations.api.ts";
import { paymentInputSchema } from "../reservations.schema.ts";
import { formatWon, paymentMethodLabels, prefillAmount } from "../reservations.util.ts";
import { DialogLayout } from "./dialog-layout.tsx";
import { alreadyCancelledDescription, completedPayment, listNote } from "./reservation-notices.ts";
import { ReservationSummary } from "./reservation-summary.tsx";

export type RecordPaymentFormProps = {
  reservation: Reservation;
  onFinish: (reservation: Reservation) => void;
  onClose: () => void;
};

const methodOptions = Object.entries(paymentMethodLabels).map(([value, label]) => ({
  value,
  label,
}));

// 기록됐을 수도 있어 '그대로'라고 단정하지 않는다. 다시 보내도 서버가 이미 완료면 거절한다.
// 목록을 다시 불러오지 못했으면 불러왔다고 말하지 않는다
const recordUnknown = (refreshed: boolean): NoticeContent => ({
  tone: "warning",
  title: "결제가 기록됐는지 확인하지 못했어요.",
  description: refreshed
    ? "서버에 기록됐을 수도 있어요. 목록을 다시 불러왔어요. 다시 시도해도 결제는 한 번만 기록돼요."
    : "서버에 기록됐을 수도 있어요. 목록을 다시 불러오지 못했으니 목록에서 확인한 뒤 다시 시도해주세요. 다시 시도해도 결제는 한 번만 기록돼요.",
});

export function RecordPaymentForm({ reservation, onFinish, onClose }: RecordPaymentFormProps) {
  const queryClient = useQueryClient();
  const dismissRef = useRef<HTMLButtonElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const methodRef = useRef<HTMLDivElement>(null);
  const [notice, setNotice] = useState<NoticeContent | null>(null);
  // 먼저 완료·취소됐거나 없는 예약이면 더 기록할 수 없다
  const [stale, setStale] = useState(false);
  // 창을 여는 순간 받아 둔 시술 목록으로만 채운다. 열린 뒤 목록이 도착해도 입력을 덮지 않는다
  const [prefill] = useState(() => {
    const { queryKey } = treatmentQueries.list();
    const ready = queryClient.getQueryState(queryKey)?.status === "success";
    return prefillAmount(
      reservation.treatments,
      ready ? queryClient.getQueryData(queryKey) : undefined,
    );
  });
  // isPending은 다음 렌더에야 바뀌어 그 전에 들어온 연속 제출을 막지 못한다
  const inFlight = useRef(false);
  const { mutate, isPending: saving } = useMutation({
    mutationKey: reservationMutationKeys.recordPayment(),
    mutationFn: (input: PaymentFormInput) => recordPayment(queryClient, reservation.id, input),
  });

  const focusFirstError = (amountFailed: boolean) => {
    if (amountFailed) amountRef.current?.focus();
    else methodRef.current?.querySelector<HTMLInputElement>("input")?.focus();
  };

  const handleRecord = (input: PaymentFormInput) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setNotice(null);
    mutate(input, {
      onSettled: () => {
        inFlight.current = false;
      },
      onSuccess: (result) => {
        switch (result.kind) {
          case "recorded":
            onFinish(result.reservation);
            toast.success({
              title: "결제를 기록했어요.",
              description: `${reservation.customer.name} · ${formatWon(input.amount)} · ${paymentMethodLabels[input.method]}. 예약이 완료됐어요.`,
            });
            break;
          case "closed":
            setStale(true);
            setNotice(
              result.reservation.cancelledAt === null
                ? {
                    tone: "warning",
                    title: "이미 완료된 예약이에요.",
                    description: `${completedPayment(result.reservation)} 먼저 기록됐어요. ${listNote(result.refreshed)}`,
                  }
                : {
                    tone: "warning",
                    title: "이미 취소된 예약이에요.",
                    description: alreadyCancelledDescription(result.reservation),
                  },
            );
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
            // 금액·수단만 보내고 수단은 고른 값이라 금액 칸에 알린다
            flushSync(() =>
              form.setFieldMeta("amount", (meta) => ({
                ...meta,
                errorMap: { ...meta.errorMap, onSubmit: "받은 금액을 다시 확인해주세요." },
              })),
            );
            amountRef.current?.focus();
            break;
          case "unknown":
            setNotice(recordUnknown(result.refreshed));
            break;
        }
      },
    });
  };

  const form = useForm({
    defaultValues: { amount: prefill === null ? "" : String(prefill), method: "" },
    validators: { onSubmit: paymentInputSchema },
    // 확인 결과는 다듬은 값을 돌려주지 않아 다시 parse한다
    onSubmit: ({ value }) => handleRecord(paymentInputSchema.parse(value)),
    onSubmitInvalid: ({ formApi }) =>
      focusFirstError(Boolean(formApi.getFieldMeta("amount")?.errors.length)),
  });

  // 시트가 금액 칸에 포커스를 둔 뒤 채운 값을 골라 두어 바로 치면 덮어쓴다
  useEffect(() => {
    amountRef.current?.select();
  }, []);

  // 저장 버튼이 disabled가 되면 포커스를 잃으므로 돌아가기 버튼으로 옮긴다
  useEffect(() => {
    if (stale) dismissRef.current?.focus();
  }, [stale]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || stale) return;
    void form.handleSubmit();
  };

  const handleClose = () => {
    if (!saving) onClose();
  };

  return (
    <DialogLayout.Root>
      <DialogLayout.Header>
        <DialogLayout.Title>결제 기록</DialogLayout.Title>
        <DialogLayout.CloseButton
          aria-label="결제 기록 닫기"
          disabled={saving}
          onClick={handleClose}
        />
      </DialogLayout.Header>
      <DialogLayout.Form noValidate aria-busy={saving || undefined} onSubmit={handleSubmit}>
        <DialogLayout.Body>
          <ReservationSummary reservation={reservation} />

          <form.Field name="amount">
            {(field) => (
              <Field
                label="받은 금액"
                required
                description={
                  prefill === null
                    ? "시술 가격을 확인하지 못해 비워 뒀어요. 받은 금액을 직접 입력해주세요."
                    : `시술 가격 합계 ${formatWon(prefill)}을 채워 뒀어요. 깎아 줬으면 실제 받은 금액으로 고쳐주세요.`
                }
                error={firstError(field.state.meta.errors)}
              >
                <AmountInput
                  ref={amountRef}
                  name={field.name}
                  inputMode="numeric"
                  placeholder="0"
                  value={field.state.value}
                  readOnly={saving}
                  disabled={stale}
                  onChange={(event) => field.handleChange(event.target.value)}
                />
              </Field>
            )}
          </form.Field>

          <form.Field name="method">
            {(field) => {
              const error = firstError(field.state.meta.errors);
              return (
                <div {...stylex.props(styles.group)}>
                  {/* 공용 SegmentedControl에 오류 표시가 없어 감싼 곳에서 묶음 테두리를 오류색으로 덮는다.
                      legend까지 감싸지 않게 legend는 보조기기용으로만 두고 같은 모양의 제목을 따로 보인다 */}
                  <span aria-hidden="true" {...stylex.props(styles.label)}>
                    결제 수단
                  </span>
                  <div
                    ref={methodRef}
                    {...stylex.props(styles.track, error !== undefined && styles.invalidTrack)}
                  >
                    <SegmentedControl
                      legend="결제 수단"
                      hideLegend
                      name={field.name}
                      options={methodOptions}
                      value={field.state.value}
                      disabled={saving || stale}
                      onChange={(event) => field.handleChange(event.target.value)}
                    />
                  </div>
                  {error ? (
                    <p {...stylex.props(styles.message, styles.error)}>{error}</p>
                  ) : (
                    <p {...stylex.props(styles.message)}>기록한 뒤에는 수단을 바꿀 수 없어요.</p>
                  )}
                </div>
              );
            }}
          </form.Field>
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
                {saving ? "기록하는 중" : "결제 기록"}
              </Button>
            </DialogLayout.Action>
          </DialogLayout.Actions>
          <DialogLayout.Footnote>
            결제를 기록하면 예약이 완료돼요. 완료된 예약은 수정·취소할 수 없고, 금액은 결제 정정으로
            고쳐요.
          </DialogLayout.Footnote>
        </DialogLayout.Footer>
      </DialogLayout.Form>
    </DialogLayout.Root>
  );
}

// Field와 같은 간격·문구 모양. 묶음은 legend가 이름이라 Field(label)로 감싸지 않는다
const styles = stylex.create({
  group: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    minWidth: 0,
  },
  label: {
    color: colors.text,
    fontSize: controls.labelFontSize,
    fontWeight: 500,
    lineHeight: "20px",
  },
  track: {
    display: "inline-flex",
    maxWidth: "100%",
    alignSelf: "flex-start",
    borderRadius: controls.radius,
  },
  // 묶음 테두리(1px) 위에 같은 모서리로 겹쳐 그린다
  invalidTrack: {
    outlineWidth: "1px",
    outlineStyle: "solid",
    outlineColor: colors.danger,
    outlineOffset: "-1px",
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
});

// 스키마 오류는 issue 객체, 서버 오류는 문자열
function firstError(errors: ReadonlyArray<string | { message: string } | undefined>) {
  const [error] = errors;
  return typeof error === "string" ? error : error?.message;
}
