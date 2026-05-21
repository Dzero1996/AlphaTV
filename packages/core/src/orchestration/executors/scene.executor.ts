import { z } from "zod";
import type { NodeExecutor, ExecutionContext } from "./types";
import { Capability, type LLMCapability } from "../../provider/types";
import type { Result } from "../../provider/errors";
import type { Scene, WorldSetting } from "../types";

const SceneSchema = z.object({
  location: z.string(),
  time: z.string(),
  mood: z.string(),
  description: z.string(),
});

export class SceneExecutor
  implements NodeExecutor<
    { type: "scene"; providerId: string; location: string; mood: string },
    Scene
  >
{
  readonly nodeType = "scene";
  readonly inputResourceTypes = ["worldSetting"] as const;
  readonly outputResourceType = "scene";

  async execute(
    config: { type: "scene"; providerId: string; location: string; mood: string },
    resources: Record<string, unknown>,
    ctx: ExecutionContext,
  ): Promise<Result<Scene>> {
    const world = resources.worldSetting as WorldSetting | undefined;
    const worldCtx = world
      ? `In the world of ${world.name}: ${world.description}`
      : "";

    const cap = ctx.providers.getAdapterCapability<LLMCapability>(
      config.providerId, Capability.LLM, {},
    );
    const result = await cap.completeStructured({
      prompt: [
        worldCtx,
        `Design a scene: ${config.location}, mood: ${config.mood}`,
      ]
        .filter(Boolean)
        .join("\n"),
      systemPrompt: "You are a scene designer. Output structured scene data.",
      schema: SceneSchema,
      temperature: 0.7,
    });
    if (!result.ok) return result;
    return { ok: true, data: result.data as Scene };
  }
}
