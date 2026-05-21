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
  QUEUE_NAMES,
  type OrchestrationGraph,
} from "@alphatv/core";
import { getPgboss } from "@/lib/pgboss";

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
    .input(z.object({ graph: OrchestrationGraphSchema, workflowId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const graph = input.graph as unknown as OrchestrationGraph;

      const validation = engine.validate(graph);
      if (!validation.valid) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: JSON.stringify(validation.errors),
        });
      }

      // Verify workflow belongs to user
      const workflow = await ctx.db.workflow.findFirst({
        where: {
          id: input.workflowId,
          project: { userId: ctx.user.id },
        },
      });
      if (!workflow) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Workflow not found",
        });
      }

      // Create execution record
      const execution = await ctx.db.execution.create({
        data: {
          workflowId: input.workflowId,
          status: "pending",
          nodeResults: {},
        },
      });

      // Dispatch to worker
      const boss = await getPgboss();
      await boss.publish(QUEUE_NAMES.EXECUTE_ORCH_GRAPH, {
        executionId: execution.id,
        workflowId: input.workflowId,
      });

      return { executionId: execution.id };
    }),

  getStatus: protectedProcedure
    .input(z.object({ executionId: z.string() }))
    .query(async ({ ctx, input }) => {
      const execution = await ctx.db.execution.findFirst({
        where: {
          id: input.executionId,
          workflow: { project: { userId: ctx.user.id } },
        },
      });

      if (!execution) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Execution not found",
        });
      }

      return execution;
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
