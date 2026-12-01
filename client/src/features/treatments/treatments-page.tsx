import * as stylex from "@stylexjs/stylex";
import { useIsMutating } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { Button, Sheet } from "@/shared/ui";

import { CreateTreatmentForm } from "./forms/create-treatment-form.tsx";
import { TreatmentList } from "./treatment-list.tsx";
import { treatmentMutationKeys } from "./treatments.api.ts";

const panelId = "treatment-panel";

export function TreatmentsPage() {
  // 저장 중에 시트를 닫으면 결과를 알릴 폼이 사라진다
  const saving = useIsMutating({ mutationKey: treatmentMutationKeys.all() }) > 0;
  const [open, setOpen] = useState(false);
  const openButtonRef = useRef<HTMLButtonElement>(null);

  const handleOpen = () => {
    if (!saving) setOpen(true);
  };

  const handleClose = () => setOpen(false);

  return (
    <div {...stylex.props(styles.page)}>
      <TreatmentList
        actions={
          <Button
            ref={openButtonRef}
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-controls={open ? panelId : undefined}
            onClick={handleOpen}
          >
            시술 등록
          </Button>
        }
      />

      <Sheet
        id={panelId}
        open={open}
        dismissible={!saving}
        returnFocus={() => openButtonRef.current}
        onClose={handleClose}
      >
        {open && <CreateTreatmentForm onClose={handleClose} />}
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
