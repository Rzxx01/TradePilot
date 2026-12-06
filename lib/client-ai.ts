"use client";

const configKey = "tradepilot.user_llm_config";
const configEvent = "tradepilot:user-ai-config";
export type UserAiConfig = { baseUrl: string; model: string; apiKey: string; visionModel?: string };
export const emptyUserAiConfig: UserAiConfig = { baseUrl: "", model: "", apiKey: "", visionModel: "" };

export function getUserAiConfig(): UserAiConfig {
  if (typeof window === "undefined") return emptyUserAiConfig;
  try {
    const value = JSON.parse(localStorage.getItem(configKey) || "null");
    if (typeof value?.baseUrl === "string" && typeof value?.model === "string" && typeof value?.apiKey === "string") {
      return { ...value, visionModel: typeof value.visionModel === "string" ? value.visionModel : "" };
    }
  } catch {}
  return emptyUserAiConfig;
}

export function saveUserAiConfig(config: UserAiConfig | null) {
  if (config) localStorage.setItem(configKey, JSON.stringify(config));
  else localStorage.removeItem(configKey);
  window.dispatchEvent(new Event(configEvent));
}

export function getUserAiHeaders(config = getUserAiConfig()): Record<string, string> {
  const key = config.apiKey.trim();
  if (!key) return {};
  return {
    "X-User-LLM-Key": key,
    ...(config.baseUrl.trim() && { "X-User-LLM-Base-URL": config.baseUrl.trim() }),
    ...(config.model.trim() && { "X-User-LLM-Model": config.model.trim() }),
    ...(config.visionModel?.trim() && { "X-User-LLM-Vision-Model": config.visionModel.trim() }),
  };
}

export function subscribeUserAiConfig(listener: () => void) {
  const syncStorage = (event: StorageEvent) => {
    if (event.key === configKey || event.key === null) listener();
  };
  window.addEventListener(configEvent, listener);
  window.addEventListener("storage", syncStorage);
  return () => {
    window.removeEventListener(configEvent, listener);
    window.removeEventListener("storage", syncStorage);
  };
}
