import { db } from "@alphatv/db";
import {
  providerRegistry,
  Capability,
  NodeType,
  type VideoClip,
  type CompositionRecipe,
  type TransitionConfig,
  type SubtitleConfig,
} from "@alphatv/core";
import path from "path";
import fs from "fs/promises";
import { composeJob } from "./compose-job";

const STORAGE_DIR =
  process.env.STORAGE_DIR ?? path.join(process.cwd(), "..", "..", "storage");

export interface NodeJobData {
  executionId: string;
  workflowId: string;
  nodeId: string;
  nodeType: NodeType;
  nodeConfig: Record<string, unknown>;
  providerConfigId?: string;
  inputData?: Record<string, unknown>;
}

export async function processNodeJob(jobData: NodeJobData | undefined) {
  if (!jobData) return { success: false, nodeId: "unknown", error: "No job data" };
  const { executionId, nodeId, nodeType, nodeConfig, providerConfigId, inputData } =
    jobData;

  console.log(`Processing node ${nodeId} (${nodeType})`);

  try {
    // Update node status to running
    await updateNodeStatus(executionId, nodeId, "running", 0);

    let outputData: unknown;
    let outputUrls: string[] = [];

    if (nodeType === NodeType.Compose) {
      const upstreamUrls = (inputData?.outputUrls as string[]) ?? [];
      const clips: VideoClip[] = upstreamUrls.map((url, i) => ({
        frame: {
          line: {
            narration: "",
            visualDescription: "",
            durationMs: (inputData?.clipDurations as number[])?.[i] ?? 3000,
          },
          imageUrl: "",
          prompt: "",
          modelId: "",
        },
        videoUrl: url,
        durationMs: (inputData?.clipDurations as number[])?.[i] ?? 3000,
        modelId: "",
      }));

      if (clips.length > 0) {
        const transitions: TransitionConfig[] = [];
        const transType = (nodeConfig.transitionType as string) ?? "none";
        if (transType !== "none") {
          for (let i = 0; i < clips.length - 1; i++) {
            transitions.push({
              type: transType as TransitionConfig["type"],
              durationMs: (nodeConfig.transitionDurationMs as number) ?? 500,
            });
          }
        }

        const subtitleConfig: SubtitleConfig = {
          fontSize: (nodeConfig.subtitleFontSize as number) ?? 24,
          fontColor: (nodeConfig.subtitleFontColor as string) ?? "white",
          position: ((nodeConfig.subtitlePosition as string) ?? "bottom") as "bottom" | "top",
          burnToVideo: (nodeConfig.burnSubtitles as boolean) ?? true,
        };

        const recipe: CompositionRecipe = {
          outputFormat: "mp4",
          width: (nodeConfig.outputWidth as number) ?? 1920,
          height: (nodeConfig.outputHeight as number) ?? 1080,
          fps: (nodeConfig.fps as number) ?? 30,
          clips,
          transitions,
          audioTracks: [],
          subtitleConfig,
          subtitleSrt: "",
        };

        const storageDir = STORAGE_DIR;
        const downloadDir = path.join(storageDir, executionId, nodeId);

        const composeResult = await composeJob({
          executionId,
          nodeId,
          recipe,
          downloadDir,
        });

        outputData = { composed: true, recipe };
        outputUrls = composeResult.success ? [composeResult.outputPath!] : [];
      } else {
        outputData = { composed: false, error: "No upstream clips" };
        outputUrls = [];
      }
    } else {
      // Resolve provider adapter
      if (providerConfigId) {
        const providerConfig = await db.providerConfig.findUnique({
          where: { id: providerConfigId },
        });
        if (!providerConfig) {
          throw new Error(`Provider config ${providerConfigId} not found`);
        }

        const config = JSON.parse(
          Buffer.from(providerConfig.config, "base64").toString("utf-8")
        );

        // Map node type to capability
        const capability = nodeTypeToCapability(nodeType);
        if (!capability) {
          throw new Error(`Node type ${nodeType} has no mapped capability`);
        }

        const cap = providerRegistry.getAdapterCapability(
          providerConfig.providerId,
          capability,
          config
        );

        // Execute the generation
        const input = buildInput(nodeType, nodeConfig, inputData);
        const result = await executeCapability(cap, input, nodeType);

        outputData = result;
        outputUrls = result.outputUrls ?? [];

        // Download assets locally
        if (outputUrls.length > 0) {
          await downloadAssets(executionId, nodeId, outputUrls);
        }
      } else {
        throw new Error(`Node ${nodeId} has no provider configured`);
      }
    }

    // Update node status to completed
    await updateNodeStatus(executionId, nodeId, "completed", 100, outputData, outputUrls);

    return { success: true, nodeId, outputUrls };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Node ${nodeId} failed:`, message);
    await updateNodeStatus(executionId, nodeId, "failed", 0, undefined, [], message);
    return { success: false, nodeId, error: message };
  }
}

function nodeTypeToCapability(nodeType: NodeType): Capability | null {
  switch (nodeType) {
    case NodeType.Script:
    case NodeType.Storyboard:
      return Capability.LLM;
    case NodeType.ImageShot:
      return Capability.TextToImage;
    case NodeType.AudioShot:
      return Capability.TextToSpeech;
    case NodeType.VideoShot:
      return Capability.TextToVideo;
    default:
      return null;
  }
}

function buildInput(
  nodeType: NodeType,
  config: Record<string, unknown>,
  inputData?: Record<string, unknown>
): any {
  const baseInput = { ...config, ...(inputData ?? {}) };

  switch (nodeType) {
    case NodeType.Script:
      return {
        prompt: `Write a ${config.genre ?? "short film"} script with target duration ${config.targetDuration ?? 60} seconds. Topic: ${inputData?.script ?? config.prompt ?? "A creative story"}`,
        systemPrompt:
          "You are a professional screenwriter. Write scripts in JSON format with scenes, characters, dialogue, and timing.",
        model: config.model,
        temperature: config.temperature,
      };
    case NodeType.Storyboard:
      return {
        prompt: `Create a detailed storyboard from the following script. Break it into ${config.shotsPerMinute ?? 4} shots per minute. Script: ${JSON.stringify(inputData?.script ?? baseInput)}`,
        systemPrompt:
          "You are a storyboard artist. Create detailed shot descriptions with visual prompts, camera movements, and lighting notes.",
        model: config.model,
        temperature: config.temperature,
      };
    case NodeType.ImageShot:
      return {
        prompt: baseInput.prompt ?? inputData?.description ?? "A beautiful scene",
        width: config.width,
        height: config.height,
        steps: config.steps,
        model: config.model,
      };
    case NodeType.AudioShot:
      return {
        text: baseInput.text ?? inputData?.script ?? inputData?.storyboard ?? "Hello world",
        voice: config.voice,
        speed: config.speed,
        model: config.model,
      };
    case NodeType.VideoShot:
      return {
        prompt: baseInput.prompt ?? inputData?.description ?? "A cinematic shot",
        width: config.width,
        height: config.height,
        duration: config.duration,
        fps: config.fps,
        model: config.model,
      };
    default:
      return baseInput;
  }
}

async function executeCapability(
  cap: any,
  input: any,
  _nodeType: NodeType
): Promise<any> {
  switch (cap.capability) {
    case Capability.LLM:
      return { text: await cap.complete(input) };
    case Capability.TextToImage:
      return cap.generateImage(input);
    case Capability.TextToVideo:
      return cap.generateVideo(input);
    case Capability.ImageToVideo:
      return cap.generateVideoFromImage(input);
    case Capability.TextToSpeech:
      return cap.generateSpeech(input);
    default:
      throw new Error(`Unsupported capability: ${cap.capability}`);
  }
}

async function updateNodeStatus(
  executionId: string,
  nodeId: string,
  status: string,
  progress: number,
  outputData?: unknown,
  outputUrls?: string[],
  error?: string
) {
  const execution = await db.execution.findUnique({
    where: { id: executionId },
  });
  if (!execution) return;

  const nodeResults = (execution.nodeResults as Record<string, any>) ?? {};
  nodeResults[nodeId] = {
    nodeId,
    status,
    progress,
    ...(outputData ? { outputData } : {}),
    ...(outputUrls ? { outputUrls } : {}),
    ...(error ? { error } : {}),
    ...(status === "running" ? { startedAt: new Date().toISOString() } : {}),
    ...(status === "completed" || status === "failed"
      ? { completedAt: new Date().toISOString() }
      : {}),
  };

  // Check if all nodes are done
  const allDone = Object.values(nodeResults).every(
    (r: any) => r.status === "completed" || r.status === "failed"
  );
  const hasFailed = Object.values(nodeResults).some(
    (r: any) => r.status === "failed"
  );

  await db.execution.update({
    where: { id: executionId },
    data: {
      nodeResults,
      status: allDone ? (hasFailed ? "failed" : "completed") : "running",
      ...(allDone ? { completedAt: new Date() } : {}),
    },
  });
}

async function downloadAssets(
  executionId: string,
  nodeId: string,
  urls: string[]
) {
  const nodeDir = path.join(STORAGE_DIR, executionId, nodeId);
  await fs.mkdir(nodeDir, { recursive: true });

  for (const [index, url] of urls.entries()) {
    try {
      const response = await fetch(url);
      if (!response.ok) continue;

      const ext = url.split(".").pop()?.split("?")[0] ?? "bin";
      const fileName = `${nodeId}-${index}.${ext}`;
      const filePath = path.join(nodeDir, fileName);

      const buffer = Buffer.from(await response.arrayBuffer());
      await fs.writeFile(filePath, buffer);
    } catch (err) {
      console.error(`Failed to download asset from ${url}:`, err);
    }
  }
}
