import type { ProviderRegistry } from "../../provider/registry";
import type { Result } from "../../provider/errors";
import type { NodeExecutionResult } from "../types";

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

export interface HookContext {
  onProgress?: (message: string, percent: number) => void;
}

export interface PostExecutionHook {
  name: string;
  dependsOn?: string[];
  execute(
    results: Record<string, NodeExecutionResult>,
    ctx: HookContext,
  ): Promise<void>;
}
