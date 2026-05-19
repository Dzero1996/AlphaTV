import { db } from "@alphatv/db";
import path from "path";
import fs from "fs/promises";

const STORAGE_DIR =
  process.env.STORAGE_DIR ?? path.join(process.cwd(), "..", "..", "storage");

export interface ComposeJobData {
  executionId: string;
  nodeId: string;
  inputUrls: string[];
  config: {
    outputFormat?: string;
    fps?: number;
    addTransitions?: boolean;
    transitionDuration?: number;
  };
}

export async function composeJob(jobData: ComposeJobData | undefined) {
  if (!jobData) return { success: false, error: "No job data" };
  const { executionId, nodeId, inputUrls, config } = jobData;

  console.log(`Composing video for node ${nodeId} with ${inputUrls.length} clips`);

  try {
    // Update node status
    const execution = await db.execution.findUnique({
      where: { id: executionId },
    });
    if (execution) {
      const nodeResults = (execution.nodeResults as Record<string, any>) ?? {};
      nodeResults[nodeId] = {
        nodeId,
        status: "running",
        progress: 0,
        startedAt: new Date().toISOString(),
      };
      await db.execution.update({
        where: { id: executionId },
        data: { nodeResults, status: "running" },
      });
    }

    // In v1, we concatenate with concat demuxer (no re-encoding)
    // For a full implementation, use fluent-ffmpeg or ffmpeg.wasm
    const outputDir = path.join(STORAGE_DIR, executionId, nodeId);
    await fs.mkdir(outputDir, { recursive: true });

    const listFile = path.join(outputDir, "concat-list.txt");
    const listContent = inputUrls
      .map((url) => {
        const localPath = url.startsWith("http")
          ? path.join(
              STORAGE_DIR,
              executionId,
              path.basename(url)
            )
          : url;
        return `file '${localPath}'`;
      })
      .join("\n");
    await fs.writeFile(listFile, listContent);

    const outputPath = path.join(
      outputDir,
      `composed-${Date.now()}.${config.outputFormat ?? "mp4"}`
    );

    // Shell out to ffmpeg for concatenation
    const { exec } = await import("child_process");
    const cmd = `ffmpeg -f concat -safe 0 -i "${listFile}" -c copy "${outputPath}" -y`;

    await new Promise<void>((resolve, reject) => {
      exec(cmd, (error) => {
        if (error) reject(error);
        else resolve();
      });
    });

    // Update as completed
    if (execution) {
      const nodeResults = (execution.nodeResults as Record<string, any>) ?? {};
      nodeResults[nodeId] = {
        nodeId,
        status: "completed",
        progress: 100,
        outputUrls: [outputPath],
        completedAt: new Date().toISOString(),
      };

      const allDone = Object.values(nodeResults).every(
        (r: any) => r.status === "completed" || r.status === "failed"
      );
      await db.execution.update({
        where: { id: executionId },
        data: {
          nodeResults,
          status: allDone ? "completed" : "running",
          ...(allDone ? { completedAt: new Date() } : {}),
        },
      });
    }

    return { success: true, outputPath };
  } catch (error) {
    console.error(`Compose job failed for node ${nodeId}:`, error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
