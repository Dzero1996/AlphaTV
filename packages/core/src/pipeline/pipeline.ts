import { ProviderError, isErr, type Result } from "../provider/errors";
import type { PipelineStep, PipelineContext, PipelineStore, ScriptInput, FinalVideo } from "./types";
import { ScriptStep } from "./steps/script.step";
import { StoryboardStep } from "./steps/storyboard.step";
import { ShotStep } from "./steps/shot.step";
import { ComposeStep } from "./steps/compose.step";

export class VideoPipeline {
  private steps: PipelineStep<any, any>[];

  constructor(steps?: PipelineStep<any, any>[]) {
    this.steps = steps ?? [
      new ScriptStep(),
      new StoryboardStep(),
      new ShotStep(),
      new ComposeStep(),
    ];
  }

  async run(input: ScriptInput, ctx: PipelineContext): Promise<Result<FinalVideo>> {
    let current: any = input;

    for (const step of this.steps) {
      if (ctx.signal?.aborted) {
        return {
          ok: false,
          error: new ProviderError("Pipeline aborted", {
            code: "UNKNOWN", providerId: "pipeline",
          }),
        };
      }

      const result = await step.execute(current, ctx);
      if (isErr(result)) return result;
      current = result.data;
    }

    return { ok: true, data: current as FinalVideo };
  }
}

export function createPipelineStore(): PipelineStore {
  const data = new Map<string, unknown>();
  return {
    get<T>(key: string): T | undefined { return data.get(key) as T | undefined; },
    set<T>(key: string, value: T): void { data.set(key, value); },
  };
}
