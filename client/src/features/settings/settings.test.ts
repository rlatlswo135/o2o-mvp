import type { ThemeSetting } from "@o2o/shared/contracts";

import { QueryClient } from "@tanstack/react-query";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  loadStartupTheme,
  readRememberedTheme,
  saveTheme,
  settingsMutationKeys,
  settingsQueries,
} from "./settings.api.ts";

// 경계는 HTTP 계약과 브라우저 저장소만, 그 안쪽(조회·캐시·기억)은 실물로 돌린다
vi.hoisted(() => {
  vi.stubEnv("VITE_SERVER_URL", "https://api.example.test/");
});

const terracottaMist: ThemeSetting = { accent: "terracotta", base: "mist" };
const plumCream: ThemeSetting = { accent: "plum", base: "cream" };
const defaultTheme: ThemeSetting = { accent: "indigo", base: "paper" };

const json = (body: unknown, status = 200) => Response.json(body, { status });

// 실제 fetch처럼 signal이 끊기면 거절한다
function respondAfter(ms: number, body: unknown) {
  return (_url: string, init: RequestInit) => {
    const { promise, resolve, reject } = Promise.withResolvers<Response>();
    const timer = setTimeout(() => resolve(json(body)), ms);
    init.signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(init.signal?.reason);
    });
    return promise;
  };
}

const unreachable = async () => {
  throw new TypeError("Failed to fetch");
};

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

const requests = () =>
  fetchMock.mock.calls.map(([url, init]) => `${init.method} ${new URL(url).pathname}`);

const sentBody = (index: number) => JSON.parse(fetchMock.mock.calls[index]?.[1].body as string);

let stored: Map<string, string>;
const storage = {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => void stored.set(key, value),
  removeItem: (key: string) => void stored.delete(key),
};

// 이 기기가 전에 서버에서 받아 둔 값
function rememberedBefore(theme: unknown) {
  stored.set("o2o.theme", typeof theme === "string" ? theme : JSON.stringify(theme));
}

let client: QueryClient;
const themeState = () => client.getQueryState(settingsQueries.theme().queryKey);

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } });
  stored = new Map();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("localStorage", storage);
});

afterEach(() => {
  client.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

afterAll(() => {
  vi.unstubAllEnvs();
});

describe("앱을 열 때 테마 정하기", () => {
  it("서버 값을 받으면 그 값으로 열고 이 기기에 기억한다", async () => {
    rememberedBefore(plumCream);
    fetchMock.mockImplementation(async () => json(terracottaMist));

    await expect(loadStartupTheme(client)).resolves.toEqual(terracottaMist);
    expect(requests()).toEqual(["GET /settings/theme"]);
    expect(readRememberedTheme()).toEqual(terracottaMist);
    expect(themeState()?.status).toBe("success");
  });

  it("조회가 실패하면 이 기기의 마지막 값으로 열고 기억은 그대로 둔다", async () => {
    rememberedBefore(terracottaMist);
    fetchMock.mockImplementation(async () => json({}, 500));

    await expect(loadStartupTheme(client)).resolves.toEqual(terracottaMist);
    expect(readRememberedTheme()).toEqual(terracottaMist);
    // 설정 화면은 서버 값을 모르는 채로 덮어쓰지 않게 이 오류를 보고 다시 시도를 보인다
    expect(themeState()?.status).toBe("error");
  });

  it("기억이 없는 기기에서 서버에 닿지 않으면 기본으로 연다", async () => {
    fetchMock.mockImplementation(unreachable);

    await expect(loadStartupTheme(client)).resolves.toEqual(defaultTheme);
    expect(stored.size).toBe(0);
  });

  it("3초 안에 응답이 없으면 끊고 마지막 값으로 열며, 늦은 응답은 입히지도 기억하지도 않는다", async () => {
    vi.useFakeTimers();
    rememberedBefore(terracottaMist);
    fetchMock.mockImplementation(respondAfter(5000, plumCream));

    let opened: ThemeSetting | undefined;
    void loadStartupTheme(client).then((theme) => (opened = theme));
    await vi.advanceTimersByTimeAsync(2999);
    expect(opened).toBeUndefined();

    await vi.advanceTimersByTimeAsync(1);
    expect(opened).toEqual(terracottaMist);

    await vi.advanceTimersByTimeAsync(5000);
    expect(themeState()?.status).toBe("error");
    expect(themeState()?.data).toBeUndefined();
    expect(readRememberedTheme()).toEqual(terracottaMist);
  });

  it("기억한 값이 목록 밖이거나 깨져 있으면 기본으로 연다", async () => {
    fetchMock.mockImplementation(unreachable);

    rememberedBefore({ accent: "pink", base: "mist" });
    await expect(loadStartupTheme(client)).resolves.toEqual(defaultTheme);

    rememberedBefore("{not json");
    await expect(loadStartupTheme(client)).resolves.toEqual(defaultTheme);
  });

  it("실패로 연 뒤 다시 시도가 성공하면 서버 값을 기억한다", async () => {
    rememberedBefore(plumCream);
    fetchMock
      .mockImplementationOnce(unreachable)
      .mockImplementation(async () => json(terracottaMist));
    await loadStartupTheme(client);

    await client.refetchQueries({ queryKey: settingsQueries.theme().queryKey });
    expect(themeState()?.data).toEqual(terracottaMist);
    expect(readRememberedTheme()).toEqual(terracottaMist);
  });
});

describe("테마 저장", () => {
  // 앱을 열 때 서버에서 플럼 + 크림을 받아 둔 상태
  async function openedWith(theme: ThemeSetting) {
    fetchMock.mockImplementationOnce(async () => json(theme));
    await loadStartupTheme(client);
    fetchMock.mockClear();
  }

  it("저장하면 고른 한 쌍을 한 번 보내고, 조회 캐시와 이 기기의 기억이 새 값이 된다", async () => {
    await openedWith(plumCream);
    fetchMock.mockImplementationOnce(async () => json(terracottaMist));

    await expect(saveTheme(client, terracottaMist)).resolves.toEqual(terracottaMist);
    expect(requests()).toEqual(["PUT /settings/theme"]);
    expect(sentBody(0)).toEqual(terracottaMist);
    expect(themeState()?.data).toEqual(terracottaMist);
    expect(readRememberedTheme()).toEqual(terracottaMist);
  });

  it.each([
    { situation: "서버 오류(500)", respond: async () => json({}, 500) },
    { situation: "서버에 닿지 않음", respond: unreachable },
  ])(
    "저장이 실패하면($situation) 캐시와 기억은 그대로이고, 다시 저장하면 성공한다",
    async ({ respond }) => {
      await openedWith(plumCream);
      fetchMock.mockImplementationOnce(respond);

      await expect(saveTheme(client, terracottaMist)).rejects.toBeInstanceOf(Error);
      expect(themeState()?.data).toEqual(plumCream);
      expect(readRememberedTheme()).toEqual(plumCream);

      fetchMock.mockImplementationOnce(async () => json(terracottaMist));
      await saveTheme(client, terracottaMist);
      expect(themeState()?.data).toEqual(terracottaMist);
      expect(readRememberedTheme()).toEqual(terracottaMist);
    },
  );

  it("화면이 없어도(떠난 뒤 끝난 저장) 성공은 새 값, 실패는 그대로 남고 저장 중을 키로 알 수 있다", async () => {
    await openedWith(plumCream);
    const { promise: held, resolve: release } = Promise.withResolvers<void>();
    fetchMock.mockImplementationOnce(async () => {
      await held;
      return json(terracottaMist);
    });
    // 화면 없이 mutation만 돌린다
    const saving = client.getMutationCache().build(client, {
      mutationKey: settingsMutationKeys.saveTheme(),
      mutationFn: (theme: ThemeSetting) => saveTheme(client, theme),
    });

    const done = saving.execute(terracottaMist);
    expect(client.isMutating({ mutationKey: settingsMutationKeys.all() })).toBe(1);
    release();
    await done;
    expect(client.isMutating({ mutationKey: settingsMutationKeys.all() })).toBe(0);
    expect(themeState()?.data).toEqual(terracottaMist);
    expect(readRememberedTheme()).toEqual(terracottaMist);

    fetchMock.mockImplementationOnce(async () => json({}, 500));
    const failing = client.getMutationCache().build(client, {
      mutationKey: settingsMutationKeys.saveTheme(),
      mutationFn: (theme: ThemeSetting) => saveTheme(client, theme),
    });
    await expect(failing.execute(plumCream)).rejects.toBeInstanceOf(Error);
    expect(themeState()?.data).toEqual(terracottaMist);
    expect(readRememberedTheme()).toEqual(terracottaMist);
  });
});
