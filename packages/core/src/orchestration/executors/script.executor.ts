import { ProviderError } from "../../provider/errors";
import type { Result } from "../../provider/errors";
import { Capability, type LLMCapability } from "../../provider/types";
import type { NodeExecutor, ExecutionContext } from "./types";
import type { Script, ScriptLine, Character } from "../types";

const SYSTEM_PROMPT = `You are a scriptwriter. Given character information and genre, output structured JSON:
{
  "title": "Title",
  "lines": [
    { "narration": "Scene narration text", "visualDescription": "What to show visually", "durationMs": 5000 }
  ]
}
Write in the same language as the input. Duration per line 3000-8000ms.`;

export class ScriptExecutor
  implements NodeExecutor<
    { type: "script"; providerId: string; genre?: string; targetDurationMs?: number },
    Script
  >
{
  readonly nodeType = "script";
  readonly inputResourceTypes = ["character"] as const;
  readonly outputResourceType = "script";

  async execute(
    config: { type: "script"; providerId: string; genre?: string; targetDurationMs?: number },
    resources: Record<string, unknown>,
    ctx: ExecutionContext,
  ): Promise<Result<Script>> {
    const character = resources.character as Character | undefined;
    const characterContext = character
      ? `Character: ${character.name} — ${character.personality}. Appearance: ${character.appearance}. Background: ${character.background}`
      : "";

    const cap = ctx.providers.getAdapterCapability<LLMCapability>(
      config.providerId,
      Capability.LLM,
      {},
    );

    const prompt = [
      characterContext,
      config.genre ? `Genre: ${config.genre}` : "",
      "Write a script featuring this character.",
    ]
      .filter(Boolean)
      .join("\n");

    const result = await cap.complete({
      prompt,
      systemPrompt: SYSTEM_PROMPT,
      temperature: 0.8,
    });

    if (!result.ok) return result;

    try {
      const cleaned = result.data.replace(/```json\n?|\n?```/g, "").trim();
      const raw = JSON.parse(cleaned);
      const script: Script = {
        title: raw.title ?? "Untitled",
        lines: (raw.lines ?? []).map(
          (line: Record<string, unknown>, i: number): ScriptLine => ({
            narration: String(line.narration ?? `Scene ${i + 1}`),
            visualDescription: String(line.visualDescription ?? ""),
            durationMs:
              typeof line.durationMs === "number" ? line.durationMs : 5000,
          }),
        ),
      };
      return { ok: true, data: script };
    } catch {
      return {
        ok: false,
        error: new ProviderError("Failed to parse script JSON", {
          code: "VALIDATION",
          providerId: config.providerId,
        }),
      };
    }
  }
}
