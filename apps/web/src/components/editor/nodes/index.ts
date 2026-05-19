import { NodeType } from "@alphatv/core";
import { ScriptNode } from "./script-node";
import { StoryboardNode } from "./storyboard-node";
import { ImageShotNode } from "./image-shot-node";
import { AudioShotNode } from "./audio-shot-node";
import { VideoShotNode } from "./video-shot-node";
import { ComposeNode } from "./compose-node";

export const NODE_TYPES = {
  [NodeType.Script]: ScriptNode,
  [NodeType.Storyboard]: StoryboardNode,
  [NodeType.ImageShot]: ImageShotNode,
  [NodeType.AudioShot]: AudioShotNode,
  [NodeType.VideoShot]: VideoShotNode,
  [NodeType.Compose]: ComposeNode,
} as const;

export { ScriptNode, StoryboardNode, ImageShotNode, AudioShotNode, VideoShotNode, ComposeNode };
