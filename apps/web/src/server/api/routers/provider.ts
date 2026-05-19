import { router, protectedProcedure } from "@/lib/trpc/server";
import {
  CreateProviderConfigSchema,
  UpdateProviderConfigSchema,
  providerRegistry,
} from "@alphatv/core";
import { z } from "zod";

function encryptConfig(config: unknown): string {
  // v1: simple base64 encoding (not cryptographically secure)
  // Production should use AES-256-GCM with a secret key
  return Buffer.from(JSON.stringify(config)).toString("base64");
}

function decryptConfig(encrypted: string): unknown {
  return JSON.parse(Buffer.from(encrypted, "base64").toString("utf-8"));
}

export const providerRouter = router({
  listBuiltIn: protectedProcedure.query(() => {
    return providerRegistry.listAll().map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      category: p.category,
      capabilities: p.capabilities,
      configFields: p.configFields,
    }));
  }),

  listUserConfigs: protectedProcedure.query(async ({ ctx }) => {
    const configs = await ctx.db.providerConfig.findMany({
      where: { userId: ctx.user.id },
      orderBy: { createdAt: "desc" },
    });
    return configs.map((c: { id: string; providerId: string; label: string; isDefault: boolean; config: string }) => ({
      id: c.id,
      providerId: c.providerId,
      label: c.label,
      isDefault: c.isDefault,
      config: decryptConfig(c.config),
    }));
  }),

  create: protectedProcedure
    .input(CreateProviderConfigSchema)
    .mutation(async ({ ctx, input }) => {
      return ctx.db.providerConfig.create({
        data: {
          userId: ctx.user.id!,
          providerId: input.providerId,
          label: input.label,
          config: encryptConfig(input.config),
          isDefault: input.isDefault,
        },
      });
    }),

  update: protectedProcedure
    .input(z.object({ id: z.string(), data: UpdateProviderConfigSchema }))
    .mutation(async ({ ctx, input }) => {
      const updateData: Record<string, unknown> = {};
      if (input.data.label !== undefined) updateData.label = input.data.label;
      if (input.data.config !== undefined)
        updateData.config = encryptConfig(input.data.config);
      if (input.data.isDefault !== undefined)
        updateData.isDefault = input.data.isDefault;

      return ctx.db.providerConfig.updateMany({
        where: { id: input.id, userId: ctx.user.id },
        data: updateData,
      });
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.db.providerConfig.deleteMany({
        where: { id: input.id, userId: ctx.user.id },
      });
    }),
});
