import { providerRegistry } from "../registry";
import { createOpenAIAdapter, openAIProvider } from "./openai.adapter";
import { createAnthropicAdapter, anthropicProvider } from "./anthropic.adapter";
import { createReplicateAdapter, replicateProvider } from "./replicate.adapter";
import { createFalAdapter, falProvider } from "./fal.adapter";
import { createCustomAdapter, customProvider } from "./custom.adapter";

// Register all built-in providers
providerRegistry.register(openAIProvider, (cfg) => createOpenAIAdapter(cfg as any));
providerRegistry.register(anthropicProvider, (cfg) => createAnthropicAdapter(cfg as any));
providerRegistry.register(replicateProvider, (cfg) => createReplicateAdapter(cfg as any));
providerRegistry.register(falProvider, (cfg) => createFalAdapter(cfg as any));
providerRegistry.register(customProvider, (cfg) => createCustomAdapter(cfg as any));

export {
  openAIProvider,
  anthropicProvider,
  replicateProvider,
  falProvider,
  customProvider,
};

export { createOpenAIAdapter, createAnthropicAdapter, createReplicateAdapter, createFalAdapter, createCustomAdapter };
