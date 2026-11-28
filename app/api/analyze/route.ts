import { z } from "zod";
import { analyzeInquiry } from "@/lib/llm";
import { InquiryInputSchema } from "@/shared/schema";

const requestSchema = z.object({ text: z.string().min(1).max(20_000) });

export async function POST(request: Request) {
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !parsed.data.text.trim()) {
    return Response.json({ error: "请输入不超过 20,000 字符的英文询盘。" }, { status: 400 });
  }
  const { text } = parsed.data;
  const headerField = /^(?:From|Reply-To|Subject):[^\r\n]*\r?\n?/i;
  const headers: string[] = [];
  let body = text;
  for (let header = body.match(headerField); header; header = body.match(headerField)) {
    headers.push(header[0]);
    body = body.slice(header[0].length);
  }
  const header = (name: string) => headers.find((line) => line.toLowerCase().startsWith(name + ":"))
    ?.slice(name.length + 1).trim() || undefined;
  const input = InquiryInputSchema.parse({
    body: body.trim() ? body.replace(/^\r?\n/, "") : text,
    from: header("from"),
    reply_to: header("reply-to"),
    subject: header("subject"),
  });
  return Response.json(await analyzeInquiry(input));
}
