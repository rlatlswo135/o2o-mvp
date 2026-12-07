import type { StaffMember } from "@o2o/shared/contracts";
import type { ReactNode } from "react";

import * as stylex from "@stylexjs/stylex";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  Badge,
  Button,
  createAppColumnHelper,
  DataTable,
  EmptyState,
  Skeleton,
  toast,
} from "@/shared/ui";

import { colors } from "../../shared/ui/theme.stylex.ts";
import { setStaffActive, staffMutationKeys, staffQueries } from "./staff.api.ts";

export type StaffListProps = {
  actions?: ReactNode;
  onEdit: (member: StaffMember, trigger: HTMLButtonElement) => void;
  editingId?: number | undefined;
};

export function StaffList({ actions, onEdit, editingId }: StaffListProps) {
  const query = useQuery(staffQueries.list());

  const columns = [
    ...nameColumns,
    columnHelper.display({
      id: "actions",
      header: "관리",
      meta: { align: "end" },
      // 버튼 순서는 항상 수정 → 상태라 수정의 세로 줄이 맞는다. 기본 담당자는 쓰지 않음으로 바꿀 수 없다
      cell: ({ row: { original: member } }) => (
        <span {...stylex.props(styles.manage)}>
          <Button
            variant="secondary"
            size="small"
            aria-label={`${member.name} 담당자 수정`}
            aria-haspopup="dialog"
            aria-expanded={member.id === editingId}
            onClick={(event) => onEdit(member, event.currentTarget)}
          >
            수정
          </Button>
          {!member.isDefault && <ActiveToggle member={member} />}
        </span>
      ),
    }),
  ];

  return (
    <DataTable.Root
      title="담당자 목록"
      titleHeading={false}
      query={query}
      columns={columns}
      getRowId={(member) => String(member.id)}
      // 담당자는 몇 명뿐이라 나누지 않는다
      paginate={false}
    >
      <DataTable.PageHeader
        title="담당자"
        count={(count) => `전체 ${count.toLocaleString("ko-KR")}명`}
        description="예약을 맡을 담당자를 관리해요."
        actions={actions}
      />
      <DataTable.Content
        pending={<Skeleton label="담당자 목록을 불러오는 중이에요." rows={4} />}
        error={
          <DataTable.RetryError message="담당자 목록을 불러오지 못했어요. 담당자가 없다는 뜻은 아니에요." />
        }
        // 기본 담당자가 항상 있어 보일 일은 없다
        empty={
          <EmptyState title="아직 등록된 담당자가 없어요" description="담당자를 등록해보세요." />
        }
      />
    </DataTable.Root>
  );
}

// 확인 없이 바로 바꾼다. 같은 버튼이 글자만 바뀌어 포커스가 그대로 남는다
function ActiveToggle({ member }: { member: StaffMember }) {
  const queryClient = useQueryClient();
  const { mutate, isPending } = useMutation({
    mutationKey: staffMutationKeys.setActive(),
    mutationFn: (active: boolean) => setStaffActive(queryClient, { id: member.id, active }),
  });

  const label = member.active ? "쓰지 않음" : "다시 쓰기";

  const handleClick = () => {
    mutate(!member.active, {
      onSuccess: (result) => {
        if (result.kind === "updated") {
          toast.success({
            title: result.member.active
              ? "담당자를 다시 써요."
              : "담당자를 쓰지 않음으로 바꿨어요.",
          });
          return;
        }
        toast.error({ title: "담당자 상태를 바꾸지 못했어요. 다시 시도해주세요." });
      },
    });
  };

  return (
    <Button
      variant="secondary"
      size="small"
      loading={isPending}
      aria-label={`${member.name} ${label}`}
      onClick={handleClick}
    >
      {label}
    </Button>
  );
}

const styles = stylex.create({
  nameCell: {
    display: "inline-flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "4px 8px",
  },
  // 표 칸의 nowrap을 풀고, 공백 없는 긴 이름도 줄바꿈한다.
  // 최소 폭은 이름 길이(칸보다 길면 칸 폭)라 짧은 이름 옆에 빈 자리가 생기지 않고 딱지가 8px 옆에 붙는다
  name: {
    minWidth: "fit-content",
    fontWeight: 500,
    whiteSpace: "normal",
    wordBreak: "keep-all",
    overflowWrap: "anywhere",
  },
  inactiveName: {
    color: colors.textMuted,
  },
  manage: {
    display: "inline-flex",
    gap: "8px",
    justifyContent: "flex-end",
  },
});

const columnHelper = createAppColumnHelper<StaffMember>();

const nameColumns = columnHelper.columns([
  columnHelper.accessor("name", {
    header: "이름",
    cell: ({ row: { original: member } }) => (
      <span {...stylex.props(styles.nameCell)}>
        <span {...stylex.props(styles.name, !member.active && styles.inactiveName)}>
          {member.name}
        </span>
        {member.isDefault && <Badge tone="info">기본</Badge>}
        {!member.active && <Badge tone="neutral">쓰지 않음</Badge>}
      </span>
    ),
  }),
]);
