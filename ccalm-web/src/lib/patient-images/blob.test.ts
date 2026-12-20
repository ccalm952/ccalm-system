import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  forgetPatientImage,
  loadPatientImageUrl,
  peekDecodedPatientImageUrl,
  peekPatientImageUrl,
} from "./blob";

describe("loadPatientImageUrl", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", {
      getItem: () => "token",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        blob: async () => new Blob(["thumb"]),
      })),
    );
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:thumb"),
      revokeObjectURL: vi.fn(),
    });
  });

  afterEach(() => {
    forgetPatientImage(7);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("同一张图的缩略图只请求一次", async () => {
    const first = await loadPatientImageUrl(7, "thumb");
    const second = await loadPatientImageUrl(7, "thumb");
    expect(first).toBe("blob:thumb");
    expect(second).toBe(first);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      "/api/patient-images/7/thumb",
      expect.any(Object),
    );
  });

  it("删除后再次加载会重新请求", async () => {
    await loadPatientImageUrl(7, "thumb");
    forgetPatientImage(7);
    await loadPatientImageUrl(7, "thumb");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("加载完成后可以同步取出缓存地址", async () => {
    expect(peekPatientImageUrl(7, "thumb")).toBeNull();
    await loadPatientImageUrl(7, "thumb");
    expect(peekPatientImageUrl(7, "thumb")).toBe("blob:thumb");
    expect(peekDecodedPatientImageUrl(7, "thumb")).toBeNull();
  });
});
