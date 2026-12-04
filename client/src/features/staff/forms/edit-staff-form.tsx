import type { StaffInput, StaffMember } from "@o2o/shared/contracts";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

import type { NoticeContent } from "@/shared/ui";

import { toast } from "@/shared/ui";

import type { StaffFormProps } from "./staff-form.tsx";

import { renameStaff, staffMutationKeys } from "../staff.api.ts";
import { StaffForm } from "./staff-form.tsx";

const duplicateName = "같은 이름의 담당자가 있어요.";

// 모달 시트 위에서는 토스트가 가려지므로 실패는 시트 안에 알린다
const saveFailed: NoticeContent = {
  tone: "danger",
  title: "담당자를 저장하지 못했어요.",
  description: "입력 내용은 그대로 있어요. 잠시 후 다시 저장해주세요.",
};

export type EditStaffFormProps = {
  member: StaffMember;
  onClose: () => void;
};

export function EditStaffForm({ member, onClose }: EditStaffFormProps) {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<NoticeContent | null>(null);
  // isPending은 다음 렌더에야 바뀌어 그 전에 들어온 연속 제출을 막지 못한다
  const inFlight = useRef(false);
  const { mutate, isPending: saving } = useMutation({
    mutationKey: staffMutationKeys.update(),
    mutationFn: (input: StaffInput) => renameStaff(queryClient, { id: member.id, ...input }),
  });

  const handleSave: StaffFormProps["onSave"] = (input, showNameError) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setNotice(null);
    mutate(input, {
      onSettled: () => {
        inFlight.current = false;
      },
      onSuccess: (result) => {
        switch (result.kind) {
          case "updated":
            onClose();
            toast.success({
              title: "담당자를 수정했어요.",
              description: `${result.member.name} 담당자의 이름을 저장했어요.`,
            });
            break;
          case "duplicate":
            showNameError(duplicateName);
            break;
          case "failed":
            setNotice(saveFailed);
            break;
        }
      },
    });
  };

  return (
    <StaffForm
      title="담당자 수정"
      closeLabel="수정 닫기"
      defaultName={member.name}
      saving={saving}
      notice={notice}
      onSave={handleSave}
      onClose={onClose}
    />
  );
}
