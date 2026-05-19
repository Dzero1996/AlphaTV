import { NodeType, Capability } from "../types";

interface NodeDefinition {
  type: NodeType;
  label: string;
  description: string;
  category: "input" | "generation" | "assembly";
  color: string;
  requiredCapability?: Capability;
  inputs: { handle: string; label: string; acceptedTypes: NodeType[] }[];
  outputs: { handle: string; label: string }[];
  defaultConfig: Record<string, unknown>;
}

export const NODE_DEFINITIONS: Record<NodeType, NodeDefinition> = {
  [NodeType.Script]: {
    type: NodeType.Script,
    label: "Script",
    description: "Generate a script from project ideas using an LLM",
    category: "input",
    color: "#6366f1",
    requiredCapability: Capability.LLM,
    inputs: [],
    outputs: [{ handle: "script", label: "Script Text" }],
    defaultConfig: {
      model: "gpt-4o",
      temperature: 0.7,
      genre: "short film",
      targetDuration: 60,
    },
  },

  [NodeType.Storyboard]: {
    type: NodeType.Storyboard,
    label: "Storyboard",
    description: "Break a script into shot-by-shot storyboard descriptions",
    category: "input",
    color: "#8b5cf6",
    requiredCapability: Capability.LLM,
    inputs: [
      {
        handle: "script",
        label: "Script",
        acceptedTypes: [NodeType.Script],
      },
    ],
    outputs: [{ handle: "shots", label: "Shot Descriptions" }],
    defaultConfig: {
      model: "gpt-4o",
      temperature: 0.3,
      shotsPerMinute: 4,
    },
  },

  [NodeType.ImageShot]: {
    type: NodeType.ImageShot,
    label: "Image Shot",
    description: "Generate an image for a shot using text-to-image AI",
    category: "generation",
    color: "#06b6d4",
    requiredCapability: Capability.TextToImage,
    inputs: [
      {
        handle: "description",
        label: "Shot Description",
        acceptedTypes: [NodeType.Storyboard, NodeType.Script],
      },
    ],
    outputs: [{ handle: "image", label: "Generated Image" }],
    defaultConfig: {
      width: 1024,
      height: 1024,
      steps: 30,
    },
  },

  [NodeType.AudioShot]: {
    type: NodeType.AudioShot,
    label: "Audio Shot",
    description: "Generate speech audio from text using text-to-speech AI",
    category: "generation",
    color: "#f59e0b",
    requiredCapability: Capability.TextToSpeech,
    inputs: [
      {
        handle: "text",
        label: "Text Input",
        acceptedTypes: [NodeType.Storyboard, NodeType.Script],
      },
    ],
    outputs: [{ handle: "audio", label: "Generated Audio" }],
    defaultConfig: {
      voice: "en_US-lessac-medium",
      speed: 1.0,
    },
  },

  [NodeType.VideoShot]: {
    type: NodeType.VideoShot,
    label: "Video Shot",
    description: "Generate a video clip using text-to-video or image-to-video AI",
    category: "generation",
    color: "#f43f5e",
    requiredCapability: Capability.TextToVideo,
    inputs: [
      {
        handle: "description",
        label: "Shot Description",
        acceptedTypes: [NodeType.Storyboard, NodeType.Script, NodeType.ImageShot],
      },
    ],
    outputs: [{ handle: "video", label: "Generated Video" }],
    defaultConfig: {
      width: 1024,
      height: 576,
      duration: 4,
      fps: 24,
    },
  },

  [NodeType.Compose]: {
    type: NodeType.Compose,
    label: "Compose",
    description: "Assemble video clips into a final video (uses FFmpeg)",
    category: "assembly",
    color: "#22c55e",
    inputs: [
      {
        handle: "clips",
        label: "Video Clips",
        acceptedTypes: [NodeType.VideoShot],
      },
    ],
    outputs: [{ handle: "final-video", label: "Final Video" }],
    defaultConfig: {
      outputFormat: "mp4",
      fps: 24,
      addTransitions: false,
      transitionDuration: 0.5,
    },
  },
};

export function getNodeDefinition(type: NodeType): NodeDefinition {
  return NODE_DEFINITIONS[type];
}

export function getAllNodeDefinitions(): NodeDefinition[] {
  return Object.values(NODE_DEFINITIONS);
}

export function getNodeDefinitionsByCategory(
  category: NodeDefinition["category"]
): NodeDefinition[] {
  return getAllNodeDefinitions().filter((n) => n.category === category);
}
