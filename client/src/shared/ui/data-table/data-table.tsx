import type { ColumnDefTemplate, RowData } from "@tanstack/react-table";
import type { ComponentPropsWithRef, ReactNode, RefObject } from "react";

import * as stylex from "@stylexjs/stylex";
import { createContext, use, useId, useRef, useSyncExternalStore } from "react";

import type { DataTableEngineOptions } from "./data-table.engine.ts";
import type { DataTableQuery, ListState } from "./data-table.state.ts";

import { breakpoints } from "../breakpoints.stylex.ts";
import { EmptyState } from "../empty-state/empty-state.tsx";
import { RetryErrorState } from "../error-state/retry-error-state.tsx";
import { a11yStyles } from "../internal/control-styles.ts";
import { Select } from "../select/select.tsx";
import { Skeleton } from "../skeleton/skeleton.tsx";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "../table/table.tsx";
import { colors, controls, radius } from "../theme.stylex.ts";
import { pageSizeOptions, useDataTableEngine, useTableContext } from "./data-table.engine.ts";
import { resolveListState } from "./data-table.state.ts";

export { createAppColumnHelper } from "./data-table.engine.ts";

type ListContextValue = {
  title: string;
  state: ListState<unknown>;
  retry: () => void;
  sectionRef: RefObject<HTMLElement | null>;
  paginate: boolean;
};

const ListContext = createContext<ListContextValue | null>(null);

function useList() {
  const list = use(ListContext);
  if (!list) throw new Error("DataTable 부품은 DataTable.Root 안에서 쓴다.");
  return list;
}

// 받은 목록이 있고 한 건 이상일 때만 페이지 조작을 보인다
function useHasRows() {
  const { state } = useList();
  const table = useTableContext();
  return state.kind === "loaded" && table.getRowCount() > 0;
}

export type DataTableRootProps<TData extends RowData> = Omit<
  DataTableEngineOptions<TData>,
  "data"
> & {
  /** 섹션·표의 보조기기용 이름. 화면에는 보이지 않는다. */
  title: string;
  /** false면 숨긴 h2 없이 섹션 이름으로만 쓴다. 화면 제목(h1)을 Header 안에 둘 때 제목 순서가 뒤집히지 않게 한다. */
  titleHeading?: boolean | undefined;
  query: DataTableQuery<TData>;
  children: ReactNode;
};

const noRows: ReadonlyArray<never> = [];

function Root<TData extends RowData>({
  title,
  titleHeading = true,
  query,
  columns,
  getRowId,
  pagination,
  paginate = true,
  children,
}: DataTableRootProps<TData>) {
  const titleId = useId();
  const sectionRef = useRef<HTMLElement>(null);
  const table = useDataTableEngine({
    data: query.data ?? noRows,
    columns,
    getRowId,
    pagination,
    paginate,
  });

  const list: ListContextValue = {
    title,
    state: resolveListState(query),
    retry: () => void query.refetch(),
    sectionRef,
    paginate,
  };

  return (
    <section
      ref={sectionRef}
      aria-labelledby={titleHeading ? titleId : undefined}
      aria-label={titleHeading ? undefined : title}
      tabIndex={-1}
      {...stylex.props(styles.section)}
    >
      {titleHeading && (
        <h2 id={titleId} {...stylex.props(a11yStyles.visuallyHidden)}>
          {title}
        </h2>
      )}
      <ListContext value={list}>
        <table.AppTable>{children}</table.AppTable>
      </ListContext>
    </section>
  );
}

export type DataTableHeaderProps = {
  children?: ReactNode;
  /** 머리 줄 오른쪽 끝. 페이지 크기·등록 버튼 등 목록에 대한 동작을 둔다. */
  actions?: ReactNode;
};

function Header({ children, actions }: DataTableHeaderProps) {
  return (
    <div {...stylex.props(styles.header)}>
      {children}
      {actions && <div {...stylex.props(styles.actions)}>{actions}</div>}
    </div>
  );
}

export type DataTableCountProps = {
  /** 페이지로 나누기 전 전체 건수를 보일 문구로 바꾼다. 단위·문구는 소비자가 정한다. */
  children: (count: number) => ReactNode;
};

// 첫 로딩·첫 실패에는 받은 목록이 없어 건수를 숨긴다
function useLoadedCount() {
  const { state } = useList();
  const table = useTableContext();
  return state.kind === "loaded" ? table.getRowCount() : null;
}

function Count({ children }: DataTableCountProps) {
  const count = useLoadedCount();
  if (count === null) return null;
  return <p {...stylex.props(styles.count)}>{children(count)}</p>;
}

export type DataTablePageHeaderProps = {
  /** 화면 제목(h1). Root의 titleHeading을 false로 두어 제목 순서가 뒤집히지 않게 한다. */
  title: string;
  /** 페이지로 나누기 전 전체 건수를 보일 문구로 바꾼다. 단위·문구는 소비자가 정한다. */
  count: (count: number) => ReactNode;
  description: string;
  /** 페이지 크기 선택 뒤, 오른쪽 끝. 등록 버튼 등. */
  actions?: ReactNode;
};

/** 화면 머리말이 곧 목록 머리인 목록 화면의 머리말. 제목 → 건수 → 설명 → 페이지 크기 → 동작 순서로 그린다. */
function PageHeader({ title, count, description, actions }: DataTablePageHeaderProps) {
  const loadedCount = useLoadedCount();

  return (
    <div {...stylex.props(styles.header, styles.pageHeader)}>
      <h1 {...stylex.props(styles.pageTitle)}>{title}</h1>
      {loadedCount !== null && (
        <p {...stylex.props(styles.count, styles.headerCount)}>{count(loadedCount)}</p>
      )}
      <p {...stylex.props(styles.pageDescription)}>{description}</p>
      <div {...stylex.props(styles.actions)}>
        <PageSizeSelect size="button" />
        {actions}
      </div>
    </div>
  );
}

function PageSize() {
  return <PageSizeSelect size="small" />;
}

// 머리말에서는 등록 버튼과, 목록 머리에서는 작은 버튼과 높이를 맞춘다
function PageSizeSelect({ size }: { size: "button" | "small" }) {
  const selectId = useId();
  const { paginate } = useList();
  const table = useTableContext();
  const hasRows = useHasRows();
  if (!paginate || !hasRows) return null;

  return (
    <div {...stylex.props(styles.pageSize)}>
      <label htmlFor={selectId} {...stylex.props(a11yStyles.visuallyHidden)}>
        페이지당 행 수
      </label>
      <div {...stylex.props(styles.pageSizeSelect)}>
        <Select
          id={selectId}
          size={size}
          value={table.atoms.pagination.get().pageSize}
          // setPageSize는 보던 행을 따라가므로 크기를 바꾸면 첫 페이지로 직접 옮긴다
          onChange={(event) =>
            table.setPagination({ pageIndex: 0, pageSize: Number(event.target.value) })
          }
        >
          {pageSizeOptions.map((size) => (
            <option key={size} value={size}>
              {size}개씩
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}

export type DataTableContentProps<TData extends RowData = RowData> = {
  /** 첫 응답 전. 로딩 문구를 빼지 않는다. */
  pending?: ReactNode;
  /** 받은 목록 없이 실패. */
  error?: ReactNode;
  /** 다시 불러오기 실패. 이전 목록 위에 띠로 둔다. */
  refreshError?: ReactNode;
  empty?: ReactNode;
  /** 있으면 720px 미만에서 표 대신 행 하나를 덩어리 하나로 쌓는다. 덩어리 안 배치는 소비자가 정한다. */
  narrowItem?: ((row: TData) => ReactNode) | undefined;
};

// breakpoints.narrow와 같은 폭. 표와 덩어리 중 하나만 그려 보조기기가 같은 행을 두 번 읽지 않게 한다
const narrowQuery = "(max-width: 719px)";

function subscribeNarrow(onChange: () => void) {
  const media = globalThis.matchMedia?.(narrowQuery);
  media?.addEventListener("change", onChange);
  return () => media?.removeEventListener("change", onChange);
}

const readNarrow = () => globalThis.matchMedia?.(narrowQuery).matches ?? false;

const subscribeNever = () => () => {};
const readWide = () => false;

// 덩어리 목록을 켠 표만 폭을 구독한다
function useNarrow(enabled: boolean) {
  const read = enabled ? readNarrow : readWide;
  return useSyncExternalStore(enabled ? subscribeNarrow : subscribeNever, read, read);
}

function Content<TData extends RowData>({
  pending = <Skeleton label="목록을 불러오는 중이에요." rows={4} />,
  error = <RetryError message="목록을 불러오지 못했어요. 항목이 없다는 뜻은 아니에요." />,
  refreshError = (
    <RetryError message="최신 목록을 불러오지 못했어요. 이전에 불러온 목록을 보여드려요." />
  ),
  empty = <EmptyState title="아직 등록된 항목이 없어요" description="첫 항목을 추가해보세요." />,
  narrowItem,
}: DataTableContentProps<TData>) {
  const { title, state } = useList();
  const table = useTableContext();
  const narrow = useNarrow(narrowItem !== undefined);

  if (state.kind === "loading") return pending;
  if (state.kind === "failed") return error;

  // 빈 목록이어도 다시 불러오기 실패는 알린다
  return (
    <div {...stylex.props(styles.body)}>
      {state.refreshFailed && refreshError}
      {table.getRowCount() === 0 ? (
        empty
      ) : narrowItem && narrow ? (
        <ul aria-label={title} {...stylex.props(styles.items)}>
          {table.getRowModel().rows.map((row) => (
            <li key={row.id} {...stylex.props(styles.item)}>
              {narrowItem(row.original as TData)}
            </li>
          ))}
        </ul>
      ) : (
        <Table caption={title} hideCaption>
          <TableHead>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHeaderCell
                    key={header.id}
                    align={header.column.columnDef.meta?.align}
                    width={header.column.columnDef.meta?.width}
                  >
                    {!header.isPlaceholder &&
                      renderTemplate(header.column.columnDef.header, header.getContext())}
                  </TableHeaderCell>
                ))}
              </TableRow>
            ))}
          </TableHead>
          <TableBody>
            {table.getRowModel().rows.map((row) => (
              <TableRow key={row.id}>
                {row.getAllCells().map((cell) => (
                  <TableCell key={cell.id} align={cell.column.columnDef.meta?.align}>
                    {renderTemplate(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

// FlexRender는 템플릿 함수를 컴포넌트로 그려 렌더마다 새로 만드는 열의 칸이 다시 마운트된다(버튼 포커스 유실).
// 그래서 함수로 부르고, 템플릿 안에서는 hook 대신 컴포넌트를 반환한다
function renderTemplate<TProps extends object>(
  template: ColumnDefTemplate<TProps> | undefined,
  props: TProps,
): ReactNode {
  return typeof template === "function" ? template(props) : template;
}

export type DataTableRetryErrorProps = {
  /** 실패 설명. 빈 결과와 구분되는 문구를 소비자가 정한다. */
  message: string;
};

/** 목록의 조회 실패. 첫 실패는 상자, 다시 불러오기 실패는 띠로 보이고 다시 시도는 Root의 query로 한다. */
function RetryError({ message }: DataTableRetryErrorProps) {
  const { state, retry, sectionRef } = useList();
  const retrying = state.kind !== "loading" && state.retrying;

  return (
    <RetryErrorState
      tone={state.kind === "loaded" ? "warning" : "danger"}
      message={message}
      retrying={retrying}
      onRetry={retry}
      // 성공하면 버튼이 사라지므로 목록 영역으로 옮긴다
      returnFocus={() => sectionRef.current}
    />
  );
}

function Footer({ children }: { children: ReactNode }) {
  const hasRows = useHasRows();
  if (!hasRows) return null;
  return <div {...stylex.props(styles.footer)}>{children}</div>;
}

function Pagination() {
  const { title } = useList();
  const table = useTableContext();
  const page = table.atoms.pagination.get().pageIndex + 1;
  const pageCount = Math.max(1, table.getPageCount());

  return (
    <nav aria-label={`${title} 페이지 이동`}>
      <div {...stylex.props(styles.pagination)}>
        <PageButton
          label="첫 페이지"
          symbol="«"
          disabled={!table.getCanPreviousPage()}
          onClick={() => table.firstPage()}
        />
        <PageButton
          label="이전 페이지"
          symbol="‹"
          disabled={!table.getCanPreviousPage()}
          onClick={() => table.previousPage()}
        />
        <p aria-live="polite" aria-atomic="true" {...stylex.props(styles.pageStatus)}>
          <span aria-hidden="true">
            <span {...stylex.props(styles.currentPage)}>{page}</span>
            <span {...stylex.props(styles.pageCount)}> / {pageCount}</span>
          </span>
          <span {...stylex.props(a11yStyles.visuallyHidden)}>
            전체 {pageCount}페이지 중 {page}페이지
          </span>
        </p>
        <PageButton
          label="다음 페이지"
          symbol="›"
          disabled={!table.getCanNextPage()}
          onClick={() => table.nextPage()}
        />
        <PageButton
          label="마지막 페이지"
          symbol="»"
          disabled={!table.getCanLastPage()}
          onClick={() => table.lastPage()}
        />
      </div>
    </nav>
  );
}

type PageButtonProps = Omit<
  ComponentPropsWithRef<"button">,
  "className" | "style" | "children" | "disabled"
> & {
  label: string;
  symbol: string;
  disabled: boolean;
};

// 경계에서 네이티브 disabled를 쓰면 누른 버튼이 포커스를 잃어 aria-disabled로 막는다
function PageButton({ label, symbol, disabled, onClick, ...props }: PageButtonProps) {
  return (
    <button
      {...props}
      type="button"
      aria-label={label}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      {...stylex.props(styles.pageButton, disabled && styles.pageButtonDisabled)}
    >
      <span aria-hidden="true">{symbol}</span>
    </button>
  );
}

export const DataTable = {
  Root,
  PageHeader,
  Header,
  Count,
  PageSize,
  Content,
  RetryError,
  Footer,
  Pagination,
};

const styles = stylex.create({
  section: {
    display: "flex",
    flexDirection: "column",
    outlineStyle: {
      default: "none",
      ":focus-visible": "solid",
    },
    outlineWidth: "2px",
    outlineOffset: "-2px",
    outlineColor: colors.focusRing,
  },
  // 목록 머리 막대. 1024px 미만에서는 줄바꿈해 넘치는 항목이 둘째 줄로 내려간다
  header: {
    display: "flex",
    flexWrap: {
      default: "nowrap",
      [breakpoints.compact]: "wrap",
    },
    alignItems: "center",
    gap: "8px 12px",
    minHeight: "56px",
    paddingBlock: "12px",
    paddingInline: {
      default: "24px",
      [breakpoints.compact]: "16px",
    },
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  count: {
    margin: 0,
    color: colors.textMuted,
    fontSize: "13px",
    lineHeight: "20px",
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  // 화면 머리말. 제목·건수·설명은 글자 크기가 달라 가운데 대신 기준선을 맞춘다
  pageHeader: {
    paddingBlock: {
      default: "16px",
      [breakpoints.compact]: "12px",
    },
  },
  pageTitle: {
    alignSelf: "baseline",
    marginBlock: {
      default: "4px",
      [breakpoints.compact]: 0,
    },
    marginInline: 0,
    fontSize: "20px",
    fontWeight: 650,
    lineHeight: "24px",
    whiteSpace: "nowrap",
  },
  // 설명보다 진하게 보여 둘을 구분한다
  headerCount: {
    alignSelf: "baseline",
    color: colors.text,
    fontWeight: 500,
  },
  // 넓은 화면에서는 남는 폭에서 말줄임, 1024px 미만에서는 둘째 줄로 내려 줄바꿈한다
  pageDescription: {
    alignSelf: "baseline",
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
  pageSize: {
    display: "flex",
    alignItems: "center",
  },
  pageSizeSelect: {
    width: "96px",
  },
  // 건수가 숨겨져도 동작은 오른쪽에 둔다
  actions: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: "12px",
    marginInlineStart: "auto",
  },
  // 띠·표·상태가 선으로 이어지도록 사이를 띄우지 않는다
  body: {
    display: "flex",
    flexDirection: "column",
  },
  items: {
    margin: 0,
    padding: 0,
    listStyle: "none",
  },
  // 카드가 아니라 아래 경계선으로만 나눈다
  item: {
    paddingBlock: "12px",
    paddingInline: "16px",
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  footer: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    paddingBlock: "8px",
    paddingInline: {
      default: "24px",
      [breakpoints.compact]: "16px",
    },
  },
  pagination: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
  },
  pageButton: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    width: controls.buttonHeightSmall,
    height: controls.buttonHeightSmall,
    padding: 0,
    borderWidth: 0,
    borderRadius: radius.small,
    backgroundColor: {
      default: "transparent",
      ":hover": colors.neutralSurface,
    },
    color: colors.text,
    fontFamily: "inherit",
    fontSize: "13px",
    lineHeight: 1,
    cursor: "pointer",
    outlineStyle: {
      default: "none",
      ":focus-visible": "solid",
    },
    outlineWidth: "2px",
    outlineOffset: "2px",
    outlineColor: colors.focusRing,
  },
  pageButtonDisabled: {
    backgroundColor: "transparent",
    color: colors.disabledText,
    cursor: "not-allowed",
  },
  pageStatus: {
    minWidth: "48px",
    margin: 0,
    color: colors.textMuted,
    fontSize: "13px",
    textAlign: "center",
    fontVariantNumeric: "tabular-nums",
  },
  currentPage: {
    color: colors.text,
    fontWeight: 650,
  },
  pageCount: {
    fontWeight: 400,
  },
});
