import type { NodeExecutor, ExecutionContext } from "./types";
import { Capability, type LLMCapability } from "../../provider/types";
import { ProviderError } from "../../provider/errors";
import type { Result } from "../../provider/errors";
import type { WorldSetting } from "../types";

const SYSTEM_PROMPT = `You are a worldbuilding AI. Given a creative prompt, output structured JSON:
{
  "name": "World name",
  "description": "Detailed world description",
  "era": "Time period",
  "location": "Geographic setting",
  "atmosphere": "Mood and tone"
}
Keep all output in the same language as the prompt.`;

export class WorldExecutor
  implements NodeExecutor<{ type: "world"; providerId: string; prompt: string }, WorldSetting>
{
  readonly nodeType = "world";
  readonly inputResourceTypes = [] as const;
  readonly outputResourceType = "worldSetting";

  async execute(
    config: { type: "world"; providerId: string; prompt: string },
    _resources: Record<string, unknown>,
    ctx: ExecutionContext,
  ): Promise<Result<WorldSetting>> {
    const cap = ctx.providers.getAdapterCapability<LLMCapability>(
      config.providerId, Capability.LLM, {},
    );
    const result = await cap.complete({
      prompt: config.prompt,
      systemPrompt: SYSTEM_PROMPT,
      temperature: 0.8,
    });
    if (!result.ok) return result;

    try {
      const cleaned = result.data.replace(/```json\n?|\n?```/g, "").trim();
      const raw = JSON.parse(cleaned);
      return {
        ok: true,
        data: {
          name: raw.name ?? "Untitled World",
          description: raw.description ?? "",
          era: raw.era ?? "",
          location: raw.location ?? "",
          atmosphere: raw.atmosphere ?? "",
        },
      };
    } catch {
      return {
        ok: false,
        error: new ProviderError("Failed to parse world setting JSON", {
          code: "VALIDATION", providerId: config.providerId,
        }),
      };
    }
  }
}
