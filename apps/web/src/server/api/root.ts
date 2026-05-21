import { router } from "@/lib/trpc/server";
import { projectRouter } from "./routers/project";
import { workflowRouter } from "./routers/workflow";
import { executionRouter } from "./routers/execution";
import { providerRouter } from "./routers/provider";
import { assetRouter } from "./routers/asset";
import { userRouter } from "./routers/user";
import { graphRouter } from "./routers/graph";

export const appRouter = router({
  project: projectRouter,
  workflow: workflowRouter,
  execution: executionRouter,
  provider: providerRouter,
  asset: assetRouter,
  user: userRouter,
  graph: graphRouter,
});

export type AppRouter = typeof appRouter;
