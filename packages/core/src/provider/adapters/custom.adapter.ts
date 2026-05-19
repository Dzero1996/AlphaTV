import {
  AIProvider,
  Capability,
  GenerationResult,
  ImageToImageCapability,
  ImageToImageInput,
  ImageToVideoCapability,
  ImageToVideoInput,
  ProviderAdapter,
  ProviderCapability,
  TextToImageCapability,
  TextToImageInput,
  TextToVideoCapability,
  TextToVideoInput,
  LLMCapability,
  LLMInput,
  LLMStructuredInput,
} from "../types";
import { z } from "zod";

export const customProvider: AIProvider = {
  id: "custom",
  name: "Custom HTTP",
  description: "Connect any HTTP API endpoint with template-based request/response mapping",
  category: "multimodal",
  capabilities: [
    Capability.TextToImage,
    Capability.TextToVideo,
    Capability.ImageToVideo,
    Capability.ImageToImage,
    Capability.LLM,
  ],
  configSchema: z.object({
    endpoint: z.string().url(),
    method: z.enum(["GET", "POST"]).default("POST"),
    headers: z.record(z.string()).default({}),
    requestTemplate: z.string().default("{}"),
    responseMapping: z.object({
      outputUrls: z.string().default("$.output.images[*].url"),
      status: z.string().default("$.status"),
      taskId: z.string().default("$.id"),
    }),
    pollEndpoint: z.string().optional(),
  }),
  configFields: [
    { key: "endpoint", label: "Endpoint URL", type: "string", placeholder: "https://api.example.com/v1/generate", required: true },
    { key: "method", label: "HTTP Method", type: "select", options: [{ label: "POST", value: "POST" }, { label: "GET", value: "GET" }], defaultValue: "POST" },
    { key: "requestTemplate", label: "Request Template", type: "string", placeholder: '{"prompt":"{{prompt}}"}', help: "Use {{key.path}} syntax for variable substitution" },
    { key: "pollEndpoint", label: "Poll Endpoint", type: "string", placeholder: "https://api.example.com/v1/status/{{taskId}}", help: "Optional: poll URL for async jobs" },
  ],
};

type CustomConfig = z.infer<typeof customProvider.configSchema>;

function renderTemplate(
  template: string,
  input: Record<string, unknown>
): string {
  return template.replace(/\{\{([\w.]+)\}\}/g, (_, key: string) => {
    const parts = key.split(".");
    let value: unknown = input;
    for (const part of parts) {
      if (value && typeof value === "object") {
        value = (value as Record<string, unknown>)[part];
      }
    }
    return String(value ?? "");
  });
}

function resolvePath(obj: unknown, path: string): unknown {
  // Simple JSONPath-like resolution: $.output.images[*].url
  const clean = path.replace(/^\$\./, "");
  const parts = clean.split(".");
  let value: unknown = obj;
  for (const part of parts) {
    if (part === "*" && Array.isArray(value)) {
      return value;
    }
    if (value && typeof value === "object") {
      if (part.includes("[*]")) {
        const arrName = part.replace("[*]", "");
        value = (value as Record<string, unknown>)[arrName];
        continue;
      }
      value = (value as Record<string, unknown>)[part];
    }
  }
  return value;
}

async function callCustomEndpoint(
  config: CustomConfig,
  input: Record<string, unknown>
): Promise<GenerationResult> {
  const body = renderTemplate(config.requestTemplate, input);
  const headers = Object.fromEntries(
    Object.entries(config.headers).map(([k, v]) => [k, renderTemplate(String(v), input)])
  );

  const response = await fetch(config.endpoint, {
    method: config.method,
    headers: { "Content-Type": "application/json", ...headers },
    body: config.method === "POST" ? body : undefined,
  });

  if (!response.ok) {
    return {
      id: crypto.randomUUID(),
      status: "failed",
      error: `Custom endpoint error: ${response.status} ${await response.text()}`,
    };
  }

  const data = await response.json();

  const outputUrlsRaw = resolvePath(data, config.responseMapping.outputUrls);
  let outputUrls: string[] | undefined;
  if (Array.isArray(outputUrlsRaw)) {
    outputUrls = outputUrlsRaw.map(String);
  } else if (typeof outputUrlsRaw === "string") {
    outputUrls = [outputUrlsRaw];
  }

  const taskId = String(resolvePath(data, config.responseMapping.taskId) ?? "");

  // If there's a poll endpoint, poll for completion
  if (config.pollEndpoint && taskId) {
    let pollData = data;
    let attempts = 0;
    while (attempts < 60) {
      await new Promise((r) => setTimeout(r, 3000));
      const pollUrl = renderTemplate(config.pollEndpoint, {
        ...input,
        taskId,
      });
      const pollRes = await fetch(pollUrl, {
        headers: { "Content-Type": "application/json", ...headers },
      });
      pollData = await pollRes.json();
      const status = String(
        resolvePath(pollData, config.responseMapping.status)
      );
      if (status === "completed" || status === "succeeded") break;
      if (status === "failed" || status === "error") {
        return { id: taskId, status: "failed", error: String(pollData) };
      }
      attempts++;
    }
    const finalUrls = resolvePath(
      pollData,
      config.responseMapping.outputUrls
    );
    if (Array.isArray(finalUrls)) {
      outputUrls = finalUrls.map(String);
    }
  }

  return {
    id: taskId || crypto.randomUUID(),
    status: "completed",
    outputUrls,
  };
}

export function createCustomAdapter(config: CustomConfig): ProviderAdapter {
  const textToImage: TextToImageCapability = {
    capability: Capability.TextToImage,
    async generateImage(input: TextToImageInput): Promise<GenerationResult> {
      return callCustomEndpoint(config, input as unknown as Record<string, unknown>);
    },
  };

  const textToVideo: TextToVideoCapability = {
    capability: Capability.TextToVideo,
    async generateVideo(input: TextToVideoInput): Promise<GenerationResult> {
      return callCustomEndpoint(config, input as unknown as Record<string, unknown>);
    },
  };

  const imageToVideo: ImageToVideoCapability = {
    capability: Capability.ImageToVideo as const,
    async generateVideoFromImage(
      input: ImageToVideoInput
    ): Promise<GenerationResult> {
      return callCustomEndpoint(config, input as unknown as Record<string, unknown>);
    },
  };

  const imageToImage: ImageToImageCapability = {
    capability: Capability.ImageToImage as const,
    async generateImageFromImage(
      input: ImageToImageInput
    ): Promise<GenerationResult> {
      return callCustomEndpoint(config, input as unknown as Record<string, unknown>);
    },
  };

  const llm: LLMCapability = {
    capability: Capability.LLM,
    async complete(input: LLMInput): Promise<string> {
      const result = await callCustomEndpoint(
        config,
        input as unknown as Record<string, unknown>
      );
      return result.outputUrls?.[0] ?? JSON.stringify(result.metadata ?? {});
    },
    async completeStructured<T>(_input: LLMStructuredInput): Promise<T> {
      const result = await callCustomEndpoint(
        config,
        _input as unknown as Record<string, unknown>
      );
      const raw = result.outputUrls?.[0] ?? "{}";
      return JSON.parse(raw) as T;
    },
  };

  const capabilities: ProviderCapability[] = [
    textToImage,
    textToVideo,
    imageToVideo,
    imageToImage,
    llm,
  ];

  return {
    provider: customProvider,
    capabilities,
    getCapability<T extends ProviderCapability>(
      type: Capability
    ): T | undefined {
      return capabilities.find((c) => c.capability === type) as T | undefined;
    },
  };
}
