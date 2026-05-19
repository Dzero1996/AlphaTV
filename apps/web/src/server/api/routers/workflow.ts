import { router, protectedProcedure } from "@/lib/trpc/server";
import { CreateWorkflowSchema, UpdateWorkflowSchema } from "@alphatv/core";
import { z } from "zod";

export const workflowRouter = router({
  list: protectedProcedure
    .input(z.object({ projectId: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.db.workflow.findMany({
        where: {
          projectId: input.projectId,
          project: { userId: ctx.user.id },
        },
        orderBy: { updatedAt: "desc" },
      });
    }),

  getById: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.db.workflow.findFirst({
        where: {
          id: input.id,
          project: { userId: ctx.user.id },
        },
        include: {
          executions: { take: 5, orderBy: { createdAt: "desc" } },
        },
      });
    }),

  create: protectedProcedure
    .input(CreateWorkflowSchema)
    .mutation(async ({ ctx, input }) => {
      return ctx.db.workflow.create({
        data: {
          name: input.name,
          projectId: input.projectId,
          graphData: (input.graphData ?? { nodes: [], edges: [] }) as any,
        },
      });
    }),

  update: protectedProcedure
    .input(z.object({ id: z.string(), data: UpdateWorkflowSchema }))
    .mutation(async ({ ctx, input }) => {
      return ctx.db.workflow.updateMany({
        where: {
          id: input.id,
          project: { userId: ctx.user.id },
        },
        data: input.data as any,
      });
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.db.workflow.deleteMany({
        where: {
          id: input.id,
          project: { userId: ctx.user.id },
        },
      });
    }),
});
