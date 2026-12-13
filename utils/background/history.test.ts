import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const mockRun = { result: undefined as unknown, onRun: undefined as undefined | (() => void) };

jest.mock("react-native-mmkv", () => ({
  createMMKV: () => {
    const store = new Map<string, unknown>();
    return {
      getString: (key: string) => store.get(key) as string | undefined,
      getBoolean: (key: string) => store.get(key) as boolean | undefined,
      set: (key: string, value: unknown) => store.set(key, value),
      remove: (key: string) => store.delete(key),
    };
  },
}));
jest.mock("@getpapillon/papillonkit", () => ({ features: { backgroundRefresh: true } }));
jest.mock("@/utils/logger/logger", () => ({ log: () => {}, warn: () => {} }));
jest.mock("@/services/background/refresh", () => ({
  runBackgroundRefresh: async () => {
    mockRun.onRun?.();
    if (mockRun.result instanceof Error) {
      throw mockRun.result;
    }
    return mockRun.result;
  },
}));

import { clearRefreshHistory, getRefreshHistory, updateRefreshRecord } from "./history";
import { performBackgroundRefresh } from "./useBackgroundRefresh";

const step = (name: string, ok = true, error?: string) => ({ name, ms: 120, ok, ...(error ? { error } : {}) });

beforeEach(() => {
  clearRefreshHistory();
  mockRun.onRun = undefined;
});

describe("background refresh history", () => {
  it("records a successful refresh with its steps", async () => {
    mockRun.result = { success: true, steps: [step("Connexion"), step("Actualités")] };
    await expect(performBackgroundRefresh("a", "ios", Date.now() + 30_000, () => false)).resolves.toBe(true);
    const [record] = getRefreshHistory();
    expect(record).toEqual(expect.objectContaining({ id: "a", trigger: "ios", outcome: "done" }));
    expect(record.steps.map(item => item.name)).toEqual(["Connexion", "Actualités"]);
    expect(record.finishedAt).toBeGreaterThanOrEqual(record.startedAt);
  });

  it("explains why a refresh stopped", async () => {
    mockRun.result = { success: false, stoppedBy: "deadline", steps: [step("Connexion")] };
    await performBackgroundRefresh("b", "ios", Date.now(), () => true);
    mockRun.result = { success: false, stoppedBy: "error", steps: [step("Notes", false, "Error: 500")] };
    await performBackgroundRefresh("c", "manual", Date.now(), () => false);
    mockRun.result = { success: false, stoppedBy: "noAccount", steps: [] };
    await performBackgroundRefresh("d", "ios", Date.now(), () => false);

    const byId = Object.fromEntries(getRefreshHistory().map(record => [record.id, record]));
    expect(byId.b.outcome).toBe("stopped");
    expect(byId.c).toEqual(expect.objectContaining({ outcome: "failed", detail: "Error: 500" }));
    expect(byId.d.outcome).toBe("skipped");
  });

  it("keeps the expiry iOS reported while the refresh was running", async () => {
    mockRun.result = { success: false, stoppedBy: "deadline", steps: [] };
    mockRun.onRun = () => updateRefreshRecord("e", { outcome: "expired", detail: "iOS a repris la main avant la fin" });
    await performBackgroundRefresh("e", "ios", Date.now(), () => true);
    expect(getRefreshHistory()[0]).toEqual(expect.objectContaining({ outcome: "expired" }));
  });

  it("records a crash as a failure instead of throwing", async () => {
    mockRun.result = new Error("boom");
    await expect(performBackgroundRefresh("f", "ios", Date.now(), () => false)).resolves.toBe(false);
    expect(getRefreshHistory()[0]).toEqual(expect.objectContaining({ outcome: "failed", detail: "Error: boom" }));
  });

  it("returns the same snapshot until something changes", async () => {
    mockRun.result = { success: true, steps: [] };
    await performBackgroundRefresh("g", "ios", Date.now(), () => false);
    const first = getRefreshHistory();
    expect(getRefreshHistory()).toBe(first);
    await performBackgroundRefresh("h", "ios", Date.now(), () => false);
    expect(getRefreshHistory()).not.toBe(first);
  });

  it("keeps the 30 latest refreshes, newest first", async () => {
    mockRun.result = { success: true, steps: [] };
    for (let index = 0; index < 35; index++) {
      await performBackgroundRefresh(`r${index}`, "ios", Date.now(), () => false);
    }
    const history = getRefreshHistory();
    expect(history).toHaveLength(30);
    expect(history[0].id).toBe("r34");
  });
});
