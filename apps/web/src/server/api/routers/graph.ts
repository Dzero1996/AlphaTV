import { router, protectedProcedure } from "@/lib/trpc/server";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  OrchestrationEngine,
  WorldExecutor,
  CharacterExecutor,
  SceneExecutor,
  StyleExecutor,
  ScriptExecutor,
  StoryboardExecutor,
  ShotExecutor,
  AudioExecutor,
  ComposeExecutor,
  providerRegistry,
  type OrchestrationGraph,
} from "@alphatv/core";

const OrchestrationNodeSchema = z.object({
  id: z.string(),
  type: z.enum([
    "world",
    "character",
    "scene",
    "style",
    "script",
    "storyboard",
    "shot",
    "audio",
    "compose",
  ]),
  config: z.record(z.unknown()),
});

const OrchestrationEdgeSchema = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  resourceType: z.string(),
});

const OrchestrationGraphSchema = z.object({
  nodes: z.array(OrchestrationNodeSchema),
  edges: z.array(OrchestrationEdgeSchema),
});

const engine = new OrchestrationEngine();
engine.registerExecutor(new WorldExecutor());
engine.registerExecutor(new CharacterExecutor());
engine.registerExecutor(new SceneExecutor());
engine.registerExecutor(new StyleExecutor());
engine.registerExecutor(new ScriptExecutor());
engine.registerExecutor(new StoryboardExecutor());
engine.registerExecutor(new ShotExecutor());
engine.registerExecutor(new AudioExecutor());
engine.registerExecutor(new ComposeExecutor());

export const graphRouter = router({
  run: protectedProcedure
    .input(z.object({ graph: OrchestrationGraphSchema }))
    .mutation(async ({ ctx, input }) => {
      const graph = input.graph as unknown as OrchestrationGraph;

      const validation = engine.validate(graph);
      if (!validation.valid) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: JSON.stringify(validation.errors),
        });
      }

      const result = await engine.run(graph, {
        providers: providerRegistry,
        onProgress: () => {},
      });

      return result;
    }),

  rerun: protectedProcedure
    .input(z.object({ executionId: z.string(), nodeIds: z.array(z.string()) }))
    .mutation(async () => {
      throw new TRPCError({
        code: "NOT_IMPLEMENTED",
        message: "rerun not implemented yet",
      });
    }),
});
