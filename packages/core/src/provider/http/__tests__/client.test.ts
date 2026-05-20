import { describe, it, expect, vi } from "vitest";
import { ProviderHttpClient } from "../client";

describe("ProviderHttpClient", () => {
  it("POST JSON 请求并返回解析后的数据", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: () => Promise.resolve({ result: "success" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new ProviderHttpClient({
      baseUrl: "https://api.example.com/v1",
      headers: { Authorization: "Bearer test-key" },
    });

    const result = await client.post<{ result: string }>("/chat", { prompt: "hello" });

    expect(result).toEqual({ result: "success" });
    expect(mockFetch).toHaveBeenCalledWith(
      "https://api.example.com/v1/chat",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer test-key",
          "Content-Type": "application/json",
        }),
        body: JSON.stringify({ prompt: "hello" }),
      })
    );
  });

  it("GET 请求返回正确数据", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: () => Promise.resolve({ data: [1, 2, 3] }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new ProviderHttpClient({ baseUrl: "https://api.example.com" });
    const result = await client.get<{ data: number[] }>("/items");

    expect(result).toEqual({ data: [1, 2, 3] });
    expect(mockFetch).toHaveBeenCalledWith(
      "https://api.example.com/items",
      expect.objectContaining({ method: "GET" })
    );
  });

  it("单次请求 headers 与默认 headers 合并", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: () => Promise.resolve({}),
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new ProviderHttpClient({
      baseUrl: "https://api.example.com",
      headers: { "X-Default": "1" },
    });

    await client.post("/test", {}, { headers: { "X-Extra": "2" } });

    const callHeaders = mockFetch.mock.calls[0]![1]!.headers as Record<string, string>;
    expect(callHeaders["X-Default"]).toBe("1");
    expect(callHeaders["X-Extra"]).toBe("2");
  });

  it("网络错误正确抛出", async () => {
    const mockFetch = vi.fn().mockRejectedValue(new Error("Connection refused"));
    vi.stubGlobal("fetch", mockFetch);

    const client = new ProviderHttpClient({ baseUrl: "https://api.example.com" });
    await expect(client.post("/test", {})).rejects.toThrow("Connection refused");
  });
});
