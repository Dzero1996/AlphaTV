import PgBoss from "pg-boss";
import { processNodeJob, type NodeJobData } from "./jobs/process-node";
import { composeJob, type ComposeJobData } from "./jobs/compose-job";
import { executeWorkflowJob, type ExecuteWorkflowJobData } from "./jobs/execute-workflow";
import { executeOrchGraphJob, type ExecuteOrchGraphJobData } from "./jobs/execute-orch-graph";

const DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://alphatv:alphatv@localhost:5432/alphatv";

async function main() {
  const boss = new PgBoss(DATABASE_URL);

  boss.on("error", (error) => {
    console.error("pg-boss error:", error);
  });

  await boss.start();
  console.log("Worker started, pg-boss connected");

  // Register job handlers
  await boss.work("execute-workflow", (jobs) => executeWorkflowJob(jobs[0]?.data as ExecuteWorkflowJobData | undefined));
  await boss.work("process-node", (jobs) => processNodeJob(jobs[0]?.data as NodeJobData | undefined));
  await boss.work("compose-video", (jobs) => composeJob(jobs[0]?.data as ComposeJobData | undefined));
  await boss.work("execute-orch-graph", (jobs) => executeOrchGraphJob(jobs[0]?.data as ExecuteOrchGraphJobData | undefined));

  console.log("Job handlers registered");

  // Graceful shutdown
  const shutdown = async () => {
    console.log("Shutting down worker...");
    await boss.stop({ graceful: true, timeout: 30_000 });
    process.exit(0);
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((err) => {
  console.error("Worker failed to start:", err);
  process.exit(1);
});
