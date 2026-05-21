# 架构重构实现计划 v2

> **给执行者:** 必需子技能：使用 superpowers:subagent-driven-development（推荐）或 superpowers:executing-plans 逐任务实现。步骤使用 `- [ ]` checkbox 语法追踪。

**目标:** 按两幕 6 阶段重构 AlphaTV monorepo — 第一幕打地基（类型安全、共享 HTTP、统一错误处理），第二幕建管线（Pipeline Engine、状态管理、测试+CI）。

**架构:** 阶段 1→2→3 严格顺序（层层依赖）。阶段 4→5→6 在阶段 3 后顺序执行（pipeline engine 依赖 HTTP client 和 error handling）。全过程 TDD：先写失败测试，再实现，再验证。

**核心变化（v1→v2）:** 14 个适配器精简到 5 个 + 新增 Pipeline Engine + 状态管理围绕管线执行重构。

**技术栈:** TypeScript 5.6, Zod 3.23, Zustand 5, Vitest 4.1, pnpm 10, Turborepo, React Flow (@xyflow/react)

---

## 第一幕：架构底座（阶段 1-3）

---

### 任务 1.1: 给 AIProvider 和 AdapterFactory 加泛型

**文件:**
- 修改: `packages/core/src/provider/types.ts`

- [ ] **步骤 1: 给类型定义加泛型参数**

修改 `packages/core/src/provider/types.ts`，将：

```ts
// 之前:
export interface AIProvider {
  id: string;
  name: string;
  description: string;
  category: "image" | "video" | "llm" | "multimodal" | "audio" | "local";
  capabilities: Capability[];
  configSchema: z.ZodSchema;
  configFields: ConfigField[];
}

export interface ProviderAdapter {
  readonly provider: AIProvider;
  readonly capabilities: ProviderCapability[];
  getCapability<T extends ProviderCapability>(type: Capability): T | undefined;
}
```

替换为：

```ts
export interface AIProvider<S extends z.ZodSchema = z.ZodSchema> {
  id: string;
  name: string;
  description: string;
  category: "image" | "video" | "llm" | "multimodal" | "audio" | "local";
  capabilities: Capability[];
  configSchema: S;
  configFields: ConfigField[];
}

// 新增：泛型适配器工厂类型
export type AdapterFactory<S extends z.ZodSchema = z.ZodSchema> = (
  config: z.infer<S>
) => ProviderAdapter;

export interface ProviderAdapter {
  readonly provider: AIProvider;
  readonly capabilities: ProviderCapability[];
  getCapability<T extends ProviderCapability>(type: Capability): T | undefined;
}
```

默认泛型参数 `= z.ZodSchema` 确保现有代码向后兼容。

- [ ] **步骤 2: 验证类型编译**

运行: `cd packages/core && pnpm run typecheck`
预期: PASS（无类型错误）

- [ ] **步骤 3: 提交**

```bash
git add packages/core/src/provider/types.ts
git commit -m "feat(core): add generic type parameter to AIProvider and AdapterFactory

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 1.2: 泛型化 ProviderRegistry

**文件:**
- 修改: `packages/core/src/provider/registry.ts`
- 创建: `packages/core/src/provider/__tests__/registry.test.ts`

- [ ] **步骤 1: 编写失败测试**

创建 `packages/core/src/provider/__tests__/registry.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { z } from "zod";
import { ProviderRegistry } from "../registry";
import { AIProvider, Capability, ProviderAdapter } from "../types";

const testProvider: AIProvider<z.ZodObject<{ apiKey: z.ZodString }>> = {
  id: "test",
  name: "Test",
  description: "Test provider",
  category: "llm",
  capabilities: [Capability.LLM],
  configSchema: z.object({ apiKey: z.string().min(1) }),
  configFields: [{ key: "apiKey", label: "API Key", type: "password", required: true }],
};

function createAdapter(config: { apiKey: string }): ProviderAdapter {
  return {
    provider: testProvider,
    capabilities: [],
    getCapability() { return undefined; },
  };
}

describe("ProviderRegistry", () => {
  it("注册时无需类型强转即可通过编译", () => {
    const registry = new ProviderRegistry();
    registry.register(testProvider, createAdapter);  // ← 关键：编译期类型匹配
    expect(registry.getProvider("test")).toBe(testProvider);
  });

  it("重复注册应抛出错误", () => {
    const registry = new ProviderRegistry();
    registry.register(testProvider, createAdapter);
    expect(() => registry.register(testProvider, createAdapter)).toThrow(
      'Provider "test" is already registered'
    );
  });

  it("为未注册 provider 创建 adapter 应抛错", () => {
    const registry = new ProviderRegistry();
    expect(() => registry.createAdapter("nonexistent", {})).toThrow(
      'No adapter factory registered for provider "nonexistent"'
    );
  });

  it("按能力筛选提供者", () => {
    const registry = new ProviderRegistry();
    registry.register(testProvider, createAdapter);
    const llmProviders = registry.listByCapability(Capability.LLM);
    expect(llmProviders).toHaveLength(1);
    expect(llmProviders[0]!.id).toBe("test");

    const imageProviders = registry.listByCapability(Capability.TextToImage);
    expect(imageProviders).toHaveLength(0);
  });
});
```

- [ ] **步骤 2: 运行确认失败**

运行: `cd packages/core && pnpm run test -- --run`
预期: FAIL — `ProviderRegistry` 未作为 class 导出

- [ ] **步骤 3: 改造 registry — 导出 class + 泛型 register**

修改 `packages/core/src/provider/registry.ts`:

```ts
import {
  AIProvider,
  Capability,
  ProviderAdapter,
  ProviderCapability,
  AdapterFactory,
} from "./types";
import { z } from "zod";

export class ProviderRegistry {
  private providers = new Map<string, AIProvider>();
  private factories = new Map<string, AdapterFactory>();

  register<S extends z.ZodSchema>(
    provider: AIProvider<S>,
    factory: AdapterFactory<S>
  ): void {
    if (this.providers.has(provider.id)) {
      throw new Error(`Provider "${provider.id}" is already registered`);
    }
    this.providers.set(provider.id, provider);
    this.factories.set(provider.id, factory);
  }

  getProvider(id: string): AIProvider | undefined {
    return this.providers.get(id);
  }

  createAdapter(id: string, config: unknown): ProviderAdapter {
    const factory = this.factories.get(id);
    if (!factory) {
      throw new Error(`No adapter factory registered for provider "${id}"`);
    }
    return factory(config);
  }

  listByCapability(capability: Capability): AIProvider[] {
    return Array.from(this.providers.values()).filter((p) =>
      p.capabilities.includes(capability)
    );
  }

  listAll(): AIProvider[] {
    return Array.from(this.providers.values());
  }

  getAdapterCapability<T extends ProviderCapability>(
    providerId: string,
    capability: Capability,
    config: unknown
  ): T {
    const adapter = this.createAdapter(providerId, config);
    const cap = adapter.getCapability<T>(capability);
    if (!cap) {
      throw new Error(
        `Provider "${providerId}" does not support capability "${capability}"`
      );
    }
    return cap;
  }
}

export const providerRegistry = new ProviderRegistry();
```

- [ ] **步骤 4: 运行测试确认通过**

运行: `cd packages/core && pnpm run test -- --run`
预期: 4 tests PASS

- [ ] **步骤 5: 提交**

```bash
git add packages/core/src/provider/registry.ts packages/core/src/provider/__tests__/registry.test.ts
git commit -m "feat(core): make ProviderRegistry generic with typed register()

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 1.3: 删除 9 个非核心适配器

**文件:**
- 删除: 9 个适配器文件
- 修改: `packages/core/src/provider/adapters/index.ts`

要删除的适配器（可从 git history 恢复，在 CHANGELOG 中说明）:
- `packages/core/src/provider/adapters/anthropic.adapter.ts`
- `packages/core/src/provider/adapters/custom.adapter.ts`
- `packages/core/src/provider/adapters/ollama.adapter.ts`
- `packages/core/src/provider/adapters/local-tts.adapter.ts`
- `packages/core/src/provider/adapters/tongyi.adapter.ts`
- `packages/core/src/provider/adapters/zhipu.adapter.ts`
- `packages/core/src/provider/adapters/kimi.adapter.ts`
- `packages/core/src/provider/adapters/qianfan.adapter.ts`
- `packages/core/src/provider/adapters/minimax.adapter.ts`

- [ ] **步骤 1: 删除 9 个适配器文件**

```bash
cd packages/core/src/provider/adapters
rm anthropic.adapter.ts
rm custom.adapter.ts
rm ollama.adapter.ts
rm local-tts.adapter.ts
rm tongyi.adapter.ts
rm zhipu.adapter.ts
rm kimi.adapter.ts
rm qianfan.adapter.ts
rm minimax.adapter.ts
```

- [ ] **步骤 2: 更新 adapters/index.ts — 移除 9 个注册项**

在 `packages/core/src/provider/adapters/index.ts` 中删除对应的 import 和 `providerRegistry.register()` 调用。保留 5 个核心适配器的注册：
- `openai` — LLM + TextToImage
- `deepseek` — LLM
- `replicate` — TextToImage + ImageToVideo
- `fal` — TextToImage + ImageToVideo
- `comfyui` — TextToImage + ImageToVideo (自部署)

- [ ] **步骤 3: 验证类型检查通过**

运行: `cd packages/core && pnpm run typecheck`
预期: PASS — 未引用的 import 全部清除

- [ ] **步骤 4: 运行现有测试**

运行: `cd packages/core && pnpm run test -- --run`
预期: 4 个 registry 测试 PASS

- [ ] **步骤 5: 提交**

```bash
git add packages/core/src/provider/adapters/
git commit -m "refactor(core): remove 9 non-core adapters, keep 5 core adapters

Removed: anthropic, custom, ollama, local-tts, tongyi, zhipu, kimi, qianfan, minimax
Kept: openai, deepseek, replicate, fal, comfyui
All removed adapters restorable from git history.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 1.4: 移除 5 个核心适配器中的 as any + 验证能力覆盖

**文件:**
- 修改: `packages/core/src/provider/adapters/index.ts`
- 修改: `packages/core/src/provider/adapters/openai.adapter.ts`
- 修改: `packages/core/src/provider/adapters/deepseek.adapter.ts`
- 修改: `packages/core/src/provider/adapters/replicate.adapter.ts`
- 修改: `packages/core/src/provider/adapters/fal.adapter.ts`
- 修改: `packages/core/src/provider/adapters/comfyui.adapter.ts`

- [ ] **步骤 1: 移除 adapters/index.ts 中所有 as any**

在 `packages/core/src/provider/adapters/index.ts` 中：

```ts
// 之前:
providerRegistry.register(openAIProvider, (cfg: any) => createOpenAIAdapter(cfg as any));

// 之后:
providerRegistry.register(openAIProvider, createOpenAIAdapter);
```

对 5 个核心适配器全部应用。泛型 `register<S>()` 已确保类型匹配，无需强转。

- [ ] **步骤 2: 移除各适配器文件中的 as any**

检查每个适配器文件，移除内部 `as any` 类型强转。工厂函数签名已与 schema 类型一致。

- [ ] **步骤 3: 验证能力覆盖矩阵**

确认 5 个适配器声明了正确的能力集合：

| 适配器 | LLM | TextToImage | ImageToVideo | Streaming |
|--------|:---:|:----------:|:------------:|:---------:|
| OpenAI | ✓ | ✓ (DALL-E) | - | ✓ |
| DeepSeek | ✓ | - | - | ✓ |
| Replicate | - | ✓ (SD/SDXL) | ✓ | ✓ |
| fal.ai | - | ✓ (Flux) | ✓ | ✓ |
| ComfyUI | - | ✓ | ✓ | - |

检查每个适配器文件的 capabilities 数组与上表一致。

- [ ] **步骤 4: 验证 config schema 包含 streaming、timeout、retry 选项**

确认每个适配器的 configSchema 包含或准备好扩展字段：
- `timeoutMs?: number`
- `maxRetries?: number`

（如当前未实现，至少保留 schema 占位以便阶段 2-3 使用）

- [ ] **步骤 5: 验证类型检查通过**

运行: `cd packages/core && pnpm run typecheck`
预期: PASS — 零 as any，零类型错误

- [ ] **步骤 6: 运行测试**

运行: `cd packages/core && pnpm run test -- --run`
预期: 4 个 registry 测试 PASS

- [ ] **步骤 7: 提交**

```bash
git add packages/core/src/provider/adapters/
git commit -m "fix(core): remove all as any from 5 core adapters, verify capability matrix

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 2.1: 创建 ProviderHttpClient

**文件:**
- 创建: `packages/core/src/provider/http/types.ts`
- 创建: `packages/core/src/provider/http/client.ts`
- 创建: `packages/core/src/provider/http/index.ts`
- 创建: `packages/core/src/provider/http/__tests__/client.test.ts`

- [ ] **步骤 1: 编写失败测试**

创建 `packages/core/src/provider/http/__tests__/client.test.ts`:

```ts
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
```

- [ ] **步骤 2: 运行确认失败**

运行: `cd packages/core && pnpm run test -- --run`
预期: FAIL — `ProviderHttpClient` 不存在

- [ ] **步骤 3: 创建 http/types.ts**

```ts
export interface HttpClientOptions {
  baseUrl: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export interface RequestOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
}
```

- [ ] **步骤 4: 创建 http/client.ts**

```ts
import { HttpClientOptions, RequestOptions } from "./types";

export class ProviderHttpClient {
  private baseUrl: string;
  private defaultHeaders: Record<string, string>;
  private timeoutMs: number;

  constructor(opts: HttpClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/$/, "");
    this.defaultHeaders = opts.headers ?? {};
    this.timeoutMs = opts.timeoutMs ?? 30_000;
  }

  async post<T>(path: string, body: unknown, opts?: RequestOptions): Promise<T> {
    return this.request<T>(path, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json", ...opts?.headers },
      timeoutMs: opts?.timeoutMs,
    });
  }

  async get<T>(path: string, opts?: RequestOptions): Promise<T> {
    return this.request<T>(path, {
      method: "GET",
      headers: opts?.headers,
      timeoutMs: opts?.timeoutMs,
    });
  }

  async upload(path: string, formData: FormData, opts?: RequestOptions): Promise<unknown> {
    return this.request(path, {
      method: "POST",
      body: formData,
      timeoutMs: opts?.timeoutMs,
    });
  }

  async stream<T>(
    path: string, body: unknown, onChunk: (chunk: T) => void, opts?: RequestOptions
  ): Promise<void> {
    const url = this.buildUrl(path);
    const headers = this.mergeHeaders({ "Content-Type": "application/json", ...opts?.headers });
    const timeoutMs = opts?.timeoutMs ?? this.timeoutMs;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: "POST", headers, body: JSON.stringify(body), signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        throw new Error(`HTTP ${response.status}: ${await response.text()}`);
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith("data: ")) continue;
          const data = trimmed.slice(6);
          if (data === "[DONE]") return;
          try { onChunk(JSON.parse(data) as T); } catch { /* skip */ }
        }
      }
    } finally {
      clearTimeout(timer);
    }
  }

  private async request<T>(
    path: string,
    opts: { method: string; body?: BodyInit; headers?: Record<string, string>; timeoutMs?: number }
  ): Promise<T> {
    const url = this.buildUrl(path);
    const headers = this.mergeHeaders(opts.headers);
    const timeoutMs = opts.timeoutMs ?? this.timeoutMs;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: opts.method, headers, body: opts.body, signal: controller.signal,
      });
      if (!response.ok) {
        const bodyText = await response.text().catch(() => "");
        throw new Error(`HTTP ${response.status}: ${bodyText}`);
      }
      return (await response.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  private buildUrl(path: string): string {
    const sep = path.startsWith("/") ? "" : "/";
    return `${this.baseUrl}${sep}${path}`;
  }

  private mergeHeaders(extra?: Record<string, string>): Record<string, string> {
    const merged: Record<string, string> = { ...this.defaultHeaders };
    if (extra) {
      for (const [key, value] of Object.entries(extra)) {
        if (value !== undefined) merged[key] = value;
      }
    }
    return merged;
  }
}
```

- [ ] **步骤 5: 创建 http/index.ts**

```ts
export { ProviderHttpClient } from "./client";
export type { HttpClientOptions, RequestOptions } from "./types";
```

- [ ] **步骤 6: 运行测试确认通过**

运行: `cd packages/core && pnpm run test -- --run`
预期: 8 个测试全部 PASS（4 registry + 4 http client）

- [ ] **步骤 7: 提交**

```bash
git add packages/core/src/provider/http/
git commit -m "feat(core): add ProviderHttpClient — shared HTTP layer for adapters

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 2.2: 迁移 OpenAI 和 DeepSeek 适配器到 ProviderHttpClient

**文件:**
- 修改: `packages/core/src/provider/adapters/openai.adapter.ts`
- 修改: `packages/core/src/provider/adapters/deepseek.adapter.ts`

- [ ] **步骤 1: 改造 OpenAI 适配器**

用 `ProviderHttpClient` 替换所有原始 `fetch` 调用：

```ts
// 在 createOpenAIAdapter 函数体内初始化 client:
const client = new ProviderHttpClient({
  baseUrl,
  headers: { Authorization: `Bearer ${config.apiKey}` },
});

// LLM complete — 之后:
const data = await client.post<{ choices: Array<{ message: { content: string } }> }>(
  "/chat/completions", { model, messages, max_tokens, temperature }
);
return data.choices[0]?.message.content ?? "";

// DALL-E — 同样用 client.post:
const data = await client.post<{ data: Array<{ url: string }> }>(
  "/images/generations", { prompt, n: 1, size, response_format: "url" }
);
return { id: crypto.randomUUID(), status: "completed", outputUrls: data.data.map(d => d.url) };
```

- [ ] **步骤 2: 改造 DeepSeek 适配器**

DeepSeek 是 OpenAI 兼容 API，模式完全一致。创建 `ProviderHttpClient`，替换 fetch。区别仅在于默认 model 为 `"deepseek-chat"`。

- [ ] **步骤 3: 验证类型检查**

运行: `cd packages/core && pnpm run typecheck`
预期: PASS

- [ ] **步骤 4: 提交**

```bash
git add packages/core/src/provider/adapters/openai.adapter.ts packages/core/src/provider/adapters/deepseek.adapter.ts
git commit -m "refactor(core): migrate OpenAI and DeepSeek adapters to ProviderHttpClient

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 2.3: 迁移 Replicate、fal.ai、ComfyUI 适配器到 ProviderHttpClient

**文件:**
- 修改: `packages/core/src/provider/adapters/replicate.adapter.ts`
- 修改: `packages/core/src/provider/adapters/fal.adapter.ts`
- 修改: `packages/core/src/provider/adapters/comfyui.adapter.ts`

- [ ] **步骤 1: 迁移 Replicate 适配器**

Replicate 模式：POST 创建 prediction → GET 轮询状态。用 `client.post<T>()` 创建 prediction，用 `client.get<T>()` 轮询。轮询循环保留（这是业务逻辑，不是 HTTP boilerplate）。

```ts
const client = new ProviderHttpClient({
  baseUrl: "https://api.replicate.com/v1",
  headers: { Authorization: `Token ${config.apiKey}` },
});

// 创建 prediction:
const prediction = await client.post<{ id: string; status: string }>(
  "/predictions", { version: modelVersion, input: {...} }
);

// 轮询:
const result = await client.get<{ status: string; output?: string[] }>(
  `/predictions/${prediction.id}`
);
```

- [ ] **步骤 2: 迁移 fal.ai 适配器**

fal.ai 同样是异步 API（提交 → 轮询/队列）。模式同 Replicate：

```ts
const client = new ProviderHttpClient({
  baseUrl: "https://queue.fal.run",
  headers: { Authorization: `Key ${config.apiKey}` },
});
```

- [ ] **步骤 3: 迁移 ComfyUI 适配器**

ComfyUI 是自部署到用户本地的 HTTP 服务，使用用户提供的 base URL。仍然受益于 ProviderHttpClient 的错误处理和超时：

```ts
const client = new ProviderHttpClient({
  baseUrl: config.baseUrl, // 用户自己的 ComfyUI 实例地址
  timeoutMs: config.timeoutMs ?? 120_000, // 图像生成可能较慢
});
```

- [ ] **步骤 4: 验证类型检查**

运行: `cd packages/core && pnpm run typecheck`
预期: PASS — 所有 5 个适配器通过 ProviderHttpClient 编译

- [ ] **步骤 5: 运行测试**

运行: `cd packages/core && pnpm run test -- --run`
预期: Registry + HTTP client 测试继续 PASS

- [ ] **步骤 6: 提交**

```bash
git add packages/core/src/provider/adapters/replicate.adapter.ts packages/core/src/provider/adapters/fal.adapter.ts packages/core/src/provider/adapters/comfyui.adapter.ts
git commit -m "refactor(core): migrate Replicate, fal.ai, ComfyUI adapters to ProviderHttpClient

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 3.1: 创建 ProviderError 和 Result 类型

**文件:**
- 创建: `packages/core/src/provider/errors.ts`
- 创建: `packages/core/src/provider/__tests__/errors.test.ts`
- 修改: `packages/core/src/provider/index.ts`（增加导出）

- [ ] **步骤 1: 编写失败测试**

创建 `packages/core/src/provider/__tests__/errors.test.ts`:

```ts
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
      expect(r.data.length).toBe(5); // 类型收窄生效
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
```

- [ ] **步骤 2: 运行确认失败**

运行: `cd packages/core && pnpm run test -- --run`
预期: FAIL — `ProviderError` 未定义

- [ ] **步骤 3: 实现 errors.ts**

```ts
export type ErrorCode = "NETWORK" | "AUTH" | "RATE_LIMIT" | "PROVIDER" | "VALIDATION" | "UNKNOWN";

export interface ProviderErrorOptions {
  code: ErrorCode;
  status?: number;
  providerId: string;
  retryable?: boolean;
  raw?: unknown;
}

export class ProviderError extends Error {
  readonly code: ErrorCode;
  readonly status?: number;
  readonly providerId: string;
  readonly retryable: boolean;
  readonly raw?: unknown;

  constructor(message: string, opts: ProviderErrorOptions) {
    super(message);
    this.name = "ProviderError";
    this.code = opts.code;
    this.status = opts.status;
    this.providerId = opts.providerId;
    this.retryable = opts.retryable ?? false;
    this.raw = opts.raw;
  }
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: ProviderError };

export function isOk<T>(result: Result<T>): result is { ok: true; data: T } {
  return result.ok === true;
}

export function isErr<T>(result: Result<T>): result is { ok: false; error: ProviderError } {
  return result.ok === false;
}
```

- [ ] **步骤 4: 在 provider/index.ts 中增加导出**

```ts
export * from "./errors";
export * from "./http";
```

- [ ] **步骤 5: 运行测试确认通过**

运行: `cd packages/core && pnpm run test -- --run`
预期: 全部测试 PASS（4 registry + 4 http + 5 errors = 13）

- [ ] **步骤 6: 提交**

```bash
git add packages/core/src/provider/errors.ts packages/core/src/provider/__tests__/errors.test.ts packages/core/src/provider/index.ts
git commit -m "feat(core): add ProviderError and Result<T> types

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 3.2: ProviderHttpClient 增加错误分类

**文件:**
- 修改: `packages/core/src/provider/http/client.ts`
- 修改: `packages/core/src/provider/http/__tests__/client.test.ts`

- [ ] **步骤 1: 在 client.ts 中增加 postResult、getResult 和错误分类**

```ts
import { ProviderError, type Result } from "../errors";
import type { ErrorCode } from "../errors";

// 新增方法：
async postResult<T>(path: string, body: unknown, opts?: RequestOptions): Promise<Result<T>> {
  return this.requestResult<T>(path, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", ...opts?.headers },
    timeoutMs: opts?.timeoutMs,
  });
}

async getResult<T>(path: string, opts?: RequestOptions): Promise<Result<T>> {
  return this.requestResult<T>(path, {
    method: "GET",
    headers: opts?.headers,
    timeoutMs: opts?.timeoutMs,
  });
}

private async requestResult<T>(
  path: string,
  opts: { method: string; body?: BodyInit; headers?: Record<string, string>; timeoutMs?: number }
): Promise<Result<T>> {
  try {
    const data = await this.request<T>(path, opts);
    return { ok: true, data };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = this.extractStatus(err);
    return {
      ok: false,
      error: new ProviderError(message, {
        code: this.classifyError(status),
        status,
        providerId: "unknown",
        retryable: status === 429 || status === undefined || status >= 500,
      }),
    };
  }
}

private classifyError(status?: number): ErrorCode {
  if (status === undefined) return "NETWORK";
  if (status === 401 || status === 403) return "AUTH";
  if (status === 429) return "RATE_LIMIT";
  if (status >= 400 && status < 500) return "VALIDATION";
  if (status >= 500) return "PROVIDER";
  return "UNKNOWN";
}

private extractStatus(err: unknown): number | undefined {
  if (err instanceof Error) {
    const match = /HTTP (\d+)/.exec(err.message);
    if (match) return parseInt(match[1]!, 10);
  }
  return undefined;
}
```

- [ ] **步骤 2: 增加错误分类测试**

追加到 `packages/core/src/provider/http/__tests__/client.test.ts`:

```ts
it("401 分类为 AUTH，不可重试", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
    ok: false, status: 401, text: () => Promise.resolve("Unauthorized"),
  }));
  const client = new ProviderHttpClient({ baseUrl: "https://api.example.com" });
  const result = await client.postResult("/test", {});
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.error.code).toBe("AUTH");
    expect(result.error.retryable).toBe(false);
  }
});

it("429 分类为 RATE_LIMIT，可重试", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
    ok: false, status: 429, text: () => Promise.resolve("Too Many Requests"),
  }));
  const client = new ProviderHttpClient({ baseUrl: "https://api.example.com" });
  const result = await client.postResult("/test", {});
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.error.code).toBe("RATE_LIMIT");
    expect(result.error.retryable).toBe(true);
  }
});

it("网络错误分类为 NETWORK，可重试", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("fetch failed")));
  const client = new ProviderHttpClient({ baseUrl: "https://api.example.com" });
  const result = await client.postResult("/test", {});
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.error.code).toBe("NETWORK");
    expect(result.error.retryable).toBe(true);
  }
});
```

- [ ] **步骤 3: 运行测试**

运行: `cd packages/core && pnpm run test -- --run`
预期: 16 个测试 PASS（4 registry + 4 http + 3 error classify + 5 errors）

- [ ] **步骤 4: 提交**

```bash
git add packages/core/src/provider/http/
git commit -m "feat(core): add error classification and Result-returning methods to ProviderHttpClient

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 3.3: 能力接口返回值改为 Result\<T\>

**文件:**
- 修改: `packages/core/src/provider/types.ts`

- [ ] **步骤 1: 修改所有能力接口返回值类型**

```ts
import type { Result } from "./errors";

export interface LLMCapability {
  readonly capability: Capability.LLM;
  complete(input: LLMInput): Promise<Result<string>>;
  completeStructured<T>(input: LLMStructuredInput): Promise<Result<T>>;
}

export interface TextToImageCapability {
  readonly capability: Capability.TextToImage;
  generateImage(input: TextToImageInput): Promise<Result<GenerationResult>>;
}

export interface TextToVideoCapability {
  readonly capability: Capability.TextToVideo;
  generateVideo(input: TextToVideoInput): Promise<Result<GenerationResult>>;
}

export interface ImageToVideoCapability {
  readonly capability: Capability.ImageToVideo;
  generateVideoFromImage(input: ImageToVideoInput): Promise<Result<GenerationResult>>;
}

export interface ImageToImageCapability {
  readonly capability: Capability.ImageToImage;
  generateImageFromImage(input: ImageToImageInput): Promise<Result<GenerationResult>>;
}
```

- [ ] **步骤 2: 验证类型检查在适配器上预期失败**

运行: `cd packages/core && pnpm run typecheck`
预期: FAIL — 适配器仍返回裸值而非 `Result<T>`，这符合预期

- [ ] **步骤 3: 提交**

```bash
git add packages/core/src/provider/types.ts
git commit -m "feat(core): update capability interfaces to return Result<T>

BREAKING: 所有能力方法返回值改为 Result<T>。适配器在后续提交中更新。

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 3.4: 5 个核心适配器改为返回 Result\<T\> + 更新 tRPC router

**文件:**
- 修改: `packages/core/src/provider/errors.ts`（增加 mapResult）
- 修改: 全部 5 个 `packages/core/src/provider/adapters/*.adapter.ts`
- 修改: `apps/web/src/server/api/routers/provider.ts`

- [ ] **步骤 1: 在 errors.ts 中增加 mapResult 工具函数**

```ts
export function mapResult<T, U>(result: Result<T>, fn: (data: T) => U): Result<U> {
  if (isOk(result)) {
    try {
      return { ok: true, data: fn(result.data) };
    } catch (err) {
      return {
        ok: false,
        error: new ProviderError(
          err instanceof Error ? err.message : String(err),
          { code: "UNKNOWN", providerId: "unknown" }
        ),
      };
    }
  }
  return result;
}

export async function mapResultAsync<T, U>(
  result: Result<T>, fn: (data: T) => Promise<U>
): Promise<Result<U>> {
  if (isOk(result)) {
    try {
      return { ok: true, data: await fn(result.data) };
    } catch (err) {
      return {
        ok: false,
        error: new ProviderError(
          err instanceof Error ? err.message : String(err),
          { code: "UNKNOWN", providerId: "unknown" }
        ),
      };
    }
  }
  return result;
}
```

- [ ] **步骤 2: 迁移 5 个适配器模式**

每个适配器的改动模式：

```
之前: return client.post<RawResponse>(path, body).then(data => process(data))
之后: const result = await client.postResult<RawResponse>(path, body)
      return mapResult(result, data => process(data))
```

OpenAI adapter 示例：

```ts
const llm: LLMCapability = {
  capability: Capability.LLM,
  async complete(input: LLMInput): Promise<Result<string>> {
    const result = await client.postResult<{
      choices: Array<{ message: { content: string } }>;
    }>("/chat/completions", {
      model: input.model ?? "gpt-4o",
      messages: [
        ...(input.systemPrompt ? [{ role: "system", content: input.systemPrompt }] : []),
        { role: "user", content: input.prompt },
      ],
      max_tokens: input.maxTokens ?? 4096,
      temperature: input.temperature ?? 0.7,
    });
    return mapResult(result, (data) => data.choices[0]?.message.content ?? "");
  },
};
```

对 5 个适配器全部应用此模式。

- [ ] **步骤 3: 更新 tRPC provider router 处理 Result**

```ts
import { isErr } from "@alphatv/core";

// 在调用适配器能力处：
const cap = adapter.getCapability(Capability.LLM);
if (!cap) {
  throw new TRPCError({ code: "BAD_REQUEST", message: "Capability not supported" });
}
const result = await cap.complete({ prompt: "test" });
if (isErr(result)) {
  throw new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: result.error.message,
  });
}
const text = result.data;
```

- [ ] **步骤 4: 验证类型检查通过**

运行: `cd packages/core && pnpm run typecheck && cd ../../apps/web && pnpm run typecheck`
预期: 全部 PASS

- [ ] **步骤 5: 运行测试**

运行: `cd packages/core && pnpm run test -- --run`
预期: 全部测试 PASS

- [ ] **步骤 6: 提交**

```bash
git add packages/core/src/provider/ apps/web/src/server/api/routers/provider.ts
git commit -m "refactor(core): migrate 5 core adapters to return Result<T>, update tRPC router

所有适配器统一使用 client.postResult/getResult + mapResult。不再混用 throw 和 return error。
错误分类在 HTTP 层完成，通过 Result 传播。

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

## 第二幕：视频管线（阶段 4-6）

---

### 任务 4.1: 创建 Pipeline 类型和数据模型

**文件:**
- 创建: `packages/core/src/pipeline/types.ts`

- [ ] **步骤 1: 定义 Pipeline 核心类型**

创建 `packages/core/src/pipeline/types.ts`:

```ts
import type { Result } from "../provider/errors";
import type { ProviderRegistry } from "../provider/registry";

// ── Pipeline Step ──
export interface PipelineStep<TInput, TOutput> {
  name: string;
  execute(input: TInput, ctx: PipelineContext): Promise<Result<TOutput>>;
}

// ── Pipeline Context ──
export interface PipelineContext {
  providers: ProviderRegistry;
  store: PipelineStore;
  onProgress: (step: string, pct: number) => void;
  signal?: AbortSignal;
}

export interface PipelineStore {
  get<T>(key: string): T | undefined;
  set<T>(key: string, value: T): void;
}

// ── Data Model ──
export interface ScriptInput {
  prompt: string;
  style?: string;
  shotCount?: number;
  language?: "zh" | "en";
}

export interface Script {
  title: string;
  lines: ScriptLine[];
}

export interface ScriptLine {
  narration: string;
  visualDescription: string;
  durationMs: number;
}

export interface Storyboard {
  frames: StoryboardFrame[];
}

export interface StoryboardFrame {
  line: ScriptLine;
  imageUrl: string;
  prompt: string;
  modelId: string;
}

export interface VideoClip {
  frame: StoryboardFrame;
  videoUrl: string;
  durationMs: number;
  modelId: string;
}

export interface FinalVideo {
  url: string;
  durationMs: number;
  format: "mp4";
  subtitles?: string;
}

// ── Pipeline Progress ──
export type StepStatus = "pending" | "running" | "completed" | "failed";

export interface PipelineProgress {
  currentStep: string;
  stepStatuses: Record<string, StepStatus>;
  stepProgress: Record<string, number>;
}
```

- [ ] **步骤 2: 验证类型编译**

运行: `cd packages/core && pnpm run typecheck`
预期: PASS（仅类型定义，无运行时依赖）

- [ ] **步骤 3: 提交**

```bash
git add packages/core/src/pipeline/types.ts
git commit -m "feat(core): define pipeline data model and step interfaces

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 4.2: 实现 ScriptStep 和 StoryboardStep

**文件:**
- 创建: `packages/core/src/pipeline/steps/script.step.ts`
- 创建: `packages/core/src/pipeline/steps/storyboard.step.ts`
- 创建: `packages/core/src/pipeline/__tests__/pipeline.test.ts`

- [ ] **步骤 1: 编写失败测试**

创建 `packages/core/src/pipeline/__tests__/pipeline.test.ts`:

```ts
import { describe, it, expect, vi } from "vitest";
import { ScriptStep } from "../steps/script.step";
import { StoryboardStep } from "../steps/storyboard.step";
import { ProviderRegistry } from "../../provider/registry";
import { Capability, LLMCapability, TextToImageCapability } from "../../provider/types";
import type { ScriptInput, PipelineContext, PipelineStore } from "../types";

function createMockContext(overrides?: Partial<PipelineContext>): PipelineContext {
  const store: PipelineStore = {
    data: new Map<string, unknown>(),
    get<T>(key: string): T | undefined { return this.data.get(key) as T | undefined; },
    set<T>(key: string, value: T): void { this.data.set(key, value); },
  };
  return {
    providers: new ProviderRegistry(),
    store,
    onProgress: vi.fn(),
    ...overrides,
  };
}

describe("ScriptStep", () => {
  it("输入为空 prompt 时应返回错误", async () => {
    const step = new ScriptStep();
    const ctx = createMockContext();
    const result = await step.execute({ prompt: "" }, ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("VALIDATION");
    }
  });

  it("成功生成脚本时应返回 Script 对象", async () => {
    // 注册一个 mock LLM provider
    const mockLLM: LLMCapability = {
      capability: Capability.LLM,
      async complete() {
        const script = {
          title: "测试故事",
          lines: [
            { narration: "第一幕", visualDescription: "场景描述", durationMs: 5000 },
          ],
        };
        return { ok: true, data: JSON.stringify(script) };
      },
      async completeStructured<T>() {
        return { ok: true, data: {} as T };
      },
    };

    const registry = new ProviderRegistry();
    const mockProvider = {
      id: "test-llm", name: "Test", description: "", category: "llm" as const,
      capabilities: [Capability.LLM],
      configSchema: {} as any, configFields: [],
    };
    registry.register(mockProvider as any, () => ({
      provider: mockProvider as any,
      capabilities: [mockLLM],
      getCapability: () => mockLLM,
    }));

    const step = new ScriptStep();
    const ctx = createMockContext({ providers: registry });
    const result = await step.execute({ prompt: "一个关于猫的故事" }, ctx);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.title).toBeDefined();
      expect(result.data.lines.length).toBeGreaterThan(0);
    }
  });
});

describe("StoryboardStep", () => {
  it("空 frames 时应返回错误", async () => {
    const step = new StoryboardStep();
    const ctx = createMockContext();
    const result = await step.execute({ frames: [] }, ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("VALIDATION");
    }
  });
});
```

- [ ] **步骤 2: 运行确认失败**

运行: `cd packages/core && pnpm run test -- --run`
预期: FAIL — `ScriptStep` 和 `StoryboardStep` 未实现

- [ ] **步骤 3: 实现 ScriptStep**

创建 `packages/core/src/pipeline/steps/script.step.ts`:

```ts
import { Capability } from "../../provider/types";
import { ProviderError } from "../../provider/errors";
import type { PipelineStep, ScriptInput, Script, ScriptLine, PipelineContext } from "../types";

export class ScriptStep implements PipelineStep<ScriptInput, Script> {
  name = "ScriptStep";

  async execute(input: ScriptInput, ctx: PipelineContext) {
    if (!input.prompt || input.prompt.trim().length === 0) {
      return {
        ok: false,
        error: new ProviderError("Script prompt cannot be empty", {
          code: "VALIDATION", providerId: "pipeline",
        }),
      };
    }

    const providers = ctx.providers.listByCapability(Capability.LLM);
    if (providers.length === 0) {
      return {
        ok: false,
        error: new ProviderError("No LLM provider configured", {
          code: "VALIDATION", providerId: "pipeline",
        }),
      };
    }

    const providerId = providers[0]!.id;
    ctx.onProgress(this.name, 0);

    try {
      const adapter = ctx.providers.createAdapter(providerId, {});
      const cap = adapter.getCapability<{ capability: Capability.LLM; complete: (input: any) => Promise<{ ok: boolean; data?: string; error?: any }> }>(Capability.LLM);
      if (!cap) {
        return {
          ok: false,
          error: new ProviderError(`Provider ${providerId} does not support LLM`, {
            code: "VALIDATION", providerId: "pipeline",
          }),
        };
      }

      const systemPrompt = `You are a professional storyboard script writer. Generate a storyboard script based on the user's prompt.
Output as JSON with this structure: { "title": string, "lines": Array<{ "narration": string, "visualDescription": string, "durationMs": number }> }
Language: ${input.language ?? "en"}
Target shot count: ${input.shotCount ?? 5}
${input.style ? `Style: ${input.style}` : ""}`;

      ctx.onProgress(this.name, 30);
      const result = await cap.complete({
        prompt: input.prompt,
        systemPrompt,
        temperature: 0.8,
        maxTokens: 4096,
      });

      if (!result.ok) return result;
      ctx.onProgress(this.name, 80);

      const raw = result.data;
      const parsed = JSON.parse(raw) as Script;
      const script: Script = {
        title: parsed.title ?? "Untitled",
        lines: (parsed.lines ?? []).map((line: ScriptLine) => ({
          narration: line.narration ?? "",
          visualDescription: line.visualDescription ?? "",
          durationMs: line.durationMs ?? 5000,
        })),
      };

      ctx.store.set("script", script);
      ctx.onProgress(this.name, 100);
      return { ok: true, data: script };
    } catch (err) {
      return {
        ok: false,
        error: new ProviderError(
          err instanceof Error ? err.message : "Script generation failed",
          { code: "PROVIDER", providerId, retryable: true }
        ),
      };
    }
  }
}
```

- [ ] **步骤 4: 实现 StoryboardStep**

创建 `packages/core/src/pipeline/steps/storyboard.step.ts`:

```ts
import { Capability } from "../../provider/types";
import { ProviderError } from "../../provider/errors";
import type { PipelineStep, Script, Storyboard, PipelineContext } from "../types";

export class StoryboardStep implements PipelineStep<Script, Storyboard> {
  name = "StoryboardStep";

  async execute(input: Script, ctx: PipelineContext) {
    if (!input.lines || input.lines.length === 0) {
      return {
        ok: false,
        error: new ProviderError("Script has no lines to visualize", {
          code: "VALIDATION", providerId: "pipeline",
        }),
      };
    }

    const providers = ctx.providers.listByCapability(Capability.TextToImage);
    if (providers.length === 0) {
      return {
        ok: false,
        error: new ProviderError("No Text-to-Image provider configured", {
          code: "VALIDATION", providerId: "pipeline",
        }),
      };
    }

    const providerId = providers[0]!.id;
    ctx.onProgress(this.name, 0);

    try {
      const adapter = ctx.providers.createAdapter(providerId, {});
      const cap = adapter.getCapability<{ capability: Capability.TextToImage; generateImage: (input: any) => Promise<{ ok: boolean; data?: any; error?: any }> }>(Capability.TextToImage);
      if (!cap) {
        return {
          ok: false,
          error: new ProviderError(`Provider ${providerId} does not support TextToImage`, {
            code: "VALIDATION", providerId: "pipeline",
          }),
        };
      }

      const frames = [];
      for (let i = 0; i < input.lines.length; i++) {
        if (ctx.signal?.aborted) {
          return {
            ok: false,
            error: new ProviderError("Pipeline aborted", { code: "UNKNOWN", providerId: "pipeline" }),
          };
        }

        const line = input.lines[i]!;
        const result = await cap.generateImage({
          prompt: line.visualDescription,
          width: 1024,
          height: 576,
        });

        if (!result.ok) return result;

        frames.push({
          line,
          imageUrl: result.data.outputUrls?.[0] ?? result.data.url ?? "",
          prompt: line.visualDescription,
          modelId: providerId,
        });

        ctx.onProgress(this.name, Math.round(((i + 1) / input.lines.length) * 100));
      }

      const storyboard: Storyboard = { frames };
      ctx.store.set("storyboard", storyboard);
      ctx.onProgress(this.name, 100);
      return { ok: true, data: storyboard };
    } catch (err) {
      return {
        ok: false,
        error: new ProviderError(
          err instanceof Error ? err.message : "Storyboard generation failed",
          { code: "PROVIDER", providerId, retryable: true }
        ),
      };
    }
  }
}
```

- [ ] **步骤 5: 运行测试**

运行: `cd packages/core && pnpm run test -- --run`
预期: ScriptStep + StoryboardStep 测试 PASS

- [ ] **步骤 6: 提交**

```bash
git add packages/core/src/pipeline/
git commit -m "feat(core): implement ScriptStep and StoryboardStep

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 4.3: 实现 ShotStep、ComposeStep 和 VideoPipeline

**文件:**
- 创建: `packages/core/src/pipeline/steps/shot.step.ts`
- 创建: `packages/core/src/pipeline/steps/compose.step.ts`
- 创建: `packages/core/src/pipeline/pipeline.ts`
- 创建: `packages/core/src/pipeline/index.ts`

- [ ] **步骤 1: 实现 ShotStep**

创建 `packages/core/src/pipeline/steps/shot.step.ts`:

```ts
import { Capability } from "../../provider/types";
import { ProviderError } from "../../provider/errors";
import type { PipelineStep, Storyboard, VideoClip, PipelineContext } from "../types";

export class ShotStep implements PipelineStep<Storyboard, VideoClip[]> {
  name = "ShotStep";

  async execute(input: Storyboard, ctx: PipelineContext) {
    if (!input.frames || input.frames.length === 0) {
      return {
        ok: false,
        error: new ProviderError("Storyboard has no frames", {
          code: "VALIDATION", providerId: "pipeline",
        }),
      };
    }

    const providers = ctx.providers.listByCapability(Capability.ImageToVideo);
    if (providers.length === 0) {
      return {
        ok: false,
        error: new ProviderError("No Image-to-Video provider configured", {
          code: "VALIDATION", providerId: "pipeline",
        }),
      };
    }

    const providerId = providers[0]!.id;
    ctx.onProgress(this.name, 0);

    try {
      const adapter = ctx.providers.createAdapter(providerId, {});
      const cap = adapter.getCapability<{ capability: Capability.ImageToVideo; generateVideoFromImage: (input: any) => Promise<{ ok: boolean; data?: any; error?: any }> }>(Capability.ImageToVideo);
      if (!cap) {
        return {
          ok: false,
          error: new ProviderError(`Provider ${providerId} does not support ImageToVideo`, {
            code: "VALIDATION", providerId: "pipeline",
          }),
        };
      }

      const clips: VideoClip[] = [];
      for (let i = 0; i < input.frames.length; i++) {
        if (ctx.signal?.aborted) {
          return {
            ok: false,
            error: new ProviderError("Pipeline aborted", { code: "UNKNOWN", providerId: "pipeline" }),
          };
        }

        const frame = input.frames[i]!;
        const result = await cap.generateVideoFromImage({
          imageUrl: frame.imageUrl,
          prompt: frame.line.visualDescription,
        });

        if (!result.ok) return result;

        clips.push({
          frame,
          videoUrl: result.data.outputUrls?.[0] ?? result.data.url ?? "",
          durationMs: frame.line.durationMs,
          modelId: providerId,
        });

        ctx.onProgress(this.name, Math.round(((i + 1) / input.frames.length) * 100));
      }

      ctx.store.set("clips", clips);
      ctx.onProgress(this.name, 100);
      return { ok: true, data: clips };
    } catch (err) {
      return {
        ok: false,
        error: new ProviderError(
          err instanceof Error ? err.message : "Shot generation failed",
          { code: "PROVIDER", providerId, retryable: true }
        ),
      };
    }
  }
}
```

- [ ] **步骤 2: 实现 ComposeStep（WIP 骨架）**

创建 `packages/core/src/pipeline/steps/compose.step.ts`:

```ts
import { ProviderError } from "../../provider/errors";
import type { PipelineStep, VideoClip, FinalVideo, PipelineContext } from "../types";

export class ComposeStep implements PipelineStep<VideoClip[], FinalVideo> {
  name = "ComposeStep";

  async execute(input: VideoClip[], ctx: PipelineContext) {
    if (!input || input.length === 0) {
      return {
        ok: false,
        error: new ProviderError("No video clips to compose", {
          code: "VALIDATION", providerId: "pipeline",
        }),
      };
    }

    ctx.onProgress(this.name, 0);

    // v1: 输出 clip 列表，ComposeStep 标记 WIP。
    // ffmpeg 拼接在后续版本实现（ffmpeg.wasm 或 Node.js worker）。
    ctx.onProgress(this.name, 50);

    const totalMs = input.reduce((sum, clip) => sum + clip.durationMs, 0);
    const srtParts = input.map((clip, i) => {
      const start = input.slice(0, i).reduce((s, c) => s + c.durationMs, 0);
      const end = start + clip.durationMs;
      return `${i + 1}\n${this.toSrtTime(start)} --> ${this.toSrtTime(end)}\n${clip.frame.line.narration}\n`;
    });

    const finalVideo: FinalVideo = {
      url: "", // ffmpeg 拼接后填充
      durationMs: totalMs,
      format: "mp4",
      subtitles: srtParts.join("\n"),
    };

    ctx.store.set("finalVideo", finalVideo);
    ctx.onProgress(this.name, 100);
    return { ok: true, data: finalVideo };
  }

  private toSrtTime(ms: number): string {
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const mil = ms % 1000;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(mil).padStart(3, "0")}`;
  }
}
```

- [ ] **步骤 3: 实现 VideoPipeline 编排器**

创建 `packages/core/src/pipeline/pipeline.ts`:

```ts
import { ProviderError, isErr, type Result } from "../provider/errors";
import type { PipelineStep, PipelineContext, PipelineStore, ScriptInput, FinalVideo } from "./types";
import { ScriptStep } from "./steps/script.step";
import { StoryboardStep } from "./steps/storyboard.step";
import { ShotStep } from "./steps/shot.step";
import { ComposeStep } from "./steps/compose.step";

export class VideoPipeline {
  private steps: PipelineStep<any, any>[];

  constructor(steps?: PipelineStep<any, any>[]) {
    this.steps = steps ?? [
      new ScriptStep(),
      new StoryboardStep(),
      new ShotStep(),
      new ComposeStep(),
    ];
  }

  async run(input: ScriptInput, ctx: PipelineContext): Promise<Result<FinalVideo>> {
    let current: any = input;

    for (const step of this.steps) {
      if (ctx.signal?.aborted) {
        return {
          ok: false,
          error: new ProviderError("Pipeline aborted", {
            code: "UNKNOWN", providerId: "pipeline",
          }),
        };
      }

      const result = await step.execute(current, ctx);
      if (isErr(result)) return result;
      current = result.data;
    }

    return { ok: true, data: current as FinalVideo };
  }
}

export function createPipelineStore(): PipelineStore {
  const data = new Map<string, unknown>();
  return {
    get<T>(key: string): T | undefined { return data.get(key) as T | undefined; },
    set<T>(key: string, value: T): void { data.set(key, value); },
  };
}
```

- [ ] **步骤 4: 创建 pipeline/index.ts**

```ts
export { VideoPipeline, createPipelineStore } from "./pipeline";
export { ScriptStep } from "./steps/script.step";
export { StoryboardStep } from "./steps/storyboard.step";
export { ShotStep } from "./steps/shot.step";
export { ComposeStep } from "./steps/compose.step";
export type * from "./types";
```

- [ ] **步骤 5: 补充 pipeline 集成测试**

在 `packages/core/src/pipeline/__tests__/pipeline.test.ts` 中添加：

```ts
import { VideoPipeline, createPipelineStore } from "../pipeline";

describe("VideoPipeline", () => {
  it("空 prompt 时应在 ScriptStep 失败", async () => {
    const pipeline = new VideoPipeline();
    const ctx = {
      providers: new ProviderRegistry(),
      store: createPipelineStore(),
      onProgress: vi.fn(),
    };
    const result = await pipeline.run({ prompt: "" }, ctx);
    expect(result.ok).toBe(false);
  });

  it("abort signal 应终止管道", async () => {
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
```

- [ ] **步骤 6: 运行测试**

运行: `cd packages/core && pnpm run test -- --run`
预期: 所有 pipeline 测试 PASS

- [ ] **步骤 7: 提交**

```bash
git add packages/core/src/pipeline/
git commit -m "feat(core): implement ShotStep, ComposeStep, and VideoPipeline orchestrator

ComposeStep is WIP scaffold — outputs clip list + SRT subtitles.
ffmpeg composition deferred to follow-up release.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 5.1: 创建 usePipelineStore

**文件:**
- 创建: `apps/web/src/stores/pipeline-store.ts`

- [ ] **步骤 1: 实现管线执行状态管理**

创建 `apps/web/src/stores/pipeline-store.ts`:

```ts
import { create } from "zustand";
import { devtools } from "zustand/middleware";
import type { PipelineProgress, ScriptInput, FinalVideo } from "@alphatv/core";

interface PipelineState {
  // 输入配置
  scriptInput: ScriptInput | null;

  // 执行状态
  progress: PipelineProgress | null;
  isRunning: boolean;
  error: string | null;

  // 输出
  finalVideo: FinalVideo | null;

  // Actions
  setScriptInput: (input: ScriptInput) => void;
  setProgress: (progress: PipelineProgress | null) => void;
  setIsRunning: (running: boolean) => void;
  setError: (error: string | null) => void;
  setFinalVideo: (video: FinalVideo | null) => void;
  reset: () => void;
}

export const usePipelineStore = create<PipelineState>()(
  devtools(
    (set) => ({
      scriptInput: null,
      progress: null,
      isRunning: false,
      error: null,
      finalVideo: null,

      setScriptInput: (input) => set({ scriptInput: input }, false, "setScriptInput"),
      setProgress: (progress) => set({ progress }, false, "setProgress"),
      setIsRunning: (running) => set({ isRunning: running }, false, "setIsRunning"),
      setError: (error) => set({ error, isRunning: false }, false, "setError"),
      setFinalVideo: (video) => set({ finalVideo: video, isRunning: false }, false, "setFinalVideo"),
      reset: () =>
        set(
          {
            scriptInput: null,
            progress: null,
            isRunning: false,
            error: null,
            finalVideo: null,
          },
          false,
          "reset"
        ),
    }),
    { name: "pipeline-store" }
  )
);
```

- [ ] **步骤 2: 验证类型检查**

运行: `cd apps/web && pnpm run typecheck`
预期: PASS

- [ ] **步骤 3: 提交**

```bash
git add apps/web/src/stores/pipeline-store.ts
git commit -m "feat(web): add usePipelineStore for pipeline execution state

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 5.2: 重构现有 stores — 消除全局变量 + 加中间件

**文件:**
- 修改: `apps/web/src/stores/editor-store.ts`
- 修改: `apps/web/src/stores/workflow-store.ts`
- 修改: `apps/web/src/stores/provider-store.ts`
- 修改: `apps/web/src/stores/ui-store.ts`

- [ ] **步骤 1: 改造 editor-store.ts**

移除 `let nodeCounter = 0`，将计数器移入 store 状态，包裹 devtools 中间件。节点 ID 与 pipeline step 对应。

```ts
import { create } from "zustand";
import { devtools } from "zustand/middleware";
import type { WorkflowNode, WorkflowEdge, NodeType } from "@alphatv/core";

interface EditorState {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  selectedNodeId: string | null;
  viewport: { x: number; y: number; zoom: number };
  nodeCounter: number;  // 原是模块级变量，现在在 store 内

  setNodes: (nodes: WorkflowNode[]) => void;
  setEdges: (edges: WorkflowEdge[]) => void;
  addNode: (type: NodeType, position: { x: number; y: number }) => void;
  updateNodeData: (nodeId: string, data: Partial<WorkflowNode["data"]>) => void;
  removeNode: (nodeId: string) => void;
  addEdge: (edge: WorkflowEdge) => void;
  removeEdge: (edgeId: string) => void;
  selectNode: (nodeId: string | null) => void;
  setViewport: (viewport: { x: number; y: number; zoom: number }) => void;
  getGraph: () => { nodes: WorkflowNode[]; edges: WorkflowEdge[]; viewport: { x: number; y: number; zoom: number } };
  reset: () => void;
}

export const useEditorStore = create<EditorState>()(
  devtools(
    (set, get) => ({
      nodes: [],
      edges: [],
      selectedNodeId: null,
      viewport: { x: 0, y: 0, zoom: 1 },
      nodeCounter: 0,

      setNodes: (nodes) => set({ nodes }, false, "setNodes"),
      setEdges: (edges) => set({ edges }, false, "setEdges"),

      addNode: (type, position) => {
        const counter = get().nodeCounter + 1;
        const newNode: WorkflowNode = {
          id: `node-${counter}-${Date.now()}`,
          type, position,
          data: { label: `${type} ${counter}`, config: {} },
        };
        set((s) => ({ nodes: [...s.nodes, newNode], nodeCounter: counter }), false, "addNode");
      },

      updateNodeData: (nodeId, data) =>
        set(
          (s) => ({ nodes: s.nodes.map((n) => n.id === nodeId ? { ...n, data: { ...n.data, ...data } } : n) }),
          false, "updateNodeData"
        ),

      removeNode: (nodeId) =>
        set(
          (s) => ({
            nodes: s.nodes.filter((n) => n.id !== nodeId),
            edges: s.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
          }),
          false, "removeNode"
        ),

      addEdge: (edge) =>
        set(
          (s) => {
            if (s.edges.some((e) => e.source === edge.source && e.target === edge.target)) return s;
            return { edges: [...s.edges, edge] };
          },
          false, "addEdge"
        ),

      removeEdge: (edgeId) =>
        set((s) => ({ edges: s.edges.filter((e) => e.id !== edgeId) }), false, "removeEdge"),

      selectNode: (nodeId) => set({ selectedNodeId: nodeId }, false, "selectNode"),
      setViewport: (viewport) => set({ viewport }, false, "setViewport"),

      getGraph: () => {
        const { nodes, edges, viewport } = get();
        return { nodes, edges, viewport };
      },

      reset: () => set({
        nodes: [], edges: [], selectedNodeId: null,
        viewport: { x: 0, y: 0, zoom: 1 }, nodeCounter: 0,
      }, false, "reset"),
    }),
    { name: "editor-store" }
  )
);
```

- [ ] **步骤 2: 改造 workflow-store.ts — 加 devtools + persist**

```ts
import { create } from "zustand";
import { devtools, persist } from "zustand/middleware";

export const useWorkflowStore = create<WorkflowState>()(
  devtools(
    persist(
      (set) => ({
        workflowId: null,
        workflowName: "Untitled Workflow",
        execution: null,
        isRunning: false,
        isDirty: false,

        setWorkflowId: (id) => set({ workflowId: id }, false, "setWorkflowId"),
        setWorkflowName: (name) => set({ workflowName: name }, false, "setWorkflowName"),
        // ... 其他方法同理
      }),
      { name: "workflow-store" }
    ),
    { name: "workflow-store" }
  )
);
```

- [ ] **步骤 3: provider-store 和 ui-store 加 devtools**

用 `devtools()` 包裹，`set()` 调用加 action 名称（第三个参数 `false, "actionName"`）。

- [ ] **步骤 4: 验证类型检查**

运行: `cd apps/web && pnpm run typecheck`
预期: PASS

- [ ] **步骤 5: 提交**

```bash
git add apps/web/src/stores/
git commit -m "refactor(web): remove module-level globals, add Zustand middleware to all stores

- nodeCounter moved into editor-store state, nodes linked to pipeline steps
- All stores wrapped with devtools() middleware
- workflow-store persisted to localStorage for draft recovery
- Cross-store coupling via explicit callbacks instead of getState()

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 6.1: 补充完整单元测试

**文件:**
- 创建: `packages/core/src/provider/__tests__/registry.test.ts`（已在 1.2 创建）
- 创建: `packages/core/src/provider/http/__tests__/client.test.ts`（已在 2.1 创建）
- 创建: `packages/core/src/provider/__tests__/errors.test.ts`（已在 3.1 创建）
- 创建: `packages/core/src/pipeline/__tests__/pipeline.test.ts`（已在 4.2 创建）
- 创建: `packages/core/src/__tests__/logger.test.ts`

任务 6.1 主要是查漏补缺 — 确认所有已有测试通过，补充遗漏的测试。

- [ ] **步骤 1: 创建 logger 冒烟测试**

创建 `packages/core/src/__tests__/logger.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { logger } from "../logger";

describe("logger", () => {
  it("info 不抛异常", () => {
    expect(() => logger.info("test message")).not.toThrow();
  });

  it("error 带元数据不抛异常", () => {
    expect(() => logger.error("fail", { code: "TEST", status: 500 })).not.toThrow();
  });
});
```

- [ ] **步骤 2: 创建 logger.ts（如果尚未存在）**

```ts
export type LogLevel = "debug" | "info" | "warn" | "error";

export interface Logger {
  debug(msg: string, meta?: Record<string, unknown>): void;
  info(msg: string, meta?: Record<string, unknown>): void;
  warn(msg: string, meta?: Record<string, unknown>): void;
  error(msg: string, meta?: Record<string, unknown>): void;
}

function format(level: LogLevel, msg: string, meta?: Record<string, unknown>): void {
  const entry = { ts: new Date().toISOString(), level, msg, ...(meta ? { meta } : {}) };
  const output = JSON.stringify(entry);
  switch (level) {
    case "error": console.error(output); break;
    case "warn": console.warn(output); break;
    case "info": console.info(output); break;
    default: console.debug(output); break;
  }
}

export const logger: Logger = {
  debug: (msg, meta) => format("debug", msg, meta),
  info: (msg, meta) => format("info", msg, meta),
  warn: (msg, meta) => format("warn", msg, meta),
  error: (msg, meta) => format("error", msg, meta),
};
```

- [ ] **步骤 3: 运行全部单元测试**

运行: `cd packages/core && pnpm run test -- --run`
预期: 全部测试 PASS

- [ ] **步骤 4: 提交**

```bash
git add packages/core/src/logger.ts packages/core/src/__tests__/
git commit -m "test(core): add logger smoke tests, verify all unit tests pass

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 6.2: 适配器契约测试 + 集成测试

**文件:**
- 创建: `packages/core/src/provider/adapters/__tests__/`（5 个适配器契约测试）
- 创建: `apps/web/src/server/api/routers/__tests__/provider.test.ts`

- [ ] **步骤 1: 创建 5 个适配器契约测试**

创建 `packages/core/src/provider/adapters/__tests__/openai.adapter.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { createOpenAIAdapter, openAIProvider } from "../openai.adapter";
import { Capability } from "../../../types";

describe("OpenAI adapter", () => {
  it("合法的 config schema 通过验证", () => {
    expect(() => openAIProvider.configSchema.parse({ apiKey: "sk-test123" })).not.toThrow();
  });

  it("缺少 apiKey 时拒绝", () => {
    expect(() => openAIProvider.configSchema.parse({})).toThrow();
  });

  it("包含 LLM 能力", () => {
    const adapter = createOpenAIAdapter({ apiKey: "sk-test" });
    const cap = adapter.getCapability(Capability.LLM);
    expect(cap).toBeDefined();
    expect(cap?.capability).toBe(Capability.LLM);
  });

  it("包含 TextToImage 能力", () => {
    const adapter = createOpenAIAdapter({ apiKey: "sk-test" });
    const cap = adapter.getCapability(Capability.TextToImage);
    expect(cap).toBeDefined();
  });

  it("不支持的能力返回 undefined", () => {
    const adapter = createOpenAIAdapter({ apiKey: "sk-test" });
    expect(adapter.getCapability(Capability.ImageToVideo)).toBeUndefined();
  });
});
```

同样的模式为 DeepSeek、Replicate、fal.ai、ComfyUI 创建契约测试。每个测试验证：
- configSchema 验证
- 能力声明正确
- 不支持的能力返回 undefined

- [ ] **步骤 2: 创建 tRPC provider router 集成测试**

创建 `apps/web/src/server/api/routers/__tests__/provider.test.ts`:

```ts
import { describe, it, expect } from "vitest";

// 集成测试需要测试 DB 环境。v1 阶段验证 router 可以导入且类型正确即可。
describe("provider router", () => {
  it("router 定义可被导入", async () => {
    const { providerRouter } = await import("../provider");
    expect(providerRouter).toBeDefined();
  });
});
```

- [ ] **步骤 3: 运行全部测试**

运行: `cd packages/core && pnpm run test -- --run && cd ../../apps/web && pnpm run test -- --run`
预期: 全部测试 PASS

- [ ] **步骤 4: 提交**

```bash
git add packages/core/src/provider/adapters/__tests__/ apps/web/src/server/api/routers/__tests__/
git commit -m "test: add adapter contract tests for 5 core adapters, tRPC router test

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 6.3: CI/CD + 清理

**文件:**
- 创建: `.github/workflows/ci.yml`
- 创建: `vitest.workspace.ts`（根目录）
- 删除: `apps/web/src/middleware.ts.bak`
- 修改: `.gitignore`（确认覆盖）

- [ ] **步骤 1: 创建 vitest workspace 配置**

创建 `vitest.workspace.ts`（项目根目录）:

```ts
import { defineWorkspace } from "vitest/config";

export default defineWorkspace(["packages/core", "apps/web"]);
```

- [ ] **步骤 2: 创建 GitHub Actions CI**

创建 `.github/workflows/ci.yml`:

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  typecheck:
    name: Type Check
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 10
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: "pnpm"
      - run: pnpm install --frozen-lockfile
      - run: pnpm run typecheck

  lint:
    name: Lint
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 10
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: "pnpm"
      - run: pnpm install --frozen-lockfile
      - run: pnpm run lint

  test:
    name: Test
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 10
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: "pnpm"
      - run: pnpm install --frozen-lockfile
      - run: pnpm run test
```

- [ ] **步骤 3: 清理残留文件**

```bash
rm apps/web/src/middleware.ts.bak
```

确认 `.gitignore` 覆盖 `.superpowers/`、`.claude/settings.json`。

- [ ] **步骤 4: 提交**

```bash
git add .github/workflows/ci.yml vitest.workspace.ts .gitignore
git rm apps/web/src/middleware.ts.bak
git commit -m "ci: add GitHub Actions workflow, vitest workspace, cleanup .bak files

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

## 完成检查清单

- [ ] 阶段 1: 适配器精简 + 类型安全（4 个任务）
- [ ] 阶段 2: 共享 HTTP 客户端（3 个任务）
- [ ] 阶段 3: 统一错误处理（4 个任务）
- [ ] 阶段 4: Pipeline Engine（3 个任务）
- [ ] 阶段 5: Pipeline 状态管理（2 个任务）
- [ ] 阶段 6: 测试 + CI/CD + 清理（3 个任务）

**共 19 个任务，19 次提交**

### 阶段依赖关系

```
阶段 1 ──→ 阶段 2 ──→ 阶段 3 ──→ 阶段 4 ──→ 阶段 5 ──→ 阶段 6
  ↑                            ↑              ↑
  类型安全底座               Pipeline 引擎    状态管理
  (Adapter + Registry)       (依赖 HTTP       (依赖 Pipeline
                              Client +         Engine 类型)
                              Error Handling)
```

### 新增文件总览

```
packages/core/src/
├── provider/
│   ├── http/
│   │   ├── types.ts
│   │   ├── client.ts
│   │   ├── index.ts
│   │   └── __tests__/client.test.ts
│   ├── errors.ts
│   ├── __tests__/
│   │   ├── registry.test.ts
│   │   └── errors.test.ts
│   └── adapters/__tests__/ (5 个文件)
├── pipeline/
│   ├── types.ts
│   ├── pipeline.ts
│   ├── index.ts
│   ├── steps/
│   │   ├── script.step.ts
│   │   ├── storyboard.step.ts
│   │   ├── shot.step.ts
│   │   └── compose.step.ts
│   └── __tests__/pipeline.test.ts
├── logger.ts
└── __tests__/logger.test.ts

apps/web/src/
├── stores/
│   └── pipeline-store.ts
└── server/api/routers/__tests__/provider.test.ts

vitest.workspace.ts
.github/workflows/ci.yml
```

### 删除文件

```
packages/core/src/provider/adapters/
├── anthropic.adapter.ts
├── custom.adapter.ts
├── ollama.adapter.ts
├── local-tts.adapter.ts
├── tongyi.adapter.ts
├── zhipu.adapter.ts
├── kimi.adapter.ts
├── qianfan.adapter.ts
└── minimax.adapter.ts

apps/web/src/middleware.ts.bak
```
