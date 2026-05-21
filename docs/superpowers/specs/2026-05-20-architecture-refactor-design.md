# Architecture Refactor Design v2

**Status:** Approved
**Date:** 2026-05-20 (v2 revision)
**Scope:** AlphaTV monorepo — adapter consolidation, type safety, HTTP layer, error handling, pipeline engine, state management, testing, CI
**Related:** [Product Design Doc](./2026-05-20-alphaTV-product-design.md)

## Context

AlphaTV's product direction is confirmed: **open-source, end-to-end AI video creation platform**, benchmarked against liblib.tv but open-source. Core differentiators: open-source self-deployable + complete script→storyboard→video pipeline + more intuitive node editor than ComfyUI.

v1 of this architecture design focused on general engineering improvements. v2 is driven by product goals — every architecture decision serves the "script→storyboard→video" core pipeline.

### Key Changes from v1

| Dimension | v1 | v2 |
|-----------|----|----|
| Adapter count | 14 adapters, fix types | **5 core adapters, deep integration** |
| Core goal | Eliminate tech debt | **Support the video pipeline** |
| New module | None | **Pipeline Engine** |
| Phase organization | 6 flat phases | **Two acts: Foundation + Pipeline** |
| Adapter requirements | Type safety | Type safety + **deep capability coverage** + streaming |

## Guiding Principles

- **Product goals drive architecture.** Every phase serves the script→storyboard→video pipeline. Don't refactor for cleanliness alone.
- **Depth over breadth.** 5 adapters, each with complete capability coverage, proper error handling, and streaming support — not 14 shallow wrappers.
- **End-to-end type safety.** Eliminate all `as any` escapes in the provider chain.
- **Every phase is a standalone reviewable PR.** No multi-thousand-line monolith diffs.
- **Test what you build.** Each phase introduces or expands test coverage for the code it touches.

## Architecture Overview

```
┌─────────────────────────────────────────────────────┐
│  apps/web (Next.js 15 + React Flow)                 │
│  ┌──────────┐ ┌──────────┐ ┌──────────────────┐    │
│  │ Script   │ │Storyboard│ │ Shot / Compose   │    │
│  │ Node     │ │ Node     │ │ Nodes            │    │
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

## 5 Core Adapters

Selection criteria: serves the video pipeline, complementary capabilities, covers LLM + text-to-image + image-to-video.

| Adapter | Core Capabilities | Pipeline Role |
|---------|------------------|---------------|
| **OpenAI** | LLM (GPT-4o) + Text-to-Image (DALL-E 3) | Script generation + storyboard images |
| **DeepSeek** | LLM (DeepSeek-V3) | Script generation (domestic alt) |
| **Replicate** | Text-to-Image (SD/SDXL) + Image-to-Video | Storyboard images + video clip generation |
| **fal.ai** | Text-to-Image (Flux) + Image-to-Video | Storyboard images + video clip generation |
| **ComfyUI** | Text-to-Image + Image-to-Video (self-hosted workflows) | Advanced user custom pipelines |

### Removed Adapters

The following adapters are removed from core (preserved in git history, community can restore):
- Anthropic (overlaps with OpenAI, can add back later)
- Custom HTTP (replaced by ProviderHttpClient)
- Ollama (self-hosted scenario, community contribution later)
- LocalTTS (audio out of v1 scope)
- Tongyi, Zhipu, Kimi, Qianfan, MiniMax (domestic models covered by DeepSeek + ComfyUI, add back as needed)

## Execution Order

```
Act I: Foundation                    Act II: Pipeline
┌─────────────────────┐           ┌─────────────────────┐
│ Phase 1: Adapter     │           │ Phase 4: Pipeline    │
│ Consolidation +      │──────┐    │ Engine              │
│ Type Safety          │      │    │ (packages/core)     │
└─────────────────────┘      │    └──────────┬──────────┘
                             │               │
┌─────────────────────┐      │    ┌──────────┴──────────┐
│ Phase 2: Shared HTTP │      │    │ Phase 5: Pipeline    │
│ Client               │──────┤    │ State Management    │
└─────────────────────┘      │    └──────────┬──────────┘
                             │               │
┌─────────────────────┐      │    ┌──────────┴──────────┐
│ Phase 3: Unified     │      │    │ Phase 6: Testing +   │
│ Error Handling       │──────┘    │ CI/CD (full coverage)│
└─────────────────────┘           └─────────────────────┘
```

Phases 1→2→3 are sequential (each builds on the prior). Phases 4, 5, 6 are sequential after Phase 3 (pipeline engine depends on HTTP client and error handling).

---

## Phase 1: Adapter Consolidation + Type Safety

**Current state:** 14 adapters, all using `as any` to bypass type checking. `AdapterFactory = (config: unknown) => ProviderAdapter`. No compile-time connection between Zod schema and adapter config type. Shallow capability coverage — most adapters only implement basic calls, no streaming, no error classification, no retry.

**Target:**
1. Remove 9 non-core adapters
2. Generic `ProviderRegistry` linking schema → config → adapter
3. 5 retained adapters: verify capability coverage matrix for each

```
// Before
type AdapterFactory = (config: unknown) => ProviderAdapter
providerRegistry.register(p, (cfg) => createAdapter(cfg as any))

// After
type AdapterFactory<S extends z.ZodSchema> = (config: z.infer<S>) => ProviderAdapter
providerRegistry.register(p, createAdapter) // no cast
```

### Capability Matrix for 5 Adapters

| Adapter | LLM | Text-to-Image | Image-to-Video | Streaming | Self-hosted |
|---------|:---:|:------------:|:-------------:|:---------:|:----------:|
| OpenAI | ✓ | ✓ (DALL-E) | - | ✓ | - |
| DeepSeek | ✓ | - | - | ✓ | - |
| Replicate | - | ✓ (SD/SDXL) | ✓ | ✓ | - |
| fal.ai | - | ✓ (Flux) | ✓ | ✓ | - |
| ComfyUI | - | ✓ | ✓ | - | ✓ |

### Changes

- Delete 9 adapter files and their registrations
- `AIProvider` gains generic `S extends z.ZodSchema` parameter
- `AdapterFactory<S>` replaces untyped function signature
- `ProviderRegistry.register<S>()` constrains factory to match provider schema
- 5 retained adapters: remove `as any` from registration and config consumption
- 5 retained adapters: verify config schemas include streaming, timeout, retry options

### Files

| File | Action |
|------|--------|
| `packages/core/src/provider/types.ts` | Add generics to AIProvider, AdapterFactory |
| `packages/core/src/provider/registry.ts` | Generic register, createAdapter |
| `packages/core/src/provider/adapters/index.ts` | Remove 9 adapter registrations |
| `packages/core/src/provider/adapters/openai.adapter.ts` | Remove `as any`, verify capability coverage |
| `packages/core/src/provider/adapters/deepseek.adapter.ts` | Remove `as any`, verify capability coverage |
| `packages/core/src/provider/adapters/replicate.adapter.ts` | Remove `as any`, verify capability coverage |
| `packages/core/src/provider/adapters/fal.adapter.ts` | Remove `as any`, verify capability coverage |
| `packages/core/src/provider/adapters/comfyui.adapter.ts` | Remove `as any`, verify capability coverage |
| Delete 9 adapter files | anthropic, custom, ollama, localtts, tongyi, zhipu, kimi, qianfan, minimax |

### Risks

- Zod `z.infer<>` may widen on complex schemas (refinements, transforms). Unlikely given current flat object schemas.
- Deleted adapters can be restored from git history if needed. Note in CHANGELOG.

---

## Phase 2: Shared HTTP Client

**Current state:** Each adapter implements its own `fetch()` → status check → JSON parse → error handling. ~200 duplicated lines across 5 adapters.

**Target:** Single `ProviderHttpClient` with composable middleware.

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

  // Streaming for LLM providers (SSE / chunked transfer)
  async stream<T>(path: string, body: unknown, onChunk: (chunk: T) => void): Promise<void>

  // File upload for img2img, img2video scenarios
  async upload(path: string, formData: FormData): Promise<unknown>
}
```

Every adapter gets a `client` instance:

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

### Files

| File | Action |
|------|--------|
| `packages/core/src/provider/http/client.ts` | New: ProviderHttpClient |
| `packages/core/src/provider/http/types.ts` | New: request/response types |
| `packages/core/src/provider/http/index.ts` | New: barrel export |
| `packages/core/src/provider/adapters/openai.adapter.ts` | Replace raw fetch with client |
| `packages/core/src/provider/adapters/deepseek.adapter.ts` | Replace raw fetch with client |
| `packages/core/src/provider/adapters/replicate.adapter.ts` | Replace raw fetch with client |
| `packages/core/src/provider/adapters/fal.adapter.ts` | Replace raw fetch with client |
| `packages/core/src/provider/adapters/comfyui.adapter.ts` | ComfyUI is special (local HTTP) but still benefits from client |

### Risks

- Streaming (SSE) is provider-specific. The client provides `stream()` building blocks but adapters still parse their own stream events. Acceptable for now.
- ComfyUI is self-hosted, baseUrl points to user's own instance. HTTP client must support this (no preset baseUrl, user-configured).

---

## Phase 3: Unified Error Handling

**Current state:** OpenAI adapter `throw Error(...)`, Replicate adapter returns `{ status: "failed", error: "..." }`, Custom adapter mixes both. Callers cannot predict behavior.

**Target:** All adapters return `Result<T>`. Error classification at the HTTP layer.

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

Capability interfaces change return types:

```ts
// Before
generateImage(input): Promise<GenerationResult>

// After
generateImage(input): Promise<Result<GenerationResult>>
```

### Error Classification (in ProviderHttpClient)

| HTTP Status | Code | Retryable |
|-------------|------|-----------|
| 401, 403 | AUTH | false |
| 429 | RATE_LIMIT | true |
| 4xx | VALIDATION | false |
| 5xx | PROVIDER | true |
| Network error | NETWORK | true |

### Files

| File | Action |
|------|--------|
| `packages/core/src/provider/errors.ts` | New: ProviderError, Result type |
| `packages/core/src/provider/http/client.ts` | Add error classification |
| `packages/core/src/provider/types.ts` | Update capability interfaces to Result\<T\> |
| `packages/core/src/provider/adapters/*.adapter.ts` | Return Result, stop throwing |
| `apps/web/src/server/api/routers/provider.ts` | Handle Result in API layer |

---

## Phase 4: Pipeline Engine

**New module.** This is the architectural core of v2 — a new `pipeline` module in `packages/core` implementing the video creation engine.

**Target:** Pure TypeScript pipeline engine, no dependency on Next.js, React, or any UI framework. Independently testable, CLI-callable, consumable by the web UI.

### Core Abstractions

```ts
// Pipeline step — each step has explicit input/output types
interface PipelineStep<TInput, TOutput> {
  name: string
  execute(input: TInput, ctx: PipelineContext): Promise<Result<TOutput>>
}

// Pipeline context — shared state and services across steps
interface PipelineContext {
  providers: ProviderRegistry
  store: PipelineStore          // cross-step data passing
  onProgress: (step: string, pct: number) => void
  signal?: AbortSignal
}

// 4 core steps
class ScriptStep implements PipelineStep<ScriptInput, Script> { ... }
class StoryboardStep implements PipelineStep<Script, Storyboard> { ... }
class ShotStep implements PipelineStep<Storyboard, VideoClip[]> { ... }
class ComposeStep implements PipelineStep<VideoClip[], FinalVideo> { ... }

// Pipeline orchestrator
class VideoPipeline {
  constructor(steps: PipelineStep<any, any>[])
  async run(input: ScriptInput): Promise<Result<FinalVideo>>
}
```

### Data Model

```ts
interface ScriptInput {
  prompt: string                    // "A cat chasing a laser pointer in a space station"
  style?: string                    // "Cyberpunk aesthetic"
  shotCount?: number                // Target shot count, default 5
  language?: "zh" | "en"            // Script language
}

interface Script {
  title: string
  lines: ScriptLine[]               // Each line = one narration + visual description
}

interface ScriptLine {
  narration: string                 // Narration text
  visualDescription: string          // Visual description (for text-to-image models)
  durationMs: number                 // Estimated duration
}

interface Storyboard {
  frames: StoryboardFrame[]         // Each frame = one image
}

interface StoryboardFrame {
  line: ScriptLine
  imageUrl: string
  prompt: string                    // Prompt used to generate this image
  modelId: string                   // Which model was used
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
  subtitles?: string                // SRT subtitle content
}
```

### Files

| File | Action |
|------|--------|
| `packages/core/src/pipeline/types.ts` | New: step interfaces + data model |
| `packages/core/src/pipeline/steps/script.step.ts` | New: ScriptStep |
| `packages/core/src/pipeline/steps/storyboard.step.ts` | New: StoryboardStep |
| `packages/core/src/pipeline/steps/shot.step.ts` | New: ShotStep |
| `packages/core/src/pipeline/steps/compose.step.ts` | New: ComposeStep |
| `packages/core/src/pipeline/pipeline.ts` | New: VideoPipeline orchestrator |
| `packages/core/src/pipeline/index.ts` | New: barrel export |

### Risks

- Video composition (ComposeStep) requires ffmpeg — need to decide client-side (ffmpeg.wasm) vs server-side (Node.js worker). v1 can output clip list with ComposeStep marked WIP.
- Character consistency across storyboard frames is out of v1 scope. Style consistency enforced at the prompt level.

---

## Phase 5: Pipeline State Management

**Current state:** Module-level `let nodeCounter = 0` in editor-store.ts. Four Zustand stores without middleware. Cross-store coupling via `useXStore.getState()`.

**Target:** Pipeline-driven state — stores reflect pipeline execution state rather than managing UI minutiae.

### Changes

- New `usePipelineStore`: manages pipeline execution state (current step, progress, output)
- `useEditorStore`: nodeCounter moved into internal state; nodes correspond to pipeline steps
- `useWorkflowStore`: persist pipeline config to localStorage for draft recovery
- Remove all module-level globals
- All stores: add `devtools()` middleware (dev only)
- Cross-store coordination: explicit callback pattern instead of `getState()` coupling

### Files

| File | Action |
|------|--------|
| `apps/web/src/stores/pipeline-store.ts` | New: pipeline execution state |
| `apps/web/src/stores/editor-store.ts` | Remove nodeCounter module var; add middleware; link to pipeline steps |
| `apps/web/src/stores/workflow-store.ts` | Add persist middleware |
| `apps/web/src/stores/provider-store.ts` | Add devtools middleware |
| `apps/web/src/stores/ui-store.ts` | Add devtools middleware |

---

## Phase 6: Testing + CI/CD + Cleanup

**Current state:** Zero tests, no CI.

### Testing

**Unit Tests (Vitest)**

| Target | What to Test |
|--------|-------------|
| `ProviderRegistry` | Duplicate registration rejection, createAdapter with missing factory, listByCapability filter |
| `ProviderHttpClient` | Request/response, error classification by status, timeout |
| `Result<T>` helpers | ok/error discrimination |
| `PipelineEngine` | Step orchestration, context passing, abort handling, empty input edge cases |

**Adapter Contract Tests**

| Target | What to Test |
|--------|-------------|
| 5 core adapters | Config schema validation, URL construction, request body shape (mock HTTP) |
| Capability matrix | Which capabilities each adapter declares, correct registration |

**Integration Tests (Vitest + test DB)**

| Target | What to Test |
|--------|-------------|
| tRPC provider router | CRUD flow for provider configs |
| Pipeline API | End-to-end script→storyboard→shot (mock model calls) |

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

### Cleanup

- Delete `apps/web/src/middleware.ts.bak`
- Delete 9 non-core adapter files
- Verify `.gitignore` covers `.superpowers/`, `.claude/settings.json`

### Files

| File | Action |
|------|--------|
| `packages/core/src/provider/__tests__/registry.test.ts` | New |
| `packages/core/src/provider/http/__tests__/client.test.ts` | New |
| `packages/core/src/provider/adapters/__tests__/` | New: 5 adapter contract tests |
| `packages/core/src/pipeline/__tests__/pipeline.test.ts` | New: pipeline engine tests |
| `apps/web/src/server/api/routers/__tests__/provider.test.ts` | New |
| Root `vitest.workspace.ts` | New |
| `.github/workflows/ci.yml` | New |
| `.lintstagedrc.js` | New |
| `apps/web/src/middleware.ts.bak` | Delete |

## Out of Scope

- LibTV feature parity (character consistency, lighting control, model marketplace, team collaboration)
- UI/UX redesign to match liblib.tv aesthetics
- Database schema changes
- Authentication system changes
- Video composition implementation (ComposeStep scaffold in place, ffmpeg integration in follow-up)
- Community-contributed adapters (Anthropic, Ollama, etc. — restored by community as needed)
