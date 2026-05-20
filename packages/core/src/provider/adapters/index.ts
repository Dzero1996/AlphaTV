import { providerRegistry } from "../registry";
import { createOpenAIAdapter, openAIProvider } from "./openai.adapter";
import { createDeepSeekAdapter, deepseekProvider } from "./deepseek.adapter";
import { createReplicateAdapter, replicateProvider } from "./replicate.adapter";
import { createFalAdapter, falProvider } from "./fal.adapter";
import { createComfyUIAdapter, comfyUIProvider } from "./comfyui.adapter";

// Register 5 core adapters
// LLM
providerRegistry.register(openAIProvider, (cfg) => createOpenAIAdapter(cfg as any));
providerRegistry.register(deepseekProvider, (cfg) => createDeepSeekAdapter(cfg as any));
// Text-to-Image + Image-to-Video
providerRegistry.register(replicateProvider, (cfg) => createReplicateAdapter(cfg as any));
providerRegistry.register(falProvider, (cfg) => createFalAdapter(cfg as any));
// Self-hosted
providerRegistry.register(comfyUIProvider, (cfg) => createComfyUIAdapter(cfg as any));

export {
  openAIProvider,
  deepseekProvider,
  replicateProvider,
  falProvider,
  comfyUIProvider,
};

export {
  createOpenAIAdapter,
  createDeepSeekAdapter,
  createReplicateAdapter,
  createFalAdapter,
  createComfyUIAdapter,
};
