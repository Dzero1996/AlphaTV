# 架构重构设计文档

**状态:** 已确认  
**日期:** 2026-05-20  
**范围:** AlphaTV monorepo — 类型安全、HTTP 层、错误处理、状态管理、测试、CI

## 背景

AlphaTV 是一个开源 AI 视频创作平台（Next.js 15 + tRPC + React Flow + Zustand）。项目目前仅 3 个提交。代码审查发现了 6 类架构问题。本次重构按依赖顺序逐一修复，在对标 LibTV 做功能和体验之前，先把工程底座搭好。

## 设计原则

- **端到端类型安全。** Provider 链路中消除所有 `as any`。
- **消除重复。** 共享 HTTP 和错误基础设施，不再 14 个文件各写一套。
- **每阶段独立 PR。** 不做几千行的巨石 diff。
- **写代码就写测试。** 每阶段为其改动的代码引入或扩展测试覆盖。

## 阶段 1：类型安全的 Provider 注册

**现状:** `AdapterFactory = (config: unknown) => ProviderAdapter`。14 个注册全部用 `as any` 强转。Zod schema 和适配器的 config 类型之间没有编译时关联。

**目标:** 泛型化 `ProviderRegistry`，建立 schema → config → adapter 的类型链接。

```
// 之前
type AdapterFactory = (config: unknown) => ProviderAdapter
providerRegistry.register(p, (cfg) => createAdapter(cfg as any))

// 之后
type AdapterFactory<S extends z.ZodSchema> = (config: z.infer<S>) => ProviderAdapter
providerRegistry.register(p, createAdapter) // 无需类型强转
```

### 改动内容

- `AIProvider` 增加泛型参数 `S extends z.ZodSchema`，关联 `configSchema`
- `AdapterFactory<S>` 替代无类型函数签名
- `ProviderRegistry.register<S>()` 约束工厂函数与 provider schema 匹配
- 14 个适配器文件：移除注册时的 `as any`
- 14 个适配器文件：移除配置消费时的 `as any` / `as unknown`（类型自动推断）

### 涉及文件

| 文件 | 操作 |
|------|------|
| `packages/core/src/provider/types.ts` | 给 AIProvider、AdapterFactory 加泛型 |
| `packages/core/src/provider/registry.ts` | 泛型化 register、createAdapter |
| `packages/core/src/provider/adapters/index.ts` | 移除所有 `as any` |
| `packages/core/src/provider/adapters/*.adapter.ts` | 移除 config 类型强转 |

### 风险

- 复杂 schema（refinements、transforms）可能导致 `z.infer<>` 类型展宽。如果遇到，使用显式 config 类型别名。当前 schema 均为扁平对象，不太可能触发此问题。

## 阶段 2：共享 HTTP 客户端

**现状:** 每个适配器独立实现 `fetch()` → 状态检查 → JSON 解析 → 错误处理。每个适配器约 40 行重复代码，14 个适配器合计约 560 行。

**目标:** 单一 `ProviderHttpClient`，支持可组合中间件。

### API

```ts
class ProviderHttpClient {
  constructor(opts: {
    baseUrl: string
    headers?: Record<string, string>
    timeoutMs?: number
  })

  async post<T>(path: string, body: unknown, opts?: {
    headers?: Record<string, string>
    timeoutMs?: number
  }): Promise<T>

  async get<T>(path: string, opts?: { ... }): Promise<T>

  // LLM 流式调用（SSE / 分块传输）
  async stream<T>(path: string, body: unknown, onChunk: (chunk: T) => void): Promise<void>

  // 文件上传（img2img 等场景）
  async upload(path: string, formData: FormData): Promise<unknown>
}
```

每个适配器创建一个 `client` 实例。OpenAI 适配器改动后：

```ts
const client = new ProviderHttpClient({
  baseUrl,
  headers: { Authorization: `Bearer ${config.apiKey}` }
})

const data = await client.post<{ choices: [...] }>("/chat/completions", {
  model: "gpt-4o",
  messages: [...]
})
```

### 涉及文件

| 文件 | 操作 |
|------|------|
| `packages/core/src/provider/http/client.ts` | 新增：ProviderHttpClient |
| `packages/core/src/provider/http/types.ts` | 新增：请求/响应类型 |
| `packages/core/src/provider/http/index.ts` | 新增：桶导出 |
| `packages/core/src/provider/adapters/*.adapter.ts` | 用 client 替换原始 fetch |

### 风险

- 流式传输（SSE）各提供商实现不同。client 提供基础能力，适配器仍需自行解析流事件。当前阶段可接受。

## 阶段 3：统一错误处理

**现状:** OpenAI 适配器 `throw Error(...)`，Replicate 适配器返回 `{ status: "failed", error: "..." }`，Custom 适配器两者混用。调用方无法预判错误形式。

**目标:** 所有适配器统一返回 `Result<T>`。错误分类在 HTTP 层完成。

### API

```ts
type Result<T> = { ok: true; data: T } | { ok: false; error: ProviderError }

class ProviderError extends Error {
  code: "NETWORK" | "AUTH" | "RATE_LIMIT" | "PROVIDER" | "VALIDATION" | "UNKNOWN"
  status?: number
  retryable: boolean
  providerId: string
  raw?: unknown
}
```

能力接口返回值变更：

```ts
// 之前
generateImage(input): Promise<GenerationResult>

// 之后
generateImage(input): Promise<Result<GenerationResult>>
```

### 错误分类规则（在 ProviderHttpClient 中实现）

| HTTP 状态码 | 错误码 | 可重试 |
|-------------|--------|--------|
| 401, 403 | AUTH | 否 |
| 429 | RATE_LIMIT | 是 |
| 4xx | VALIDATION | 否 |
| 5xx | PROVIDER | 是 |
| 网络错误 | NETWORK | 是 |

### 涉及文件

| 文件 | 操作 |
|------|------|
| `packages/core/src/provider/errors.ts` | 新增：ProviderError、Result 类型 |
| `packages/core/src/provider/http/client.ts` | 增加错误分类逻辑 |
| `packages/core/src/provider/types.ts` | 能力接口返回值改为 Result<T> |
| `packages/core/src/provider/adapters/*.adapter.ts` | 统一返回 Result，不再 throw |
| `apps/web/src/server/api/routers/provider.ts` | API 层处理 Result 类型 |

## 阶段 4：状态管理重构

**现状:** `editor-store.ts` 中存在模块级 `let nodeCounter = 0` 全局变量。4 个 Zustand store 无中间件。跨 store 通过 `useXStore.getState()` 耦合。

### 改动内容

- `nodeCounter` 移入 `useEditorStore` 内部状态
- 所有 store：加 `devtools()` 中间件（仅开发环境生效）和 `persist()`（按需）
- `useWorkflowStore`：持久化到 localStorage，用于草稿恢复
- 跨 store 协调：`useEditorStore.addNode()` 调用 `useWorkflowStore.getState().setIsDirty(true)` — 改为通过显式的回调模式或事件总线通信
- `editor-store` 新增 `reset()` 和 `hydrate()` 方法，支持项目切换

### 涉及文件

| 文件 | 操作 |
|------|------|
| `apps/web/src/stores/editor-store.ts` | 移除 nodeCounter 模块变量；加中间件 |
| `apps/web/src/stores/workflow-store.ts` | 加 persist 中间件 |
| `apps/web/src/stores/provider-store.ts` | 加 devtools 中间件 |
| `apps/web/src/stores/ui-store.ts` | 加 devtools 中间件 |

## 阶段 5：测试体系

**现状:** 零测试。

### 测试分类

**单元测试（Vitest）**

| 目标 | 测试内容 |
|------|---------|
| `ProviderRegistry` | 重复注册拒绝、缺少工厂时的 createAdapter、listByCapability 过滤 |
| `ProviderHttpClient` | 请求/响应、按状态码错误分类、超时 |
| `Result<T>` 辅助函数 | ok/error 判别 |
| `WorkflowValidator` | 合法图、循环检测、缺失连接 |

**适配器契约测试**

| 目标 | 测试内容 |
|------|---------|
| 每个适配器 | Config schema 校验、URL 构建、请求体格式（mock HTTP） |

**集成测试（Vitest + 测试数据库）**

| 目标 | 测试内容 |
|------|---------|
| tRPC provider router | 配置增删改查完整流程 |
| tRPC project router | 带认证的增删改查 |

### 涉及文件

| 文件 | 操作 |
|------|------|
| `packages/core/src/provider/__tests__/registry.test.ts` | 新增 |
| `packages/core/src/provider/http/__tests__/client.test.ts` | 新增 |
| `packages/core/src/provider/adapters/__tests__/openai.adapter.test.ts` | 新增 |
| `packages/core/src/workflow/__tests__/validate.test.ts` | 新增 |
| `apps/web/src/server/api/routers/__tests__/provider.test.ts` | 新增 |
| 根目录 `vitest.config.ts` / `vitest.workspace.ts` | 新增 |

## 阶段 6：工程基础设施

### CI/CD（GitHub Actions）

```yaml
# .github/workflows/ci.yml
name: CI
on: [push, pull_request]
jobs:
  typecheck: pnpm run typecheck
  lint: pnpm run lint
  test: pnpm run test
```

### Pre-commit（lint-staged）

对暂存文件执行格式化 + lint。pre-commit 不做 typecheck（太慢），CI 会拦截类型错误。

### 日志

最小化结构化日志接口：

```ts
// packages/core/src/logger.ts
type LogLevel = "debug" | "info" | "warn" | "error"

interface Logger {
  debug(msg: string, meta?: Record<string, unknown>): void
  info(msg: string, meta?: Record<string, unknown>): void
  warn(msg: string, meta?: Record<string, unknown>): void
  error(msg: string, meta?: Record<string, unknown>): void
}
```

默认实现基于 `console`。后续可替换为可插拔传输层（pino、winston 等）。

### 清理

- 删除 `apps/web/src/middleware.ts.bak`
- 确认 `.gitignore` 覆盖 `.superpowers/`、`.claude/settings.json`

### 涉及文件

| 文件 | 操作 |
|------|------|
| `.github/workflows/ci.yml` | 新增 |
| `.lintstagedrc.js` | 新增 |
| `packages/core/src/logger.ts` | 新增 |
| `apps/web/src/middleware.ts.bak` | 删除 |

## 执行顺序

```
阶段 1（类型安全）──→ 阶段 2（HTTP 客户端）──→ 阶段 3（错误处理）
                                                      │
阶段 4（状态管理）←────────────────────────────────────┘（阶段 1 之后可独立开展）
阶段 5（测试）    ←── 与阶段 4 可并行
阶段 6（CI/工程）  ←── 与阶段 5 可并行
```

阶段 1→2→3 顺序执行（层层依赖）。阶段 4、5、6 在阶段 1 完成后可并行推进。

## 不在本次范围

- LibTV 功能对标（新节点类型、ComfyUI 集成、模型市场）
- UI/UX 对标 liblib.tv 视觉风格
- 数据库 schema 变更
- 认证系统改动
- 除 Result<T> 返回值类型变更之外的运行时行为改动
