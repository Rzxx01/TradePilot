export type RunMode = "demo" | "live";
export const modeEvent = "tradepilot:mode";

export function reportMode(service: "llm" | "zhihu", mode: RunMode) {
  window.dispatchEvent(new CustomEvent(modeEvent, { detail: { service, mode } }));
}
