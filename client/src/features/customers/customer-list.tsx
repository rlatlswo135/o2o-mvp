import type { Customer } from "@o2o/shared/contracts";
import type { ReactNode } from "react";

import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";

import { formatPhone } from "@/shared/format/phone.ts";
import { Button, createAppColumnHelper, DataTable, EmptyState, Skeleton } from "@/shared/ui";

import { breakpoints } from "../../shared/ui/breakpoints.stylex.ts";
import { colors } from "../../shared/ui/theme.stylex.ts";
import { customerQueries } from "./customers.api.ts";

export type CustomerListProps = {
  actions?: ReactNode;
  onEdit: (customer: Customer, trigger: HTMLButtonElement) => void;
  editingId?: number | undefined;
};

export function CustomerList({ actions, onEdit, editingId }: CustomerListProps) {
  const query = useQuery(customerQueries.list());

  const columns = [
    ...baseColumns,
    columnHelper.display({
      id: "actions",
      header: "관리",
      meta: { align: "end", width: "96px" },
      cell: ({ row: { original: customer } }) => (
        <Button
          variant="secondary"
          size="small"
          aria-label={`${customer.name} 고객 정보 수정`}
          aria-haspopup="dialog"
          aria-expanded={customer.id === editingId}
          onClick={(event) => onEdit(customer, event.currentTarget)}
        >
          수정
        </Button>
      ),
    }),
  ];

  return (
    <DataTable.Root
      title="고객 목록"
      titleHeading={false}
      query={query}
      columns={columns}
      getRowId={(customer) => String(customer.id)}
    >
      {/* 화면 머리말이 곧 목록 머리다 */}
      <DataTable.Header
        actions={
          <>
            <DataTable.PageSize />
            {actions}
          </>
        }
      >
        <h1 {...stylex.props(styles.title)}>고객</h1>
        {/* 지금 API는 전체 목록을 주므로 받은 행 수가 전체 고객 수다 */}
        <DataTable.Count>{(count) => `전체 ${count.toLocaleString("ko-KR")}명`}</DataTable.Count>
        <p {...stylex.props(styles.description)}>단골 고객의 연락처를 한곳에서 관리해요.</p>
      </DataTable.Header>
      <DataTable.Content
        pending={<Skeleton label="고객 목록을 불러오는 중이에요." rows={4} />}
        error={
          <DataTable.RetryError message="고객 목록을 불러오지 못했어요. 고객이 없다는 뜻은 아니에요." />
        }
        empty={
          <EmptyState
            title="아직 등록된 고객이 없어요"
            description="고객 등록으로 첫 고객을 추가해보세요."
          />
        }
      />
      <DataTable.Footer>
        <DataTable.Pagination />
      </DataTable.Footer>
    </DataTable.Root>
  );
}

const styles = stylex.create({
  title: {
    margin: 0,
    fontSize: "16px",
    fontWeight: 650,
    lineHeight: "24px",
    whiteSpace: "nowrap",
  },
  // 넓은 화면에서는 남는 폭에서 말줄임, 1024px 미만에서는 둘째 줄로 내려 줄바꿈한다
  description: {
    flexGrow: 1,
    flexBasis: {
      default: 0,
      [breakpoints.compact]: "100%",
    },
    order: {
      default: 0,
      [breakpoints.compact]: 1,
    },
    minWidth: 0,
    margin: 0,
    overflow: "hidden",
    color: colors.textMuted,
    fontSize: "13px",
    lineHeight: "20px",
    textOverflow: "ellipsis",
    whiteSpace: {
      default: "nowrap",
      [breakpoints.compact]: "normal",
    },
  },
  // 표 칸의 nowrap을 풀고, 공백 없는 긴 이름도 줄바꿈해 수정 버튼을 밀어내지 않게 한다.
  // min-width는 anywhere가 세 글자 이름까지 끊지 않게 막는다
  name: {
    minWidth: "3em",
    fontWeight: 500,
    whiteSpace: "normal",
    wordBreak: "keep-all",
    overflowWrap: "anywhere",
  },
  phone: {
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
});

const columnHelper = createAppColumnHelper<Customer>();

const baseColumns = columnHelper.columns([
  columnHelper.accessor("name", {
    header: "이름",
    cell: ({ getValue }) => <span {...stylex.props(styles.name)}>{getValue()}</span>,
  }),
  columnHelper.accessor("phone", {
    header: "전화번호",
    meta: { width: "200px" },
    cell: ({ getValue }) => <span {...stylex.props(styles.phone)}>{formatPhone(getValue())}</span>,
  }),
]);
