import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchAiStatusMock = vi.fn();

vi.mock("@/lib/ai/client", () => ({
  fetchAiStatus: (...args: unknown[]) => fetchAiStatusMock(...args),
}));

vi.mock("@/data/demoSeed", () => ({
  isLocalDemoMode: () => false,
}));

vi.mock("@/data/provider", () => ({
  useAuth: () => ({ mode: "firebase", user: { uid: "uid-1" }, loading: false }),
  useData: () => ({ settings: { ai: { enabled: true } } }),
}));

import { fetchStatusOnce } from "./useAiAvailable";

describe("fetchStatusOnce", () => {
  beforeEach(() => {
    fetchAiStatusMock.mockReset();
  });

  it("does not cache transient null failures so the next call retries", async () => {
    fetchAiStatusMock.mockResolvedValueOnce(null).mockResolvedValueOnce(true);

    expect(await fetchStatusOnce("uid-transient")).toBe(false);
    expect(await fetchStatusOnce("uid-transient")).toBe(true);
    expect(fetchAiStatusMock).toHaveBeenCalledTimes(2);
  });

  it("caches definitive boolean results per uid", async () => {
    fetchAiStatusMock.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    expect(await fetchStatusOnce("uid-cached-1")).toBe(true);
    expect(await fetchStatusOnce("uid-cached-1")).toBe(true);
    expect(await fetchStatusOnce("uid-cached-2")).toBe(false);
    expect(fetchAiStatusMock).toHaveBeenCalledTimes(2);
  });
});
