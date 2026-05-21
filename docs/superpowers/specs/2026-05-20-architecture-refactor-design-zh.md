# 架构重构设计文档 v2

**状态:** 已确认
**日期:** 2026-05-20（v2 修订）
**范围:** AlphaTV monorepo — 适配器精简、类型安全、HTTP 层、错误处理、管线引擎、状态管理、测试、CI
**关联:** [产品设计文档](./2026-05-20-alphaTV-product-design-zh.md)

## 背景

AlphaTV 产品方向已确认：**开源、端到端 AI 视频创作平台**，对标 liblib.tv 但走开源路线。核心差异化：开源可自部署 + 脚本→分镜→视频完整管线 + 比 ComfyUI 更直观的节点式编辑器。

v1 架构设计偏重通用工程改进。v2 以产品目标驱动——一切架构决策服务于「脚本→分镜→视频」这条核心链路。

### v2 相比 v1 的关键变化

| 维度 | v1 | v2 |
|------|----|----|
| 适配器数量 | 14 个，修类型 | **5 个核心，做深做稳** |
| 核心目标 | 消除工程债 | **支撑视频管线** |
| 新增模块 | 无 | **Pipeline Engine（管线引擎）** |
| 阶段组织 | 6 个平级阶段 | **两幕：地基 + 管线** |
| 适配器要求 | 类型安全 | 类型安全 + **深度能力覆盖** + 流式支持 |

## 设计原则

- **产品目标驱动架构。** 每个阶段服务于「脚本→分镜→视频」链路，不为了整洁而重构。
- **深度优先，不是广度优先。** 5 个适配器每个都要做到能力完整、错误处理到位、流式支持，而不是 14 个浅层封装。
- **端到端类型安全。** Provider 链路中消除所有 `as any`。
- **每阶段独立可审。** 不做几千行的巨石 diff。
- **写代码就写测试。** 每阶段为其改动的代码引入或扩展测试覆盖。

## 总体架构

```
┌─────────────────────────────────────────────────────┐
│  apps/web (Next.js 15 + React Flow)                 │
│  ┌──────────┐ ┌──────────┐ ┌──────────────────┐    │
│  │ 脚本节点  │ │ 分镜节点  │ │ 镜头/合成节点     │    │
│  └─────┬────┘ └────┬─────┘ └───────┬──────────┘    │
│        │            │               │                │
│  ┌─────┴────────────┴───────────────┴──────────┐    │
│  │        Pipeline Engine (packages/core)       │    │
│  │  ScriptStep → StoryboardStep → ShotStep      │    │
│  │              → ComposeStep                   │    │
│  └──────────────────────┬───────────────────────┘    │
│                         │                             │
│  ┌──────────────────────┴───────────────────────┐    │
│  │     Provider Layer (packages/core)            │    │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────┐    │    │
│  │  │ Provider │  │  HTTP    │  │  Error   │    │    │
│  │  │ Registry │  │  Client  │  │ Handling │    │    │
│  │  └──────────┘  └──────────┘  └──────────┘    │    │
│  │                                             │    │
│  │  5 Core Adapters:                           │    │
│  │  OpenAI │ DeepSeek │ Replicate │ fal.ai     │    │
│  │  │ ComfyUI                                  │    │
│  └─────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────┘
```

## 5 个核心适配器

选择标准：服务于视频管线，能力互补，覆盖 LLM + 文生图 + 图生视频。

| 适配器 | 核心能力 | 在管线中的角色 |
|--------|---------|--------------|
| **OpenAI** | LLM (GPT-4o) + 文生图 (DALL-E 3) | 脚本生成 + 分镜画面 |
| **DeepSeek** | LLM (DeepSeek-V3) | 脚本生成（国产替代） |
| **Replicate** | 文生图 (SD/SDXL) + 图生视频 | 分镜画面 + 视频片段生成 |
| **fal.ai** | 文生图 (Flux) + 图生视频 | 分镜画面 + 视频片段生成 |
| **ComfyUI** | 文生图 + 图生视频（自托管 workflow） | 高级用户自定义管线 |

### 精简掉的适配器

以下适配器从核心代码中移除（保留在 git 历史中，社区可按需恢复）：
- Anthropic（与 OpenAI 能力重叠，可后续按需加回）
- Custom HTTP（功能被 ProviderHttpClient 取代）
- Ollama（自托管场景，后续社区贡献）
- LocalTTS（音频暂不在 v1 范围）
- Tongyi、Zhipu、Kimi、Qianfan、MiniMax（国内模型通过 DeepSeek + ComfyUI 覆盖，后续按需加回）

## 执行顺序

```
第一幕：工程地基                    第二幕：视频管线
┌─────────────────────┐           ┌─────────────────────┐
│ 阶段 1: 适配器精简    │           │ 阶段 4: 管线引擎      │
│ + 类型安全           │──────┐    │ (packages/core)     │
└─────────────────────┘      │    └──────────┬──────────┘
                             │               │
┌─────────────────────┐      │    ┌──────────┴──────────┐
│ 阶段 2: 共享 HTTP     │      │    │ 阶段 5: 管线状态管理   │
│ 客户端               │──────┤    │ (Zustand stores)    │
└─────────────────────┘      │    └──────────┬──────────┘
                             │               │
┌─────────────────────┐      │    ┌──────────┴──────────┐
│ 阶段 3: 统一错误处理   │      │    │ 阶段 6: 测试 + CI/CD  │
│ Result<T>            │──────┘    │ 覆盖全链路           │
└─────────────────────┘           └─────────────────────┘
```

阶段 1→2→3 顺序执行（层层依赖）。阶段 4、5、6 在阶段 3 完成后顺序执行（管线引擎依赖 HTTP 客户端和错误处理）。

---

## 阶段 1：适配器精简 + 类型安全

**现状:** 14 个适配器，全部用 `as any` 绕过类型检查。`AdapterFactory = (config: unknown) => ProviderAdapter`，Zod schema 和适配器 config 类型之间无编译时关联。适配器能力覆盖肤浅——大部分只实现了基础调用，没有流式、没有错误分类、没有重试。

**目标:** 
1. 删除 9 个非核心适配器
2. 泛型化 `ProviderRegistry`，建立 schema → config → adapter 的类型链接
3. 5 个保留适配器：确认每个的能力覆盖矩阵

```
// 之前
type AdapterFactory = (config: unknown) => ProviderAdapter
providerRegistry.register(p, (cfg) => createAdapter(cfg as any))

// 之后
type AdapterFactory<S extends z.ZodSchema> = (config: z.infer<S>) => ProviderAdapter
providerRegistry.register(p, createAdapter) // 无需类型强转
```

### 5 个适配器的能力矩阵

| 适配器 | LLM | 文生图 | 图生视频 | 流式 | 自托管 |
|--------|:---:|:-----:|:-------:|:---:|:-----:|
| OpenAI | ✓ | ✓ (DALL-E) | - | ✓ | - |
| DeepSeek | ✓ | - | - | ✓ | - |
| Replicate | - | ✓ (SD/SDXL) | ✓ | ✓ | - |
| fal.ai | - | ✓ (Flux) | ✓ | ✓ | - |
| ComfyUI | - | ✓ | ✓ | - | ✓ |

### 改动内容

- 删除 9 个适配器文件及其注册
- `AIProvider` 增加泛型参数 `S extends z.ZodSchema`
- `AdapterFactory<S>` 替代无类型函数签名
- `ProviderRegistry.register<S>()` 约束工厂函数与 provider schema 匹配
- 5 个保留适配器：移除注册和配置消费中的 `as any`
- 5 个保留适配器：确认 config schema 包含流式、超时、重试配置项

### 涉及文件

| 文件 | 操作 |
|------|------|
| `packages/core/src/provider/types.ts` | AIProvider、AdapterFactory 加泛型 |
| `packages/core/src/provider/registry.ts` | 泛型化 register、createAdapter |
| `packages/core/src/provider/adapters/index.ts` | 移除 9 个适配器注册 |
| `packages/core/src/provider/adapters/openai.adapter.ts` | 去 `as any`，确认能力覆盖 |
| `packages/core/src/provider/adapters/deepseek.adapter.ts` | 去 `as any`，确认能力覆盖 |
| `packages/core/src/provider/adapters/replicate.adapter.ts` | 去 `as any`，确认能力覆盖 |
| `packages/core/src/provider/adapters/fal.adapter.ts` | 去 `as any`，确认能力覆盖 |
| `packages/core/src/provider/adapters/comfyui.adapter.ts` | 去 `as any`，确认能力覆盖 |
| 删除 9 个适配器文件 | anthropic, custom, ollama, localtts, tongyi, zhipu, kimi, qianfan, minimax |

### 风险

- Zod `z.infer<>` 在复杂 schema（refinements、transforms）上可能类型展宽。当前 schema 均为扁平对象，不太可能触发。
- 删除的适配器如有用户依赖，可从 git 历史恢复。建议在 CHANGELOG 中说明。

---

## 阶段 2：共享 HTTP 客户端

**现状:** 每个适配器独立实现 `fetch()` → 状态检查 → JSON 解析 → 错误处理。5 个适配器合计约 200 行重复代码。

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

  // 文件上传（img2img、img2video 等场景）
  async upload(path: string, formData: FormData): Promise<unknown>
}
```

每个适配器创建一个 `client` 实例：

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
| `packages/core/src/provider/adapters/openai.adapter.ts` | 用 client 替换原始 fetch |
| `packages/core/src/provider/adapters/deepseek.adapter.ts` | 用 client 替换原始 fetch |
| `packages/core/src/provider/adapters/replicate.adapter.ts` | 用 client 替换原始 fetch |
| `packages/core/src/provider/adapters/fal.adapter.ts` | 用 client 替换原始 fetch |
| `packages/core/src/provider/adapters/comfyui.adapter.ts` | ComfyUI 情况特殊——本地 HTTP，但仍可用 client |

### 风险

- 流式传输（SSE）各提供商实现不同。client 提供 `stream()` 基础能力，适配器仍需自行解析流事件。当前阶段可接受。
- ComfyUI 是自托管服务，baseUrl 指向用户自己的实例。HTTP client 应支持此场景（无预设 baseUrl，用户配置）。

---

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
| `packages/core/src/provider/types.ts` | 能力接口返回值改为 Result\<T\> |
| `packages/core/src/provider/adapters/*.adapter.ts` | 统一返回 Result，不再 throw |
| `apps/web/src/server/api/routers/provider.ts` | API 层处理 Result 类型 |

---

## 阶段 4：管线引擎

**新增模块。** 这是 v2 架构的核心——在 `packages/core` 中新建 `pipeline` 模块，实现视频创作的引擎层。

**目标:** 纯 TypeScript 管线引擎，不依赖 Next.js、React 或任何 UI 框架。可独立测试、可 CLI 调用、可被 web UI 消费。

### 核心抽象

```ts
// 管线步骤——每个步骤有明确的输入/输出类型
interface PipelineStep<TInput, TOutput> {
  name: string
  execute(input: TInput, ctx: PipelineContext): Promise<Result<TOutput>>
}

// 管线上下文——跨步骤共享的状态和服务
interface PipelineContext {
  providers: ProviderRegistry
  store: PipelineStore          // 步骤间数据传递
  onProgress: (step: string, pct: number) => void
  signal?: AbortSignal
}

// 4 个核心步骤
class ScriptStep implements PipelineStep<ScriptInput, Script> { ... }
class StoryboardStep implements PipelineStep<Script, Storyboard> { ... }
class ShotStep implements PipelineStep<Storyboard, VideoClip[]> { ... }
class ComposeStep implements PipelineStep<VideoClip[], FinalVideo> { ... }

// 管线编排器
class VideoPipeline {
  constructor(steps: PipelineStep<any, any>[])
  async run(input: ScriptInput): Promise<Result<FinalVideo>>
}
```

### 数据模型

```ts
interface ScriptInput {
  prompt: string                    // "一只猫在太空站里追逐激光笔"
  style?: string                    // "赛博朋克风格"
  shotCount?: number                // 目标镜头数，默认 5
  language?: "zh" | "en"            // 脚本语言
}

interface Script {
  title: string
  lines: ScriptLine[]               // 每行 = 一句旁白 + 画面描述
}

interface ScriptLine {
  narration: string                 // 旁白文字
  visualDescription: string          // 画面描述（给文生图模型）
  durationMs: number                 // 预估时长
}

interface Storyboard {
  frames: StoryboardFrame[]         // 每个 frame = 一张图
}

interface StoryboardFrame {
  line: ScriptLine
  imageUrl: string
  prompt: string                    // 生成该图的 prompt
  modelId: string                   // 用的哪个模型
}

interface VideoClip {
  frame: StoryboardFrame
  videoUrl: string
  durationMs: number
  modelId: string
}

interface FinalVideo {
  url: string
  durationMs: number
  format: "mp4"
  subtitles?: string                // SRT 字幕内容
}
```

### 涉及文件

| 文件 | 操作 |
|------|------|
| `packages/core/src/pipeline/types.ts` | 新增：步骤接口 + 数据模型 |
| `packages/core/src/pipeline/steps/script.step.ts` | 新增：ScriptStep |
| `packages/core/src/pipeline/steps/storyboard.step.ts` | 新增：StoryboardStep |
| `packages/core/src/pipeline/steps/shot.step.ts` | 新增：ShotStep |
| `packages/core/src/pipeline/steps/compose.step.ts` | 新增：ComposeStep |
| `packages/core/src/pipeline/pipeline.ts` | 新增：VideoPipeline 编排器 |
| `packages/core/src/pipeline/index.ts` | 新增：桶导出 |

### 风险

- 视频合成（ComposeStep）依赖 ffmpeg——需要决定前端（ffmpeg.wasm）还是后端（Node.js worker）。第一版可先输出片段列表，合成步骤标记为 WIP。
- 角色一致性（character consistency）不在 v1 范围。分镜图之间可能风格不一致，需在 prompt 层面做风格约束。

---

## 阶段 5：管线状态管理

**现状:** `editor-store.ts` 存在模块级 `let nodeCounter = 0` 全局变量。4 个 Zustand store 无中间件。跨 store 通过 `useXStore.getState()` 耦合。

**目标:** 管线驱动——store 反映管线执行状态，而非管理 UI 细节。

### 改动内容

- 新增 `usePipelineStore`：管理管线执行状态（当前步骤、进度、输出）
- `useEditorStore`：nodeCounter 移入内部状态；节点对应管线步骤
- `useWorkflowStore`：持久化管线配置到 localStorage，支持草稿恢复
- 移除模块级全局变量
- 所有 store 加 `devtools()` 中间件（仅开发环境）
- 跨 store 协调改为显式回调模式

### 涉及文件

| 文件 | 操作 |
|------|------|
| `apps/web/src/stores/pipeline-store.ts` | 新增：管线执行状态 |
| `apps/web/src/stores/editor-store.ts` | 移除 nodeCounter 模块变量；加中间件；关联管线步骤 |
| `apps/web/src/stores/workflow-store.ts` | 加 persist 中间件 |
| `apps/web/src/stores/provider-store.ts` | 加 devtools 中间件 |
| `apps/web/src/stores/ui-store.ts` | 加 devtools 中间件 |

---

## 阶段 6：测试 + CI/CD + 清理

**现状:** 零测试，无 CI。

### 测试体系

**单元测试（Vitest）**

| 目标 | 测试内容 |
|------|---------|
| `ProviderRegistry` | 重复注册拒绝、缺少工厂时的 createAdapter、listByCapability 过滤 |
| `ProviderHttpClient` | 请求/响应、按状态码错误分类、超时 |
| `Result<T>` 辅助函数 | ok/error 判别 |
| `PipelineEngine` | 步骤编排、上下文传递、中断处理、空输入边界 |

**适配器契约测试**

| 目标 | 测试内容 |
|------|---------|
| 5 个核心适配器 | Config schema 校验、URL 构建、请求体格式（mock HTTP） |
| 能力矩阵 | 每个适配器声明了哪些能力、是否正确注册 |

**集成测试（Vitest + 测试数据库）**

| 目标 | 测试内容 |
|------|---------|
| tRPC provider router | 配置增删改查完整流程 |
| Pipeline API | 端到端脚本→分镜→镜头（mock 模型调用） |

### CI/CD

```yaml
# .github/workflows/ci.yml
name: CI
on: [push, pull_request]
jobs:
  typecheck: pnpm run typecheck
  lint: pnpm run lint
  test: pnpm run test
```

### 清理

- 删除 `apps/web/src/middleware.ts.bak`
- 删除 9 个非核心适配器文件
- 确认 `.gitignore` 覆盖 `.superpowers/`、`.claude/settings.json`

### 涉及文件

| 文件 | 操作 |
|------|------|
| `packages/core/src/provider/__tests__/registry.test.ts` | 新增 |
| `packages/core/src/provider/http/__tests__/client.test.ts` | 新增 |
| `packages/core/src/provider/adapters/__tests__/` | 新增：5 个适配器契约测试 |
| `packages/core/src/pipeline/__tests__/pipeline.test.ts` | 新增：管线引擎测试 |
| `apps/web/src/server/api/routers/__tests__/provider.test.ts` | 新增 |
| 根目录 `vitest.workspace.ts` | 新增 |
| `.github/workflows/ci.yml` | 新增 |
| `.lintstagedrc.js` | 新增 |
| `apps/web/src/middleware.ts.bak` | 删除 |

## 不在本次范围

- LibTV 功能对标（角色一致性、布光控制、模型市场、团队协作）
- UI/UX 对标 liblib.tv 视觉风格
- 数据库 schema 变更
- 认证系统改动
- 视频合成实现（ComposeStep 框架到位，ffmpeg 集成在后续迭代）
- 社区贡献的适配器（Anthropic、Ollama 等由社区按需恢复）
