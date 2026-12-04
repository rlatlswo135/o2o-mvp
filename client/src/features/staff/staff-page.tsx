import type { StaffMember } from "@o2o/shared/contracts";

import * as stylex from "@stylexjs/stylex";
import { useIsMutating } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { Button, Sheet } from "@/shared/ui";

import { CreateStaffForm } from "./forms/create-staff-form.tsx";
import { EditStaffForm } from "./forms/edit-staff-form.tsx";
import { StaffList } from "./staff-list.tsx";
import { staffMutationKeys } from "./staff.api.ts";

const panelId = "staff-panel";

type PanelState = { mode: "create" } | { mode: "edit"; member: StaffMember };

export function StaffPage() {
  // 저장 중에 창을 바꾸거나 닫으면 결과를 알릴 폼이 사라진다
  const saving =
    useIsMutating({ mutationKey: staffMutationKeys.create() }) +
      useIsMutating({ mutationKey: staffMutationKeys.update() }) >
    0;
  const [panel, setPanel] = useState<PanelState | null>(null);
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const editTriggerRef = useRef<HTMLButtonElement | null>(null);

  const handleOpen = () => {
    if (saving) return;
    editTriggerRef.current = null;
    setPanel({ mode: "create" });
  };

  const handleEdit = (member: StaffMember, trigger: HTMLButtonElement) => {
    if (saving) return;
    editTriggerRef.current = trigger;
    setPanel({ mode: "edit", member });
  };

  const handleClose = () => setPanel(null);

  // 누른 수정 버튼으로 포커스 복귀, 없으면 등록 버튼으로
  const findReturnFocus = () => {
    const trigger = editTriggerRef.current;
    return trigger?.isConnected ? trigger : openButtonRef.current;
  };

  return (
    <div {...stylex.props(styles.page)}>
      <StaffList
        onEdit={handleEdit}
        editingId={panel?.mode === "edit" ? panel.member.id : undefined}
        actions={
          <Button
            ref={openButtonRef}
            aria-haspopup="dialog"
            aria-expanded={panel?.mode === "create"}
            aria-controls={panel?.mode === "create" ? panelId : undefined}
            onClick={handleOpen}
          >
            담당자 등록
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
        {panel?.mode === "create" && <CreateStaffForm onClose={handleClose} />}
        {panel?.mode === "edit" && (
          // 담당자가 바뀌면 입력을 새로 시작
          <EditStaffForm key={panel.member.id} member={panel.member} onClose={handleClose} />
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
