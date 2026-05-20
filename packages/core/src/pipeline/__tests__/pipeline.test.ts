import { describe, it, expect, vi } from "vitest";
import { ScriptStep } from "../steps/script.step";
import { StoryboardStep } from "../steps/storyboard.step";
import { ProviderRegistry } from "../../provider/registry";
import { Capability, LLMCapability, TextToImageCapability, AIProvider, ProviderAdapter } from "../../provider/types";
import { ProviderError } from "../../provider/errors";
import type { PipelineContext, PipelineStore, Script, Storyboard } from "../types";
import { VideoPipeline, createPipelineStore } from "../pipeline";
import { z } from "zod";

function createMockStore(): PipelineStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get<T>(key: string): T | undefined { return data.get(key) as T | undefined; },
    set<T>(key: string, value: T): void { data.set(key, value); },
  };
}

function createMockContext(overrides?: Partial<PipelineContext>): PipelineContext {
  return {
    providers: new ProviderRegistry(),
    store: createMockStore(),
    onProgress: vi.fn(),
    ...overrides,
  };
}

describe("ScriptStep", () => {
  it("空 prompt 返回 VALIDATION 错误", async () => {
    const step = new ScriptStep();
    const ctx = createMockContext();
    const result = await step.execute({ prompt: "" }, ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("VALIDATION");
    }
  });

  it("有效输入时调用 LLM 生成剧本", async () => {
    const mockLLM: LLMCapability = {
      capability: Capability.LLM,
      async complete() {
        const script = {
          title: "Test Story",
          lines: [
            { narration: "Scene 1", visualDescription: "A sunny day", durationMs: 5000 },
          ],
        };
        return { ok: true, data: JSON.stringify(script) };
      },
      async completeStructured<T>() {
        return { ok: true, data: {} as T };
      },
    };

    const registry = new ProviderRegistry();
    const mockProvider: AIProvider = {
      id: "test-llm", name: "Test", description: "", category: "llm",
      capabilities: [Capability.LLM],
      configSchema: z.object({ apiKey: z.string() }),
      configFields: [],
    };
    registry.register(mockProvider, () => ({
      provider: mockProvider,
      capabilities: [mockLLM],
      getCapability: (() => mockLLM) as ProviderAdapter["getCapability"],
    }));

    const step = new ScriptStep();
    const ctx = createMockContext({ providers: registry });
    const result = await step.execute({ prompt: "A story about a cat" }, ctx);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.title).toBeDefined();
      expect(result.data.lines.length).toBeGreaterThan(0);
    }
  });
});

describe("StoryboardStep", () => {
  it("空 frames 返回 VALIDATION 错误", async () => {
    const step = new StoryboardStep();
    const ctx = createMockContext();
    const result = await step.execute({ title: "", lines: [] }, ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("VALIDATION");
    }
  });

  it("有效 script 时为每行生成图片", async () => {
    const mockT2I: TextToImageCapability = {
      capability: Capability.TextToImage,
      async generateImage() {
        return { ok: true, data: { id: "img1", status: "completed" as const, outputUrls: ["https://example.com/img.png"] } };
      },
    };

    const registry = new ProviderRegistry();
    const mockProvider: AIProvider = {
      id: "test-img", name: "TestImg", description: "", category: "image",
      capabilities: [Capability.TextToImage],
      configSchema: z.object({ apiKey: z.string() }),
      configFields: [],
    };
    registry.register(mockProvider, () => ({
      provider: mockProvider,
      capabilities: [mockT2I],
      getCapability: (() => mockT2I) as ProviderAdapter["getCapability"],
    }));

    const script: Script = {
      title: "Test",
      lines: [
        { narration: "Scene 1", visualDescription: "A sunny beach", durationMs: 5000 },
      ],
    };

    const step = new StoryboardStep();
    const ctx = createMockContext({ providers: registry });
    const result = await step.execute(script, ctx);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.frames.length).toBe(1);
      expect(result.data.frames[0]!.imageUrl).toBe("https://example.com/img.png");
    }
  });
});

describe("VideoPipeline", () => {
  it("空 prompt 时在 ScriptStep 失败", async () => {
    const pipeline = new VideoPipeline();
    const ctx = {
      providers: new ProviderRegistry(),
      store: createPipelineStore(),
      onProgress: vi.fn(),
    };
    const result = await pipeline.run({ prompt: "" }, ctx);
    expect(result.ok).toBe(false);
  });

  it("通过 signal 中止管道", async () => {
    const controller = new AbortController();
    const pipeline = new VideoPipeline();
    const ctx = {
      providers: new ProviderRegistry(),
      store: createPipelineStore(),
      onProgress: vi.fn(),
      signal: controller.signal,
    };
    controller.abort();
    const result = await pipeline.run({ prompt: "test" }, ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.message).toContain("aborted");
    }
  });
});
