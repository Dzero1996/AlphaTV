import { describe, it, expect } from "vitest";
import { ProviderError, isOk, isErr, type Result } from "../errors";

describe("ProviderError", () => {
  it("创建具有正确属性的 ProviderError", () => {
    const err = new ProviderError("Auth failed", {
      code: "AUTH", status: 401, providerId: "openai", retryable: false,
    });
    expect(err.message).toBe("Auth failed");
    expect(err.code).toBe("AUTH");
    expect(err.status).toBe(401);
    expect(err.providerId).toBe("openai");
    expect(err.retryable).toBe(false);
    expect(err.name).toBe("ProviderError");
  });

  it("retryable 默认为 false", () => {
    const err = new ProviderError("Something broke", { code: "UNKNOWN", providerId: "test" });
    expect(err.retryable).toBe(false);
  });
});

describe("Result 辅助函数", () => {
  it("isOk 对 ok 结果返回 true 并收窄类型", () => {
    const r: Result<string> = { ok: true, data: "hello" };
    expect(isOk(r)).toBe(true);
    if (isOk(r)) {
      expect(r.data.length).toBe(5);
    }
  });

  it("isOk 对 error 结果返回 false", () => {
    const r: Result<string> = {
      ok: false,
      error: new ProviderError("fail", { code: "UNKNOWN", providerId: "x" }),
    };
    expect(isOk(r)).toBe(false);
  });

  it("isErr 对 error 结果返回 true 并收窄类型", () => {
    const r: Result<string> = {
      ok: false,
      error: new ProviderError("fail", { code: "NETWORK", providerId: "x" }),
    };
    expect(isErr(r)).toBe(true);
    if (isErr(r)) {
      expect(r.error.code).toBe("NETWORK");
    }
  });
});
