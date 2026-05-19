export { trpc } from "./client";
export { TRPCProvider } from "./react";
export type { RouterOutputs, RouterInputs } from "./types";
// Server utilities (createTRPCContext, protectedProcedure, publicProcedure)
// must be imported directly from "@/lib/trpc/server" — NOT from here
