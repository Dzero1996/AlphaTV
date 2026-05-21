import { providerRegistry } from "../registry";
import { createOpenAIAdapter, openAIProvider } from "./openai.adapter";
import { createDeepSeekAdapter, deepseekProvider } from "./deepseek.adapter";
import { createReplicateAdapter, replicateProvider } from "./replicate.adapter";
import { createFalAdapter, falProvider } from "./fal.adapter";
import { createComfyUIAdapter, comfyUIProvider } from "./comfyui.adapter";
import { createMiniMaxAdapter, minimaxProvider } from "./minimax.adapter";
import { createKimiAdapter, kimiProvider } from "./kimi.adapter";

// LLM
providerRegistry.register(openAIProvider, createOpenAIAdapter);
providerRegistry.register(deepseekProvider, createDeepSeekAdapter);
providerRegistry.register(kimiProvider, createKimiAdapter);
// LLM + TTS
providerRegistry.register(minimaxProvider, createMiniMaxAdapter);
// Text-to-Image + Image-to-Video
providerRegistry.register(replicateProvider, createReplicateAdapter);
providerRegistry.register(falProvider, createFalAdapter);
// Self-hosted
providerRegistry.register(comfyUIProvider, createComfyUIAdapter);

export {
  openAIProvider,
  deepseekProvider,
  kimiProvider,
  minimaxProvider,
  replicateProvider,
  falProvider,
  comfyUIProvider,
};

export {
  createOpenAIAdapter,
  createDeepSeekAdapter,
  createKimiAdapter,
  createMiniMaxAdapter,
  createReplicateAdapter,
  createFalAdapter,
  createComfyUIAdapter,
};
