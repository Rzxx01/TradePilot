import { z } from "zod";
import { caseIds, runSimulatorCase } from "@/lib/simulator-cases";

const schema = z.object({ caseId: z.enum(caseIds), text: z.string().trim().min(1).max(1600) }).strict();

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "请选择有效的用例并填写本轮回复。" }, { status: 400 });
  return Response.json(runSimulatorCase(parsed.data.caseId, parsed.data.text));
}
