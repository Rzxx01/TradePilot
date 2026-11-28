import { z } from "zod";
import { lookupZhihu } from "@/lib/zhihu";

const requestSchema = z.object({
  anchor: z.string().trim().min(1).max(120),
  query: z.string().trim().min(1).max(240).optional(),
  kind: z.enum(["search", "answer"]).optional(),
});

export async function POST(request: Request) {
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "请选择有效的问题锚点。" }, { status: 400 });
  const { anchor, query, kind } = parsed.data;
  return Response.json(await lookupZhihu(anchor, query, kind));
}
