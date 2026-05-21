import { db } from "@alphatv/db";
import {
  providerRegistry,
  Capability,
  NodeType,
  getTopologicalOrder,
  type WorkflowGraph,
  type VideoClip,
  type CompositionRecipe,
  type TransitionConfig,
  type SubtitleConfig,
} from "@alphatv/core";
import { composeJob } from "./compose-job";
import path from "path";

export interface ExecuteWorkflowJobData {
  executionId: string;
  workflowId: string;
}

export async function executeWorkflowJob(
  jobData: ExecuteWorkflowJobData | undefined
) {
  if (!jobData) return { success: false, error: "No job data" };
  const { executionId, workflowId } = jobData;

  console.log(`Executing workflow ${workflowId}, execution ${executionId}`);

  try {
    const workflow = await db.workflow.findUnique({
      where: { id: workflowId },
    });
    if (!workflow) throw new Error(`Workflow ${workflowId} not found`);

    const graph = workflow.graphData as unknown as WorkflowGraph;
    const orderedNodes = getTopologicalOrder(graph);

    // Build adjacency: for each node, which nodes feed into it
    const incomingEdges = new Map<string, string[]>();
    for (const edge of graph.edges) {
      const list = incomingEdges.get(edge.target) ?? [];
      list.push(edge.source);
      incomingEdges.set(edge.target, list);
    }

    const nodeOutputs = new Map<string, unknown>();

    for (const node of orderedNodes) {
      await updateNodeStatus(executionId, node.id, "running", 0);

      const nodeType = node.type as NodeType;
      const nodeData = node.data;
      const config = (nodeData.config as Record<string, unknown>) ?? {};
      const providerConfigId = nodeData.providerConfigId;

      // Collect inputs from upstream nodes
      const upstreamIds = incomingEdges.get(node.id) ?? [];
      const inputData: Record<string, unknown> = {};
      for (const upstreamId of upstreamIds) {
        const output = nodeOutputs.get(upstreamId);
        if (output) {
          inputData[upstreamId] = output;
          // Also merge known output keys
          if (typeof output === "object" && output !== null) {
            Object.assign(inputData, output);
          }
        }
      }

      let outputData: unknown;
      let outputUrls: string[] = [];

      if (nodeType === NodeType.Compose) {
        const clips: VideoClip[] = [];
        for (const upstreamId of upstreamIds) {
          const out = nodeOutputs.get(upstreamId);
          if (out && typeof out === "object" && out !== null) {
            const urls = (out as Record<string, unknown>).outputUrls as string[] | undefined;
            const duration = (out as Record<string, unknown>).durationMs as number | undefined;
            if (urls) {
              for (const url of urls) {
                clips.push({
                  frame: {
                    line: { narration: "", visualDescription: "", durationMs: duration ?? 3000 },
                    imageUrl: "",
                    prompt: "",
                    modelId: "",
                  },
                  videoUrl: url,
                  durationMs: duration ?? 3000,
                  modelId: "",
                });
              }
            }
          }
        }

        if (clips.length > 0) {
          const transitions: TransitionConfig[] = [];
          const transType = (config.transitionType as string) ?? "none";
          if (transType !== "none") {
            for (let i = 0; i < clips.length - 1; i++) {
              transitions.push({
                type: transType as TransitionConfig["type"],
                durationMs: (config.transitionDurationMs as number) ?? 500,
              });
            }
          }

          const subtitleConfig: SubtitleConfig = {
            fontSize: (config.subtitleFontSize as number) ?? 24,
            fontColor: (config.subtitleFontColor as string) ?? "white",
            position: ((config.subtitlePosition as string) ?? "bottom") as "bottom" | "top",
            burnToVideo: (config.burnSubtitles as boolean) ?? true,
          };

          const recipe: CompositionRecipe = {
            outputFormat: "mp4",
            width: (config.outputWidth as number) ?? 1920,
            height: (config.outputHeight as number) ?? 1080,
            fps: (config.fps as number) ?? 30,
            clips,
            transitions,
            audioTracks: [],
            subtitleConfig,
            subtitleSrt: "",
          };

          const storageDir =
            process.env.STORAGE_DIR ??
            path.join(process.cwd(), "..", "..", "storage");
          const downloadDir = `${storageDir}/${executionId}/${node.id}`;

          const composeResult = await composeJob({
            executionId,
            nodeId: node.id,
            recipe,
            downloadDir,
          });

          outputData = { composed: true, recipe };
          outputUrls = composeResult.success
            ? [composeResult.outputPath!]
            : [];
        } else {
          outputData = { composed: false, error: "No upstream clips" };
          outputUrls = [];
        }
      } else if (nodeType === NodeType.Script || nodeType === NodeType.Storyboard) {
        // LLM-based nodes
        if (!providerConfigId) {
          throw new Error(`Node ${node.id} has no provider configured`);
        }

        const cap = await resolveCapability(providerConfigId, Capability.LLM);
        const input = buildLLMInput(nodeType, config, inputData);
        const complete = cap.complete as (input: Record<string, unknown>) => Promise<string>;
        const result = await complete(input);
        outputData = { text: result };
      } else if (
        nodeType === NodeType.ImageShot ||
        nodeType === NodeType.VideoShot ||
        nodeType === NodeType.AudioShot
      ) {
        if (!providerConfigId) {
          throw new Error(`Node ${node.id} has no provider configured`);
        }

        const capability = nodeTypeToCapability(nodeType);
        if (!capability) throw new Error(`Unknown capability for ${nodeType}`);

        const cap = await resolveCapability(providerConfigId, capability);
        const input = buildMediaInput(nodeType, config, inputData);
        const result = await executeCapability(cap, input);
        outputData = result;
        outputUrls = (result as Record<string, unknown>)?.outputUrls as string[] ?? [];
      }

      // Store output for downstream nodes
      nodeOutputs.set(node.id, outputData);

      await updateNodeStatus(
        executionId,
        node.id,
        "completed",
        100,
        outputData,
        outputUrls
      );
    }

    // Mark execution as completed
    await db.execution.update({
      where: { id: executionId },
      data: { status: "completed", completedAt: new Date() },
    });

    return { success: true, executionId };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Execute-workflow failed for ${jobData.workflowId}:`, message);

    await db.execution
      .update({
        where: { id: jobData.executionId },
        data: { status: "failed" },
      })
      .catch(() => {});

    return { success: false, error: message };
  }
}

type AnyFn = (...args: any[]) => any;

async function resolveCapability(
  providerConfigId: string,
  capability: Capability
): Promise<Record<string, AnyFn>> {
  const providerConfig = await db.providerConfig.findUnique({
    where: { id: providerConfigId },
  });
  if (!providerConfig) {
    throw new Error(`Provider config ${providerConfigId} not found`);
  }

  const config = JSON.parse(
    Buffer.from(providerConfig.config, "base64").toString("utf-8")
  );

  const cap = providerRegistry.getAdapterCapability(
    providerConfig.providerId,
    capability,
    config
  );
  if (!cap) {
    throw new Error(
      `Capability ${capability} not available for provider ${providerConfig.providerId}`
    );
  }

  return cap as unknown as Record<string, AnyFn>;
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

function buildLLMInput(
  nodeType: NodeType,
  config: Record<string, unknown>,
  inputData: Record<string, unknown>
) {
  const basePrompt = inputData?.text ?? inputData?.prompt ?? config.prompt ?? "";

  if (nodeType === NodeType.Script) {
    return {
      prompt: `Write a ${config.genre ?? "short film"} script with target duration ${config.targetDuration ?? 60} seconds. Topic: ${basePrompt || "A creative story"}`,
      systemPrompt:
        "You are a professional screenwriter. Write scripts in JSON format with scenes, characters, dialogue, and timing.",
      model: config.model,
      temperature: config.temperature,
    };
  }

  return {
    prompt: `Create a detailed storyboard from the following script. Break it into ${config.shotsPerMinute ?? 4} shots per minute. Script:\n\n${basePrompt}`,
    systemPrompt:
      "You are a storyboard artist. Create detailed shot descriptions with visual prompts, camera movements, and lighting notes.",
    model: config.model,
    temperature: config.temperature,
  };
}

function buildMediaInput(
  nodeType: NodeType,
  config: Record<string, unknown>,
  inputData: Record<string, unknown>
): Record<string, unknown> {
  const basePrompt =
    (inputData?.text as string) ??
    (inputData?.prompt as string) ??
    (inputData?.description as string) ??
    (config.prompt as string) ??
    "A beautiful scene";

  switch (nodeType) {
    case NodeType.ImageShot:
      return {
        prompt: basePrompt,
        width: config.width,
        height: config.height,
        steps: config.steps,
        model: config.model,
      };
    case NodeType.AudioShot:
      return {
        text: (inputData?.text as string) ?? basePrompt,
        voice: config.voice,
        speed: config.speed,
        model: config.model,
      };
    case NodeType.VideoShot:
      return {
        prompt: basePrompt,
        width: config.width,
        height: config.height,
        duration: config.duration,
        fps: config.fps,
        model: config.model,
      };
    default:
      return { prompt: basePrompt, ...config };
  }
}

async function executeCapability(
  cap: Record<string, AnyFn>,
  input: Record<string, unknown>
): Promise<unknown> {
  if (cap.complete) {
    return { text: await cap.complete(input) };
  }
  if (cap.generateImage) {
    return cap.generateImage(input);
  }
  if (cap.generateVideo) {
    return cap.generateVideo(input);
  }
  if (cap.generateVideoFromImage) {
    return cap.generateVideoFromImage(input);
  }
  if (cap.generateSpeech) {
    return cap.generateSpeech(input);
  }
  throw new Error("No supported capability method found");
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

  await db.execution.update({
    where: { id: executionId },
    data: {
      nodeResults,
      status: status === "running" ? "running" : undefined,
    },
  });
}
