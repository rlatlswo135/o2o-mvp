import type { Customer } from "@o2o/shared/contracts";

import * as stylex from "@stylexjs/stylex";
import { useIsMutating } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { Button, Sheet } from "@/shared/ui";

import { CustomerList } from "./customer-list.tsx";
import { customerMutationKeys } from "./customers.api.ts";
import { CreateCustomerForm } from "./forms/create-customer-form.tsx";
import { EditCustomerForm } from "./forms/edit-customer-form.tsx";

const panelId = "customer-panel";

type PanelState = { mode: "create" } | { mode: "edit"; customer: Customer };

export function CustomersPage() {
  // 저장 중에 패널을 바꾸거나 닫으면 결과를 알릴 폼이 사라진다
  const saving = useIsMutating({ mutationKey: customerMutationKeys.all() }) > 0;
  const [panel, setPanel] = useState<PanelState | null>(null);
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const editTriggerRef = useRef<HTMLButtonElement | null>(null);

  const handleOpen = () => {
    if (saving) return;
    editTriggerRef.current = null;
    setPanel({ mode: "create" });
  };

  const handleEdit = (customer: Customer, trigger: HTMLButtonElement) => {
    if (saving) return;
    editTriggerRef.current = trigger;
    setPanel({ mode: "edit", customer });
  };

  const handleClose = () => setPanel(null);

  // 누른 버튼으로 포커스 복귀, 그 행이 사라졌으면 등록 버튼으로
  const findReturnFocus = () => {
    const trigger = editTriggerRef.current;
    return trigger?.isConnected ? trigger : openButtonRef.current;
  };

  const editingId = panel?.mode === "edit" ? panel.customer.id : undefined;

  return (
    <div {...stylex.props(styles.page)}>
      <CustomerList
        onEdit={handleEdit}
        editingId={editingId}
        actions={
          <Button
            ref={openButtonRef}
            aria-haspopup="dialog"
            aria-expanded={panel?.mode === "create"}
            aria-controls={panel?.mode === "create" ? panelId : undefined}
            onClick={handleOpen}
          >
            고객 등록
          </Button>
        }
      />

      <Sheet
        id={panelId}
        open={panel !== null}
        dismissible={!saving}
        returnFocus={findReturnFocus}
        onClose={handleClose}
      >
        {panel?.mode === "create" && <CreateCustomerForm onClose={handleClose} />}
        {panel?.mode === "edit" && (
          <EditCustomerForm
            // 고객이 바뀌면 입력을 새로 시작
            key={panel.customer.id}
            customer={panel.customer}
            onClose={handleClose}
          />
        )}
      </Sheet>
    </div>
  );
}

// 공통 틀의 본문 영역(surface)을 그대로 쓰고 카드로 감싸지 않는다
const styles = stylex.create({
  page: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minWidth: 0,
  },
});
