import { router, protectedProcedure, publicProcedure } from "@/lib/trpc/server";
import { CreateProjectSchema, UpdateProjectSchema } from "@alphatv/core";
import { z } from "zod";

export const projectRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    return ctx.db.project.findMany({
      where: { userId: ctx.user.id },
      orderBy: { updatedAt: "desc" },
      include: { _count: { select: { workflows: true, assets: true } } },
    });
  }),

  getById: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.db.project.findFirst({
        where: { id: input.id, userId: ctx.user.id },
        include: {
          workflows: true,
          assets: { take: 5, orderBy: { createdAt: "desc" } },
        },
      });
    }),

  create: protectedProcedure
    .input(CreateProjectSchema)
    .mutation(async ({ ctx, input }) => {
      return ctx.db.project.create({
        data: { ...input, userId: ctx.user.id! },
      });
    }),

  update: protectedProcedure
    .input(z.object({ id: z.string(), data: UpdateProjectSchema }))
    .mutation(async ({ ctx, input }) => {
      return ctx.db.project.updateMany({
        where: { id: input.id, userId: ctx.user.id },
        data: input.data,
      });
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.db.project.deleteMany({
        where: { id: input.id, userId: ctx.user.id },
      });
    }),
});
