# AlphaTV Product Design

**Status:** Approved
**Date:** 2026-05-20
**Source:** /office-hours session

## Problem Statement

liblib.tv is China's largest AI creation platform — 20M+ users, 100K+ models, 5M daily image generations. But it has three critical flaws:

1. **Closed source** — users can't self-host, can't customize, data and workflows locked into the platform
2. **Incomplete video pipeline** — core product is image generation; video creation (LibTV) only launched March 2026, still early
3. **Steep learning curve** — ComfyUI node workflow is powerful but hostile to beginners

AlphaTV is an **open-source, end-to-end AI video creation platform**. Core differentiators: open-source + self-deployable + complete script→storyboard→video pipeline + more intuitive node editor than ComfyUI.

## What Makes This Cool

One person + AlphaTV = a film team. Input a story, AI generates a storyboard script, creates video clips shot by shot, stitches them into a finished film. The entire process is visualized as a node graph on an infinite canvas — every step transparent, controllable, and editable.

liblib locks user data on their platform. AlphaTV users own their creation environment. liblib's model selection is limited by platform partnerships. AlphaTV connects to any model (domestic + international) — users configure their own API keys and choose providers freely.

## Constraints

- **Team**: Solo developer
- **Tech stack**: pnpm + Turborepo monorepo (apps/web, packages/core, packages/db, packages/auth)
- **Existing code**: Next.js 15 + React 19 + tRPC 11 + Zustand 5 + React Flow + 14 AI provider adapters
- **Timeline**: No external deadline; deliver at a steady cadence
- **Benchmark**: liblib.tv, but open-source

## Premises

Confirmed through discussion:

1. **AlphaTV does not compete on model library size.** liblib has 100K+ models and $130M in funding. AlphaTV's play is "model orchestration layer," not "model warehouse" — deliver a better integration and orchestration experience, not hoard model assets.

2. **"Open-source, self-deployable" is the core moat.** Not an afterthought, not a README badge. Users deploy AlphaTV, configure their own API keys, and own their creation environment. Data stays local, features are customizable, workflows are shareable.

3. **The end-to-end video pipeline (script→storyboard→video stitching) is the MVP.** Not image generation, not a model management dashboard — the complete text-to-film pipeline. liblib's LibTV just launched this, so the window is still open.

4. **First version needs only 5 core model adapters, deep over broad.** Trim the existing 14 adapters to: 1 LLM (script writing), 2 text-to-image (storyboarding), 2 image-to-video (shot generation). Each adapter gets proper type safety, error handling, and streaming support.

## Approaches Considered

### Approach A: Fastest to Usable

Cut everything non-essential, keep 3 model adapters, assemble the script→storyboard→video pipeline directly. Demo-ready this weekend. No architecture refactoring — pay down tech debt later.

### Approach B: Foundation First (Selected)

Execute phases 1-3 of the architecture refactor (type safety → shared HTTP client → unified error handling) to build a solid engineering foundation. Trim 14 adapters to 5 core ones and deepen each. Then build the video pipeline on the clean foundation.

### Approach C: Engine First, UI Later

Don't touch existing web code. Build a new pipeline engine module in packages/core (pure TypeScript), independent of Next.js. Once the engine is complete, the web UI becomes a thin shell.

## Selected Approach

**Approach B: Foundation First.**

Rationale: Build the foundation properly before stacking features — avoid having to tear everything down later. Approach A is fastest but tech debt compounds and slows future iterations. Approach C (engine/UI separation) is a good architectural direction, but can be absorbed into Approach B's phases 2-3 (the shared HTTP client naturally forms the engine's infrastructure layer).

### Execution Strategy: Two Acts

**Act I: Architecture Foundation (Phases 1-3, ~2 weeks)**
- Phase 1: Type-safe Provider registration — eliminate all `as any`
- Phase 2: Shared HTTP client — unified fetch/stream/upload across adapters
- Phase 3: Unified error handling — `Result<T>` + `ProviderError`, stop ad-hoc throw/return patterns
- Concurrent: Trim 14 adapters to 5 core ones (OpenAI, DeepSeek, Replicate, fal.ai, ComfyUI), make each deep and solid

**Act II: Video Pipeline (after Act I)**
- Script node (LLM generates storyboard script)
- Storyboard node (text-to-image, one image per narration line)
- Shot node (image-to-video, storyboard images become video clips)
- Compose node (stitch all clips + narration audio track)
- Visualize the entire pipeline on a React Flow canvas

## Open Questions

- Video composition: client-side (ffmpeg.wasm) or server-side (Node.js + ffmpeg)? Former needs no server resources but has performance limits; latter requires a worker service
- Character consistency: liblib has a character hub — does AlphaTV v1 need this?
- Should ComfyUI nodes remain as adapters, or simplify to direct API calls?

## Success Criteria

- A developer clones the repo, configures API keys, runs `pnpm dev`, and can create script→storyboard→video nodes on the canvas and execute the full pipeline
- All 5 core adapter configs are type-safe — invalid fields produce compile errors, not runtime explosions
- All HTTP calls go through the shared client, errors return unified format (`Result<T>`)

## Distribution Plan

- **Distribution**: GitHub open-source repo, MIT or Apache 2.0 license
- **Deployment**: Docker Compose one-click deploy (PostgreSQL + Next.js + Worker)
- **CI/CD**: GitHub Actions (typecheck + lint + test), auto-publish Docker images
- **Docs**: README quickstart + bilingual documentation

## Next Steps

1. Execute Phase 1 (type-safe Provider registration) — reference the existing implementation plan at `docs/superpowers/plans/2026-05-20-architecture-refactor-plan.md`
2. Trim 14 adapters to 5 core ones (OpenAI, DeepSeek, Replicate, fal.ai, ComfyUI)
3. Execute Phase 2 (shared HTTP client) and Phase 3 (unified error handling) in order
4. Build the video pipeline on the clean foundation
