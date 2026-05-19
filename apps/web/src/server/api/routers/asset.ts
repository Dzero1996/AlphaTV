import { router, protectedProcedure } from "@/lib/trpc/server";
import { z } from "zod";

export const assetRouter = router({
  listAll: protectedProcedure
    .input(
      z.object({
        type: z.enum(["image", "video", "audio", "export"]).optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      return ctx.db.asset.findMany({
        where: {
          project: { userId: ctx.user.id },
          ...(input.type ? { type: input.type } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 50,
        include: { project: { select: { id: true, name: true } } },
      });
    }),

  listByProject: protectedProcedure
    .input(
      z.object({
        projectId: z.string(),
        type: z.enum(["image", "video", "audio", "export"]).optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      return ctx.db.asset.findMany({
        where: {
          projectId: input.projectId,
          project: { userId: ctx.user.id },
          ...(input.type ? { type: input.type } : {}),
        },
        orderBy: { createdAt: "desc" },
      });
    }),

  getById: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      return ctx.db.asset.findFirst({
        where: {
          id: input.id,
          project: { userId: ctx.user.id },
        },
      });
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.db.asset.deleteMany({
        where: {
          id: input.id,
          project: { userId: ctx.user.id },
        },
      });
    }),
});
