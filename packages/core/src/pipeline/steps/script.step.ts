import { ProviderError, type Result } from "../../provider/errors";
import { Capability, type LLMCapability } from "../../provider/types";
import type { PipelineStep, ScriptInput, Script, ScriptLine, PipelineContext } from "../types";

const SYSTEM_PROMPT = `You are a video script writer. Given a prompt, output structured JSON:
{
  "title": "Video title",
  "lines": [
    { "narration": "Scene narration text", "visualDescription": "What to show visually", "durationMs": 5000 }
  ]
}
Duration per line typically 3000-8000ms. Keep language and tone consistent with the prompt.`;

export class ScriptStep implements PipelineStep<ScriptInput, Script> {
  name = "ScriptStep";

  async execute(input: ScriptInput, ctx: PipelineContext): Promise<Result<Script>> {
    if (!input.prompt || input.prompt.trim().length === 0) {
      return {
        ok: false,
        error: new ProviderError("Prompt is required for script generation", {
          code: "VALIDATION", providerId: "pipeline",
        }),
      };
    }

    ctx.onProgress(this.name, 0);

    const llmProviders = ctx.providers.listByCapability(Capability.LLM);
    if (llmProviders.length === 0) {
      return {
        ok: false,
        error: new ProviderError("No LLM provider configured", {
          code: "VALIDATION", providerId: "pipeline",
        }),
      };
    }

    const providerId = llmProviders[0]!.id;
    const shotCount = input.shotCount ?? 6;
    const language = input.language ?? "en";

    let cap: LLMCapability;
    try {
      cap = ctx.providers.getAdapterCapability<LLMCapability>(
        providerId, Capability.LLM, {}
      );
    } catch (err) {
      return {
        ok: false,
        error: new ProviderError(
          err instanceof Error ? err.message : String(err),
          { code: "PROVIDER", providerId }
        ),
      };
    }

    const prompt = [
      `Write a ${shotCount}-scene script about: ${input.prompt}`,
      input.style ? `Style: ${input.style}` : "",
      language === "zh" ? "Output in Chinese." : "",
    ].filter(Boolean).join("\n");

    const result = await cap.complete({
      prompt,
      systemPrompt: SYSTEM_PROMPT,
      temperature: 0.8,
    });

    if (!result.ok) return result;

    ctx.onProgress(this.name, 50);

    try {
      const cleaned = result.data.replace(/```json\n?|\n?```/g, "").trim();
      const raw = JSON.parse(cleaned);

      const script: Script = {
        title: raw.title ?? "Untitled",
        lines: (raw.lines ?? []).map((line: Record<string, unknown>, i: number): ScriptLine => ({
          narration: String(line.narration ?? `Scene ${i + 1}`),
          visualDescription: String(line.visualDescription ?? ""),
          durationMs: typeof line.durationMs === "number" ? line.durationMs : 5000,
        })),
      };

      ctx.store.set("script", script);
      ctx.onProgress(this.name, 100);
      return { ok: true, data: script };
    } catch (err) {
      return {
        ok: false,
        error: new ProviderError(
          `Failed to parse script JSON: ${err instanceof Error ? err.message : String(err)}`,
          { code: "VALIDATION", providerId: "pipeline" }
        ),
      };
    }
  }
}
