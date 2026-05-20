# Architecture Refactor Design

**Status:** Approved  
**Date:** 2026-05-20  
**Scope:** AlphaTV monorepo — type safety, HTTP layer, error handling, state management, testing, CI

## Context

AlphaTV is an open-source AI video creation platform (Next.js 15 + tRPC + React Flow + Zustand). The project is at 3 commits. A codebase review identified 6 categories of architecture issues. This refactor fixes them in dependency order, establishing a solid engineering foundation before feature and UX parity work against LibTV.

## Guiding Principles

- **Type safety end-to-end.** No `as any` escapes in the provider chain.
- **Don't repeat yourself.** Shared HTTP and error infrastructure, not 14 copies.
- **Every Phase is a standalone PR.** No multi-thousand-line monolith diffs.
- **Test what you build.** Each Phase introduces or expands test coverage for the code it touches.

## Phase 1: Type-Safe Provider Registration

**Current state:** `AdapterFactory = (config: unknown) => ProviderAdapter`. All 14 registrations cast `as any`. The Zod schema has no compile-time connection to the adapter's config type.

**Target:** Generic `ProviderRegistry` that links schema → config → adapter.

```
// Before
type AdapterFactory = (config: unknown) => ProviderAdapter
providerRegistry.register(p, (cfg) => createAdapter(cfg as any))

// After
type AdapterFactory<S extends z.ZodSchema> = (config: z.infer<S>) => ProviderAdapter
providerRegistry.register(p, createAdapter) // no cast
```

### Changes

- `AIProvider` gains a generic `S extends z.ZodSchema` parameter for `configSchema`
- `AdapterFactory<S>` replaces the untyped function signature
- `ProviderRegistry.register<S>()` constrains factory to match provider's schema
- All 14 adapter files: remove `as any` from registration calls
- All 14 adapter files: remove `as any` / `as unknown` from config consumption (they get proper inference)

### Files

| File | Action |
|------|--------|
| `packages/core/src/provider/types.ts` | Add generic to AIProvider, AdapterFactory |
| `packages/core/src/provider/registry.ts` | Generic register, createAdapter |
| `packages/core/src/provider/adapters/index.ts` | Remove all `as any` |
| `packages/core/src/provider/adapters/*.adapter.ts` | Remove config type casts |

### Risks

- Zod `z.infer<>` may widen on complex schemas (refinements, transforms). If so, use explicit config type alias per provider. Unlikely given current flat object schemas.

## Phase 2: Shared HTTP Client

**Current state:** Every adapter implements its own `fetch()` → status check → JSON parse → error handling. ~40 duplicated lines per adapter, ~560 lines total across 14 adapters.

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

  // File upload for img2img, etc.
  async upload(path: string, formData: FormData): Promise<unknown>
}
```

Every adapter gets a `client` instance. The OpenAI adapter becomes:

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
| `packages/core/src/provider/adapters/*.adapter.ts` | Replace raw fetch with client |

### Risks

- Streaming (SSE) is provider-specific. The client provides building blocks but adapters still handle their own parsing of stream events. Fine for now.

## Phase 3: Unified Error Handling

**Current state:** OpenAI adapter `throw Error(...)`, Replicate adapter returns `{ status: "failed", error: "..." }`, Custom adapter mixes both. Caller cannot predict behavior.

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

### Error classification logic (in ProviderHttpClient)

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
| `packages/core/src/provider/types.ts` | Update capability interfaces to Result<T> |
| `packages/core/src/provider/adapters/*.adapter.ts` | Return Result, stop throwing |
| `apps/web/src/server/api/routers/provider.ts` | Handle Result in API layer |

## Phase 4: State Management Refactor

**Current state:** Module-level `let nodeCounter = 0` in editor-store.ts. Four Zustand stores without middleware. Cross-store coupling via `useXStore.getState()`.

### Changes

- `nodeCounter` moved into `useEditorStore` internal state
- All stores: add `devtools()` middleware (dev only) and `persist()` where applicable
- `useWorkflowStore`: persist to localStorage for draft recovery
- Cross-store coordination: `useEditorStore.addNode()` calls `useWorkflowStore.getState().setIsDirty(true)` — make this explicit via an `onGraphChange` callback pattern or a lightweight event bus
- Add `reset()` and `hydrate()` to editor-store for project switching

### Files

| File | Action |
|------|--------|
| `apps/web/src/stores/editor-store.ts` | Remove nodeCounter module var; add middleware |
| `apps/web/src/stores/workflow-store.ts` | Add persist middleware |
| `apps/web/src/stores/provider-store.ts` | Add devtools middleware |
| `apps/web/src/stores/ui-store.ts` | Add devtools middleware |

## Phase 5: Testing Infrastructure

**Current state:** Zero tests.

### Test categories

**Unit (Vitest)**

| Target | What to test |
|--------|-------------|
| `ProviderRegistry` | register duplicate rejection, createAdapter missing factory, listByCapability filter |
| `ProviderHttpClient` | request/response, error classification by status, timeout |
| `Result<T>` helpers | ok/error discrimination |
| `WorkflowValidator` | valid graph, cycle detection, missing connections |

**Adapter contract tests**

| Target | What to test |
|--------|-------------|
| Each adapter | Config schema validation, URL construction, request body shape (mock HTTP) |

**Integration (Vitest + test DB)**

| Target | What to test |
|--------|-------------|
| tRPC provider router | Create/read/update/delete config flow |
| tRPC project router | CRUD with auth |

### Files

| File | Action |
|------|--------|
| `packages/core/src/provider/__tests__/registry.test.ts` | New |
| `packages/core/src/provider/http/__tests__/client.test.ts` | New |
| `packages/core/src/provider/adapters/__tests__/openai.adapter.test.ts` | New |
| `packages/core/src/workflow/__tests__/validate.test.ts` | New |
| `apps/web/src/server/api/routers/__tests__/provider.test.ts` | New |
| Root `vitest.config.ts` / `vitest.workspace.ts` | New |

## Phase 6: Engineering Infrastructure

### CI/CD (GitHub Actions)

```yaml
# .github/workflows/ci.yml
name: CI
on: [push, pull_request]
jobs:
  typecheck: pnpm run typecheck
  lint: pnpm run lint
  test: pnpm run test
```

### Pre-commit (lint-staged)

Format + lint on staged files. No typecheck in pre-commit (too slow). CI catches type errors.

### Logging

Minimal structured logger:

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

Default implementation: `console`-based. Later: pluggable transport (pino, winston, etc.).

### Cleanup

- Delete `apps/web/src/middleware.ts.bak`
- Verify `.gitignore` covers `.superpowers/`, `.claude/settings.json`

### Files

| File | Action |
|------|--------|
| `.github/workflows/ci.yml` | New |
| `.lintstagedrc.js` / `lint-staged.config.js` | New |
| `packages/core/src/logger.ts` | New |
| `apps/web/src/middleware.ts.bak` | Delete |

## Execution Order

```
Phase 1 (type safety) ──→ Phase 2 (HTTP client) ──→ Phase 3 (error handling)
                                                          │
Phase 4 (state mgmt) ←────────────────────────────────────┘ (independent after Phase 1)
Phase 5 (testing)    ←── runs in parallel with Phase 4
Phase 6 (CI/infra)   ←── runs in parallel with Phase 5
```

Phases 1→2→3 are sequential (each builds on the prior). Phases 4, 5, 6 can start after Phase 1 and run in parallel.

## Out of Scope

- Feature parity with LibTV (new node types, ComfyUI integration, model marketplace)
- UI/UX redesign to match liblib.tv aesthetics
- Database schema changes
- Authentication system changes
- Any runtime behavior changes beyond return types (Result<T>)
