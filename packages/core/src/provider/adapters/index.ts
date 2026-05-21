import { providerRegistry } from "../registry";
import { createOpenAIAdapter, openAIProvider } from "./openai.adapter";
import { createDeepSeekAdapter, deepseekProvider } from "./deepseek.adapter";
import { createReplicateAdapter, replicateProvider } from "./replicate.adapter";
import { createFalAdapter, falProvider } from "./fal.adapter";
import { createComfyUIAdapter, comfyUIProvider } from "./comfyui.adapter";
import { createMiniMaxAdapter, minimaxProvider } from "./minimax.adapter";
import { createKimiAdapter, kimiProvider } from "./kimi.adapter";
import { createDoubaoAdapter, doubaoProvider } from "./doubao.adapter";

// LLM
providerRegistry.register(openAIProvider, createOpenAIAdapter);
providerRegistry.register(deepseekProvider, createDeepSeekAdapter);
providerRegistry.register(kimiProvider, createKimiAdapter);
providerRegistry.register(doubaoProvider, createDoubaoAdapter);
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
  doubaoProvider,
  minimaxProvider,
  replicateProvider,
  falProvider,
  comfyUIProvider,
};

export {
  createOpenAIAdapter,
  createDeepSeekAdapter,
  createKimiAdapter,
  createDoubaoAdapter,
  createMiniMaxAdapter,
  createReplicateAdapter,
  createFalAdapter,
  createComfyUIAdapter,
};
