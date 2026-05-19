import { router, protectedProcedure } from "@/lib/trpc/server";
import {
  ExecuteWorkflowSchema,
  validateWorkflow,
  getTopologicalOrder,
  QUEUE_NAMES,
} from "@alphatv/core";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { getPgboss } from "@/lib/pgboss";

export const executionRouter = router({
  execute: protectedProcedure
    .input(ExecuteWorkflowSchema)
    .mutation(async ({ ctx, input }) => {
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

      const graph = workflow.graphData as {
        nodes: Array<{
          id: string;
          type: string;
          position: { x: number; y: number };
          data: Record<string, unknown>;
        }>;
        edges: Array<unknown>;
        viewport?: unknown;
      };

      // Validate the workflow graph
      const validation = validateWorkflow(graph as any);
      if (!validation.valid) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Workflow validation failed: ${validation.errors.map((e) => e.message).join("; ")}`,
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

      const orderedNodes = getTopologicalOrder(graph as any);
      const nodeResults: Record<string, unknown> = {};

      for (const node of orderedNodes) {
        nodeResults[node.id] = {
          nodeId: node.id,
          status: "pending",
          progress: 0,
        };
      }

      await ctx.db.execution.update({
        where: { id: execution.id },
        data: {
          status: "queued",
          nodeResults: nodeResults as any,
        },
      });

      // Dispatch to worker via pg-boss
      const boss = await getPgboss();
      await boss.publish(QUEUE_NAMES.EXECUTE_WORKFLOW, {
        executionId: execution.id,
        workflowId: input.workflowId,
      });

      return { executionId: execution.id, nodeOrder: orderedNodes.map((n) => n.id) };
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

  list: protectedProcedure
    .input(z.object({ workflowId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.db.execution.findMany({
        where: {
          workflowId: input.workflowId,
          workflow: { project: { userId: ctx.user.id } },
        },
        orderBy: { createdAt: "desc" },
      });
    }),
});
