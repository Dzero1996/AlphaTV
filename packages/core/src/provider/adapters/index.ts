import { providerRegistry } from "../registry";
import { createOpenAIAdapter, openAIProvider } from "./openai.adapter";
import { createAnthropicAdapter, anthropicProvider } from "./anthropic.adapter";
import { createReplicateAdapter, replicateProvider } from "./replicate.adapter";
import { createFalAdapter, falProvider } from "./fal.adapter";
import { createCustomAdapter, customProvider } from "./custom.adapter";
import { createOllamaAdapter, ollamaProvider } from "./ollama.adapter";
import { createComfyUIAdapter, comfyUIProvider } from "./comfyui.adapter";
import { createLocalTTSAdapter, localTTSProvider } from "./local-tts.adapter";

// Register all built-in providers
providerRegistry.register(openAIProvider, (cfg) => createOpenAIAdapter(cfg as any));
providerRegistry.register(anthropicProvider, (cfg) => createAnthropicAdapter(cfg as any));
providerRegistry.register(replicateProvider, (cfg) => createReplicateAdapter(cfg as any));
providerRegistry.register(falProvider, (cfg) => createFalAdapter(cfg as any));
providerRegistry.register(customProvider, (cfg) => createCustomAdapter(cfg as any));
providerRegistry.register(ollamaProvider, (cfg) => createOllamaAdapter(cfg as any));
providerRegistry.register(comfyUIProvider, (cfg) => createComfyUIAdapter(cfg as any));
providerRegistry.register(localTTSProvider, (cfg) => createLocalTTSAdapter(cfg as any));

export {
  openAIProvider,
  anthropicProvider,
  replicateProvider,
  falProvider,
  customProvider,
  ollamaProvider,
  comfyUIProvider,
  localTTSProvider,
};

export {
  createOpenAIAdapter,
  createAnthropicAdapter,
  createReplicateAdapter,
  createFalAdapter,
  createCustomAdapter,
  createOllamaAdapter,
  createComfyUIAdapter,
  createLocalTTSAdapter,
};
