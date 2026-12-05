import { z } from "zod";
import { callAiJson } from "@/lib/ai-client";

const requestSchema = z.object({ action: z.literal("test") }).strict();
const pingSchema = z.object({ ok: z.literal(true) });

export async function POST(request: Request) {
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "不支持的 AI 操作。" }, { status: 400 });
  const result = await callAiJson({
    request,
    system: 'Return only JSON with the shape {"ok":true}.',
    user: "ping",
    maxTokens: 20,
    timeoutMs: 5_000,
  });
  const rateLimited = "reason" in result && result.reason === "rate_limited";
  const ok = result.ok && pingSchema.safeParse(result.data).success;
  return Response.json({
    ok,
    source: result.source,
    model: result.model,
    latencyMs: result.latencyMs,
    ...(!ok && { error: result.ok ? "AI 服务未返回有效的探活结果。" : result.error }),
    ...(rateLimited && { reason: "rate_limited" }),
  }, { status: rateLimited ? 429 : 200, headers: { "Cache-Control": "no-store" } });
}
