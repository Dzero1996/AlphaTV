import type { ProviderRegistry } from "../../provider/registry";
import type { Result } from "../../provider/errors";

export interface NodeExecutor<TConfig, TOutput> {
  readonly nodeType: string;
  readonly inputResourceTypes: readonly string[];
  readonly outputResourceType: string;

  execute(
    config: TConfig,
    resources: Record<string, unknown>,
    ctx: ExecutionContext
  ): Promise<Result<TOutput>>;
}

export interface ExecutionContext {
  providers: ProviderRegistry;
  onProgress: (nodeId: string, pct: number) => void;
  signal?: AbortSignal;
}
