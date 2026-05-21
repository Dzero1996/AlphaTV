import { describe, it, expect } from "vitest";
import { logger } from "../logger";

describe("logger", () => {
  it("info 日志不会抛出异常", () => {
    expect(() => logger.info("test message")).not.toThrow();
  });

  it("error 日志带元数据不会抛出异常", () => {
    expect(() =>
      logger.error("something failed", { code: "TEST", status: 500 })
    ).not.toThrow();
  });

  it("debug 日志不会抛出异常", () => {
    expect(() => logger.debug("debug message")).not.toThrow();
  });

  it("warn 日志不会抛出异常", () => {
    expect(() => logger.warn("warning message", { hint: "check config" })).not.toThrow();
  });
});
