import { providerRegistry } from "../registry";
import { createOpenAIAdapter, openAIProvider } from "./openai.adapter";
import { createAnthropicAdapter, anthropicProvider } from "./anthropic.adapter";
import { createReplicateAdapter, replicateProvider } from "./replicate.adapter";
import { createFalAdapter, falProvider } from "./fal.adapter";
import { createCustomAdapter, customProvider } from "./custom.adapter";
import { createOllamaAdapter, ollamaProvider } from "./ollama.adapter";
import { createComfyUIAdapter, comfyUIProvider } from "./comfyui.adapter";
import { createLocalTTSAdapter, localTTSProvider } from "./local-tts.adapter";
import { createTongyiAdapter, tongyiProvider } from "./tongyi.adapter";
import { createZhipuAdapter, zhipuProvider } from "./zhipu.adapter";
import { createDeepSeekAdapter, deepseekProvider } from "./deepseek.adapter";
import { createKimiAdapter, kimiProvider } from "./kimi.adapter";
import { createQianfanAdapter, qianfanProvider } from "./qianfan.adapter";
import { createMiniMaxAdapter, minimaxProvider } from "./minimax.adapter";

// Register all built-in providers
// International
providerRegistry.register(openAIProvider, (cfg) => createOpenAIAdapter(cfg as any));
providerRegistry.register(anthropicProvider, (cfg) => createAnthropicAdapter(cfg as any));
providerRegistry.register(replicateProvider, (cfg) => createReplicateAdapter(cfg as any));
providerRegistry.register(falProvider, (cfg) => createFalAdapter(cfg as any));
providerRegistry.register(customProvider, (cfg) => createCustomAdapter(cfg as any));
// Local / self-hosted
providerRegistry.register(ollamaProvider, (cfg) => createOllamaAdapter(cfg as any));
providerRegistry.register(comfyUIProvider, (cfg) => createComfyUIAdapter(cfg as any));
providerRegistry.register(localTTSProvider, (cfg) => createLocalTTSAdapter(cfg as any));
// Chinese / domestic
providerRegistry.register(tongyiProvider, (cfg) => createTongyiAdapter(cfg as any));
providerRegistry.register(zhipuProvider, (cfg) => createZhipuAdapter(cfg as any));
providerRegistry.register(deepseekProvider, (cfg) => createDeepSeekAdapter(cfg as any));
providerRegistry.register(kimiProvider, (cfg) => createKimiAdapter(cfg as any));
providerRegistry.register(qianfanProvider, (cfg) => createQianfanAdapter(cfg as any));
providerRegistry.register(minimaxProvider, (cfg) => createMiniMaxAdapter(cfg as any));

export {
  openAIProvider,
  anthropicProvider,
  replicateProvider,
  falProvider,
  customProvider,
  ollamaProvider,
  comfyUIProvider,
  localTTSProvider,
  tongyiProvider,
  zhipuProvider,
  deepseekProvider,
  kimiProvider,
  qianfanProvider,
  minimaxProvider,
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
  createTongyiAdapter,
  createZhipuAdapter,
  createDeepSeekAdapter,
  createKimiAdapter,
  createQianfanAdapter,
  createMiniMaxAdapter,
};
