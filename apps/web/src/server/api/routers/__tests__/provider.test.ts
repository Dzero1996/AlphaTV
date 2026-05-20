import { describe, it, expect } from "vitest";

describe("provider router", () => {
  it("router 定义可以正常导入", async () => {
    const { providerRouter } = await import("../provider");
    expect(providerRouter).toBeDefined();
  });
});
