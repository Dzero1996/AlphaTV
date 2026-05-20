import { providerRegistry } from "../registry";
import { createOpenAIAdapter, openAIProvider } from "./openai.adapter";
import { createDeepSeekAdapter, deepseekProvider } from "./deepseek.adapter";
import { createReplicateAdapter, replicateProvider } from "./replicate.adapter";
import { createFalAdapter, falProvider } from "./fal.adapter";
import { createComfyUIAdapter, comfyUIProvider } from "./comfyui.adapter";

// Register 5 core adapters
// LLM
providerRegistry.register(openAIProvider, createOpenAIAdapter);
providerRegistry.register(deepseekProvider, createDeepSeekAdapter);
// Text-to-Image + Image-to-Video
providerRegistry.register(replicateProvider, createReplicateAdapter);
providerRegistry.register(falProvider, createFalAdapter);
// Self-hosted
providerRegistry.register(comfyUIProvider, createComfyUIAdapter);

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
