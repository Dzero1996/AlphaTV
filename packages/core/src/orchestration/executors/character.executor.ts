import { z } from "zod";
import type { NodeExecutor, ExecutionContext } from "./types";
import { Capability, type LLMCapability } from "../../provider/types";
import type { Result } from "../../provider/errors";
import type { Character, WorldSetting } from "../types";

const CharacterSchema = z.object({
  name: z.string(),
  appearance: z.string(),
  personality: z.string(),
  background: z.string(),
  referenceImages: z.array(z.string()).default([]),
});

export class CharacterExecutor
  implements NodeExecutor<
    { type: "character"; providerId: string; name: string; description: string; outputCount: number },
    Character
  >
{
  readonly nodeType = "character";
  readonly inputResourceTypes = ["worldSetting"] as const;
  readonly outputResourceType = "character";

  async execute(
    config: { type: "character"; providerId: string; name: string; description: string; outputCount: number },
    resources: Record<string, unknown>,
    ctx: ExecutionContext,
  ): Promise<Result<Character>> {
    const world = resources.worldSetting as WorldSetting | undefined;
    const worldContext = world
      ? `World: ${world.name} (${world.atmosphere}), Location: ${world.location}, Era: ${world.era}`
      : "";

    const cap = ctx.providers.getAdapterCapability<LLMCapability>(
      config.providerId, Capability.LLM, {},
    );

    const result = await cap.completeStructured({
      prompt: [
        `Create a character named "${config.name}": ${config.description}`,
        worldContext,
      ].filter(Boolean).join("\n"),
      systemPrompt:
        "You are a character designer. Output structured character data with name, appearance, personality, background. Make characters vivid and distinct.",
      schema: CharacterSchema,
      temperature: 0.9,
    });

    if (!result.ok) return result;
    return { ok: true, data: result.data as Character };
  }
}
