import { isLlmConfigured } from "@/lib/llm";
import { isZhihuConfigured } from "@/lib/zhihu";

export function GET() {
  const llm = isLlmConfigured();
  const zhihu = isZhihuConfigured();
  return Response.json({ mode: llm && zhihu ? "live" : "demo", llm, zhihu }, {
    headers: { "Cache-Control": "no-store" },
  });
}
