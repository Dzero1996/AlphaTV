import { z } from "zod";
import { NodeType, ExecutionStatus, AssetType } from "../types";

// ---- Workflow schemas ----

export const WorkflowNodeDataSchema = z.object({
  label: z.string().min(1),
  config: z.record(z.unknown()).default({}),
  providerId: z.string().optional(),
  providerConfigId: z.string().optional(),
});

export const WorkflowNodeSchema = z.object({
  id: z.string().min(1),
  type: z.nativeEnum(NodeType),
  position: z.object({ x: z.number(), y: z.number() }),
  data: WorkflowNodeDataSchema,
});

export const WorkflowEdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  sourceHandle: z.string().optional(),
  targetHandle: z.string().optional(),
});

export const WorkflowGraphSchema = z.object({
  nodes: z.array(WorkflowNodeSchema),
  edges: z.array(WorkflowEdgeSchema),
  viewport: z
    .object({ x: z.number(), y: z.number(), zoom: z.number() })
    .optional(),
});

// ---- Project schemas ----

export const CreateProjectSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
});

export const UpdateProjectSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(500).optional(),
});

// ---- Workflow CRUD schemas ----

export const CreateWorkflowSchema = z.object({
  name: z.string().min(1).max(100),
  projectId: z.string().min(1),
  graphData: WorkflowGraphSchema.optional(),
});

export const UpdateWorkflowSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  graphData: WorkflowGraphSchema.optional(),
});

// ---- Execution schemas ----

export const ExecuteWorkflowSchema = z.object({
  workflowId: z.string().min(1),
});

// ---- Provider config schemas ----

export const CreateProviderConfigSchema = z.object({
  providerId: z.string().min(1),
  label: z.string().min(1).max(100),
  config: z.record(z.unknown()),
  isDefault: z.boolean().default(false),
});

export const UpdateProviderConfigSchema = z.object({
  label: z.string().min(1).max(100).optional(),
  config: z.record(z.unknown()).optional(),
  isDefault: z.boolean().optional(),
});

// ---- Script generation schemas ----

export const ScriptOutputSchema = z.object({
  title: z.string(),
  genre: z.string(),
  scenes: z.array(
    z.object({
      id: z.string(),
      location: z.string(),
      time: z.string(),
      characters: z.array(z.string()),
      description: z.string(),
      dialogue: z.array(
        z.object({
          character: z.string(),
          line: z.string(),
        })
      ),
      duration: z.number(),
    })
  ),
});

export const StoryboardShotSchema = z.object({
  id: z.string(),
  sceneId: z.string(),
  shotNumber: z.number(),
  type: z.enum([
    "wide",
    "medium",
    "close-up",
    "extreme-close-up",
    "establishing",
    "over-the-shoulder",
    "pov",
    "tracking",
  ]),
  description: z.string(),
  visualPrompt: z.string(),
  cameraMovement: z.string().optional(),
  lighting: z.string().optional(),
  duration: z.number(),
});

export const StoryboardOutputSchema = z.object({
  title: z.string(),
  shots: z.array(StoryboardShotSchema),
});

// ---- Asset schemas ----

export const AssetTypeEnum = z.nativeEnum(AssetType);
