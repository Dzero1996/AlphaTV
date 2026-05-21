import { describe, it, expect } from "vitest";
import type {
  NodeConfig,
  OrchestrationNode,
  OrchestrationEdge,
  OrchestrationGraph,
  ResourceType,
  WorldSetting,
  Character,
  Scene,
  Style,
  Script,
  Storyboard,
  VideoClip,
  AudioTrackResource,
  FinalVideo,
} from "../types";
import {
  NODE_INPUT_RESOURCES,
  NODE_OUTPUT_RESOURCE,
} from "../types";

describe("NodeConfig discriminated union", () => {
  it("accepts a world config with providerId and prompt", () => {
    const config: NodeConfig = { type: "world", providerId: "deepseek", prompt: "A cyberpunk city" };
    expect(config.type).toBe("world");
    if (config.type === "world") {
      expect(config.prompt).toBe("A cyberpunk city");
    }
  });

  it("accepts a character config with outputCount", () => {
    const config: NodeConfig = {
      type: "character",
      providerId: "deepseek",
      name: "张远",
      description: "A programmer",
      outputCount: 2,
    };
    if (config.type === "character") {
      expect(config.outputCount).toBe(2);
    }
  });

  it("accepts a compose config with optional providerId", () => {
    const config: NodeConfig = { type: "compose", outputFormat: "mp4", fps: 24 };
    if (config.type === "compose") {
      expect(config.outputFormat).toBe("mp4");
      expect(config.providerId).toBeUndefined();
    }
  });

  it("accepts script config with optional genre", () => {
    const config: NodeConfig = { type: "script", providerId: "deepseek", genre: "sci-fi" };
    if (config.type === "script") {
      expect(config.genre).toBe("sci-fi");
    }
  });
});

describe("Resource type to node type mappings", () => {
  it("has correct input resource types for each node type", () => {
    expect(NODE_INPUT_RESOURCES.world).toEqual([]);
    expect(NODE_INPUT_RESOURCES.character).toEqual(["worldSetting"]);
    expect(NODE_INPUT_RESOURCES.scene).toEqual(["worldSetting"]);
    expect(NODE_INPUT_RESOURCES.style).toEqual(["worldSetting"]);
    expect(NODE_INPUT_RESOURCES.script).toEqual(["character"]);
    expect(NODE_INPUT_RESOURCES.storyboard).toContain("script");
    expect(NODE_INPUT_RESOURCES.storyboard).toContain("character");
    expect(NODE_INPUT_RESOURCES.shot).toEqual(["storyboard"]);
    expect(NODE_INPUT_RESOURCES.audio).toEqual(["script", "character"]);
    expect(NODE_INPUT_RESOURCES.compose).toEqual(["videoClip", "audioTrack"]);
  });

  it("has correct output resource type for each node type", () => {
    expect(NODE_OUTPUT_RESOURCE.world).toBe("worldSetting");
    expect(NODE_OUTPUT_RESOURCE.character).toBe("character");
    expect(NODE_OUTPUT_RESOURCE.scene).toBe("scene");
    expect(NODE_OUTPUT_RESOURCE.style).toBe("style");
    expect(NODE_OUTPUT_RESOURCE.script).toBe("script");
    expect(NODE_OUTPUT_RESOURCE.storyboard).toBe("storyboard");
    expect(NODE_OUTPUT_RESOURCE.shot).toBe("videoClip");
    expect(NODE_OUTPUT_RESOURCE.audio).toBe("audioTrack");
    expect(NODE_OUTPUT_RESOURCE.compose).toBe("finalVideo");
  });
});

describe("OrchestrationNode", () => {
  it("constructs a valid node", () => {
    const node: OrchestrationNode = {
      id: "char-1",
      type: "character",
      config: {
        type: "character",
        providerId: "deepseek",
        name: "张远",
        description: "A programmer",
        outputCount: 1,
      },
    };
    expect(node.id).toBe("char-1");
    expect(node.type).toBe("character");
    if (node.config.type === "character") {
      expect(node.config.name).toBe("张远");
    }
  });
});

describe("OrchestrationEdge", () => {
  it("constructs a valid edge with resourceType", () => {
    const edge: OrchestrationEdge = {
      id: "e1",
      source: "char-1",
      target: "script-1",
      resourceType: "character",
    };
    expect(edge.resourceType).toBe("character");
  });
});

describe("OrchestrationGraph", () => {
  it("constructs a valid graph", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        {
          id: "char-1",
          type: "character",
          config: {
            type: "character",
            providerId: "deepseek",
            name: "张远",
            description: "test",
            outputCount: 1,
          },
        },
        {
          id: "script-1",
          type: "script",
          config: { type: "script", providerId: "deepseek" },
        },
      ],
      edges: [
        { id: "e1", source: "char-1", target: "script-1", resourceType: "character" },
      ],
    };
    expect(graph.nodes).toHaveLength(2);
    expect(graph.edges).toHaveLength(1);
  });
});
