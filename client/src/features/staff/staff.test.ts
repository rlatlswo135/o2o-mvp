import type { StaffMember } from "@o2o/shared/contracts";

import { staffInputSchema, staffUpdateInputSchema } from "@o2o/shared/contracts";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { resolveListState } from "@/shared/ui/data-table/data-table.state.ts";

import { registerStaff, renameStaff, setStaffActive, staffQueries } from "./staff.api.ts";

// 경계는 HTTP 계약만, 그 안쪽은 실물로 돌린다
vi.hoisted(() => {
  vi.stubEnv("VITE_SERVER_URL", "https://api.example.test/");
});

const owner: StaffMember = { id: 1, name: "사장님", active: true, isDefault: true };
const kim: StaffMember = { id: 2, name: "김디자이너", active: true, isDefault: false };
const lee: StaffMember = { id: 3, name: "이디자이너", active: true, isDefault: false };

const json = (body: unknown, status = 200) => Response.json(body, { status });
const contractError = (code: "NOT_FOUND" | "CONFLICT", status: number) =>
  json({ defined: true, code, message: code }, status);

const unreachable = () => {
  throw new TypeError("Failed to fetch");
};

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

const requests = () =>
  fetchMock.mock.calls.map(([url, init]) => `${init.method} ${new URL(url).pathname}`);

const sentBody = (index: number): unknown =>
  JSON.parse(fetchMock.mock.calls[index]?.[1].body as string);

let client: QueryClient;
const unsubscribers: Array<() => void> = [];

// screen()은 DataTable이 그릴 상태
async function openStaffList() {
  const observer = new QueryObserver(client, staffQueries.list());
  unsubscribers.push(observer.subscribe(() => {}));
  const settled = () =>
    vi.waitFor(() => expect(observer.getCurrentResult().isFetching).toBe(false));
  await settled();
  return { screen: () => resolveListState(observer.getCurrentResult()), settled };
}

function loaded(rows: ReadonlyArray<StaffMember>) {
  return { kind: "loaded", rows, refreshFailed: false, retrying: false };
}

beforeEach(() => {
  client = new QueryClient({
    defaultOptions: {
      queries: { gcTime: Infinity, retry: false },
      mutations: { gcTime: Infinity },
    },
  });
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  unsubscribers.splice(0).forEach((unsubscribe) => unsubscribe());
  client.clear();
  vi.unstubAllGlobals();
});

afterAll(() => {
  vi.unstubAllEnvs();
});

describe("담당자 등록", () => {
  // 폼처럼 스키마로 다듬어 저장
  const register = (name: string) => registerStaff(client, staffInputSchema.parse({ name }));

  it("이름을 다듬어 보내고 새 담당자를 서버 순서대로 목록 끝에 붙인다", async () => {
    fetchMock
      .mockImplementationOnce(async () => json([owner, kim]))
      .mockImplementationOnce(async () => json(lee, 201))
      .mockImplementationOnce(async () => json([owner, kim, lee]));
    const list = await openStaffList();

    expect(await register("  이디자이너 ")).toEqual({ kind: "created", member: lee });
    expect(sentBody(1)).toEqual({ name: lee.name });
    expect(list.screen()).toEqual(loaded([owner, kim, lee]));
    expect(requests()).toEqual(["GET /staff", "POST /staff", "GET /staff"]);
  });

  it("같은 이름(쓰지 않는 담당자 포함)은 중복으로 알리고 목록은 그대로 둔다", async () => {
    fetchMock
      .mockImplementationOnce(async () => json([owner, kim]))
      .mockImplementationOnce(async () => contractError("CONFLICT", 409));
    const list = await openStaffList();

    expect(await register(kim.name)).toEqual({ kind: "duplicate" });
    expect(list.screen()).toEqual(loaded([owner, kim]));
    expect(requests()).toEqual(["GET /staff", "POST /staff"]);
  });

  it("서버에 닿지 못하면 실패로 알린다", async () => {
    fetchMock.mockImplementationOnce(unreachable);

    expect(await register(lee.name)).toEqual({ kind: "failed" });
  });
});

describe("담당자 이름 수정", () => {
  const renamed = { ...kim, name: "김실장" };
  const rename = (id: number, name: string) =>
    renameStaff(client, staffUpdateInputSchema.parse({ id, name }));

  it("이름을 다듬어 보내고 목록의 같은 자리에서 고친 이름으로 바꾼다", async () => {
    fetchMock
      .mockImplementationOnce(async () => json([owner, kim, lee]))
      .mockImplementationOnce(async () => json(renamed))
      .mockImplementationOnce(async () => json([owner, renamed, lee]));
    const list = await openStaffList();

    expect(await rename(kim.id, " 김실장 ")).toEqual({ kind: "updated", member: renamed });
    expect(sentBody(1)).toEqual({ name: renamed.name });
    expect(list.screen()).toEqual(loaded([owner, renamed, lee]));
    expect(requests()).toEqual(["GET /staff", "PUT /staff/2", "GET /staff"]);
  });

  it("다른 담당자가 쓰는 이름은 중복으로 알리고 목록은 그대로 둔다", async () => {
    fetchMock
      .mockImplementationOnce(async () => json([owner, kim, lee]))
      .mockImplementationOnce(async () => contractError("CONFLICT", 409));
    const list = await openStaffList();

    expect(await rename(kim.id, lee.name)).toEqual({ kind: "duplicate" });
    expect(list.screen()).toEqual(loaded([owner, kim, lee]));
  });
});

describe("쓰지 않음 · 다시 쓰기", () => {
  it("바뀐 담당자를 목록의 같은 자리에서 바꾼다", async () => {
    const inactive = { ...kim, active: false };
    fetchMock
      .mockImplementationOnce(async () => json([owner, kim]))
      .mockImplementationOnce(async () => json(inactive))
      .mockImplementationOnce(async () => json([owner, inactive]));
    const list = await openStaffList();

    expect(await setStaffActive(client, { id: kim.id, active: false })).toEqual({
      kind: "updated",
      member: inactive,
    });
    expect(sentBody(1)).toEqual({ active: false });
    expect(list.screen()).toEqual(loaded([owner, inactive]));
    expect(requests()).toEqual(["GET /staff", "PUT /staff/2/active", "GET /staff"]);
  });

  it("서버에 닿지 못하면 실패로 알리고 행은 바뀌기 전 그대로다", async () => {
    fetchMock
      .mockImplementationOnce(async () => json([owner, kim]))
      .mockImplementationOnce(unreachable);
    const list = await openStaffList();

    expect(await setStaffActive(client, { id: kim.id, active: false })).toEqual({ kind: "failed" });
    expect(list.screen()).toEqual(loaded([owner, kim]));
    expect(requests()).toEqual(["GET /staff", "PUT /staff/2/active"]);
  });

  it("서버가 거절하면(기본 담당자 409) 실패로 알리고 목록을 다시 불러온다", async () => {
    fetchMock
      .mockImplementationOnce(async () => json([owner]))
      .mockImplementationOnce(async () => contractError("CONFLICT", 409))
      .mockImplementationOnce(async () => json([owner]));
    const list = await openStaffList();

    expect(await setStaffActive(client, { id: owner.id, active: false })).toEqual({
      kind: "failed",
    });
    await list.settled();
    expect(requests()).toEqual(["GET /staff", "PUT /staff/1/active", "GET /staff"]);
  });
});
