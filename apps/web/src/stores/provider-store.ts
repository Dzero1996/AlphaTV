import { create } from "zustand";
import { devtools } from "zustand/middleware";
import type { AIProvider, Capability } from "@alphatv/core";

interface UserProviderConfig {
  id: string;
  providerId: string;
  label: string;
  config: Record<string, unknown>;
  isDefault: boolean;
}

interface ProviderState {
  builtInProviders: AIProvider[];
  userConfigs: UserProviderConfig[];
  loading: boolean;

  setBuiltInProviders: (providers: AIProvider[]) => void;
  setUserConfigs: (configs: UserProviderConfig[]) => void;
  addUserConfig: (config: UserProviderConfig) => void;
  updateUserConfig: (id: string, data: Partial<UserProviderConfig>) => void;
  removeUserConfig: (id: string) => void;
  getProvidersByCapability: (capability: Capability) => AIProvider[];
}

export const useProviderStore = create<ProviderState>()(
  devtools(
    (set, get) => ({
      builtInProviders: [],
      userConfigs: [],
      loading: false,

      setBuiltInProviders: (providers) => set({ builtInProviders: providers }, false, "setBuiltInProviders"),
      setUserConfigs: (configs) => set({ userConfigs: configs }, false, "setUserConfigs"),

      addUserConfig: (config) =>
        set((s) => ({ userConfigs: [...s.userConfigs, config] }), false, "addUserConfig"),

      updateUserConfig: (id, data) =>
        set((s) => ({
          userConfigs: s.userConfigs.map((c) =>
            c.id === id ? { ...c, ...data } : c
          ),
        }), false, "updateUserConfig"),

      removeUserConfig: (id) =>
        set((s) => ({
          userConfigs: s.userConfigs.filter((c) => c.id !== id),
        }), false, "removeUserConfig"),

      getProvidersByCapability: (capability) =>
        get().builtInProviders.filter((p) =>
          p.capabilities.includes(capability)
        ),
    }),
    { name: "provider-store" }
  )
);

export type { UserProviderConfig };
