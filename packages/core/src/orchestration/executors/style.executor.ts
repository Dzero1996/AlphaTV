import { z } from "zod";
import type { NodeExecutor, ExecutionContext } from "./types";
import { Capability, type LLMCapability } from "../../provider/types";
import type { Result } from "../../provider/errors";
import type { Style, WorldSetting } from "../types";

const StyleSchema = z.object({
  visualStyle: z.string(),
  colorPalette: z.string(),
  lighting: z.string(),
  description: z.string(),
});

export class StyleExecutor
  implements NodeExecutor<
    { type: "style"; providerId: string; stylePrompt: string },
    Style
  >
{
  readonly nodeType = "style";
  readonly inputResourceTypes = ["worldSetting"] as const;
  readonly outputResourceType = "style";

  async execute(
    config: { type: "style"; providerId: string; stylePrompt: string },
    resources: Record<string, unknown>,
    ctx: ExecutionContext,
  ): Promise<Result<Style>> {
    const world = resources.worldSetting as WorldSetting | undefined;
    const worldCtx = world
      ? `For the world of ${world.name} (${world.atmosphere})`
      : "";

    const cap = ctx.providers.getAdapterCapability<LLMCapability>(
      config.providerId, Capability.LLM, {},
    );
    const result = await cap.completeStructured({
      prompt: [
        worldCtx,
        `Define a visual style: ${config.stylePrompt}`,
      ]
        .filter(Boolean)
        .join("\n"),
      systemPrompt:
        "You are a visual style director. Output structured style data with visualStyle, colorPalette, lighting, description.",
      schema: StyleSchema,
      temperature: 0.8,
    });
    if (!result.ok) return result;
    return { ok: true, data: result.data as Style };
  }
}
