import type { Reservation, SalesSummary } from "@o2o/shared/contracts";

import { QueryClient } from "@tanstack/react-query";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { correctPayment, recordPayment } from "../reservations/reservations.api.ts";
import { salesQueries } from "./sales.api.ts";

// 경계는 HTTP 계약만, 그 안쪽은 실물로 돌린다
vi.hoisted(() => {
  vi.stubEnv("VITE_SERVER_URL", "https://api.example.test/");
});

const december = { from: "2026-12-01", to: "2026-12-31" };
const before: SalesSummary = {
  total: { amount: 45000, count: 1 },
  staff: [{ id: 1, name: "사장님", active: true, amount: 45000, count: 1 }],
  days: [{ date: "2026-12-07", amount: 45000, count: 1 }],
};
const after: SalesSummary = {
  total: { amount: 95000, count: 2 },
  staff: [{ id: 1, name: "사장님", active: true, amount: 95000, count: 2 }],
  days: [{ date: "2026-12-07", amount: 95000, count: 2 }],
};

const paid: Reservation = {
  id: 7,
  customer: { id: 1, name: "정민서", phone: "01000000002" },
  staff: { id: 1, name: "사장님" },
  treatments: [{ id: 1, name: "젤 원컬러", duration: 60 }],
  startAt: Date.UTC(2026, 11, 7, 1, 0),
  endAt: Date.UTC(2026, 11, 7, 2, 0),
  cancelledAt: null,
  cancelReason: null,
  completedAt: Date.UTC(2026, 11, 7, 2, 0),
  payment: { amount: 50000, method: "card" },
};

const json = (body: unknown, status = 200) => Response.json(body, { status });
const unreachable = () => {
  throw new TypeError("Failed to fetch");
};

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const salesRequests = () =>
  fetchMock.mock.calls.filter(([url]) => new URL(url).pathname === "/sales").length;

let client: QueryClient;

// 매출 화면을 열었을 때 보일 값. 캐시에 있으면 그대로, 없으면 서버에서 불러온다
const openSales = () => client.ensureQueryData(salesQueries.summary(december));

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } });
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  client.clear();
  vi.unstubAllGlobals();
});

afterAll(() => {
  vi.unstubAllEnvs();
});

describe("결제 뒤 매출", () => {
  it("결제를 기록하면 매출을 다시 불러와 새 금액이 보인다", async () => {
    fetchMock
      .mockImplementationOnce(async () => json(before))
      .mockImplementationOnce(async () => json(paid))
      .mockImplementationOnce(async () => json(after));
    expect(await openSales()).toEqual(before);

    expect((await recordPayment(client, paid.id, { amount: 50000, method: "card" })).kind).toBe(
      "recorded",
    );

    expect(await openSales()).toEqual(after);
    expect(salesRequests()).toBe(2);
  });

  it("정정 결과를 몰라도 반영됐을 수 있어 매출을 다시 불러온다", async () => {
    fetchMock
      .mockImplementationOnce(async () => json(before))
      .mockImplementationOnce(unreachable)
      .mockImplementationOnce(async () => json(after));
    await openSales();

    const result = await correctPayment(client, paid.id, {
      delta: 5000,
      reason: "덜 입력",
      expectedAmount: 45000,
      attemptId: crypto.randomUUID(),
    });

    expect(result.kind).toBe("unknown");
    expect(await openSales()).toEqual(after);
    expect(salesRequests()).toBe(2);
  });

  it("서버가 입력을 확정 거부하면 금액이 그대로라 매출을 다시 불러오지 않는다", async () => {
    fetchMock
      .mockImplementationOnce(async () => json(before))
      .mockImplementationOnce(async () =>
        json({ defined: false, code: "BAD_REQUEST", message: "Input validation failed" }, 400),
      );
    await openSales();

    expect((await recordPayment(client, paid.id, { amount: 50000, method: "card" })).kind).toBe(
      "rejected",
    );

    expect(await openSales()).toEqual(before);
    expect(salesRequests()).toBe(1);
  });
});
