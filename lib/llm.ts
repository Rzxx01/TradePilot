import "server-only";
import { z } from "zod";
import { InquiryAnalysisSchema, type InquiryAnalysis, type InquiryInput } from "@/shared/schema";
import { analyzeLocally, completeInquiry, inquiryText } from "@/lib/rules/inquiry-check";
import { checkRisk } from "@/lib/rules/risk-check";
import { draftInquiryReply, replyPriorities } from "@/lib/rules/inquiry-reply";
import { a1ReplyPrompt } from "@/lib/inquiry-reply-prompt";

export const isLlmConfigured = () => Boolean(process.env.OPENAI_API_KEY?.trim());
const responseSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
});
const replyPrioritySchema = z.enum(replyPriorities).nullable();
const modelSchema = InquiryAnalysisSchema.omit({ dimension_groups: true }).extend({ reply_priority: replyPrioritySchema });
const { $schema: _schemaDialect, ...replyJson } = z.toJSONSchema(modelSchema, { unrepresentable: "any" });

function groundFields(analysis: InquiryAnalysis, input: InquiryInput) {
  const text = inquiryText(input);
  const grounded = { ...analysis };
  for (const key of Object.keys(grounded) as (keyof InquiryAnalysis)[]) {
    if (key === "missing_fields" || key === "warnings" || key === "dimension_groups") continue;
    const field = grounded[key];
    if (field && (!text.includes(field.evidence_text) || !InquiryAnalysisSchema.shape[key].safeParse(field).success)) {
      Object.assign(grounded, { [key]: null });
    }
  }
  return completeInquiry(input, grounded);
}

export async function analyzeInquiry(input: InquiryInput) {
  const risk = checkRisk(input);
  const fallback = () => {
    const analysis = InquiryAnalysisSchema.parse(groundFields(analyzeLocally(input), input));
    return { mode: "demo" as const, analysis, risk, draft: draftInquiryReply(analysis) };
  };
  if (!isLlmConfigured()) return fallback();
  const signal = AbortSignal.timeout(6500);
  const base = (process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1").replace(/\/+$/, "");
  for (const strict of [true, false]) {
    if (signal.aborted) break;
    try {
      const response = await fetch(base + "/chat/completions", {
        method: "POST", signal, cache: "no-store",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY?.trim()}` },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
          response_format: strict
            ? { type: "json_schema", json_schema: { name: "inquiry_analysis", strict: true, schema: replyJson } }
            : { type: "json_object" },
          messages: [
            { role: "system", content: a1ReplyPrompt + "\nReturn only JSON matching this schema. HS6 is a candidate. Keep warnings and missing_fields as arrays. Schema: " + JSON.stringify(replyJson) },
            { role: "user", content: inquiryText(input) },
          ],
        }),
      });
      if (!response.ok) {
        if (response.status === 400 || response.status === 422) continue;
        break;
      }
      const payload = responseSchema.parse(await response.json());
      const modelOutput = JSON.parse(payload.choices[0].message.content);
      const analysis = InquiryAnalysisSchema.parse(modelOutput);
      const priority = replyPrioritySchema.safeParse(modelOutput.reply_priority).data;
      const grounded = InquiryAnalysisSchema.parse(groundFields(analysis, input));
      if (grounded.transport_mode || grounded.pol || grounded.pod || grounded.commodity) {
        return { mode: "live" as const, analysis: grounded, risk, draft: draftInquiryReply(grounded, priority) };
      }
    } catch {
      if (signal.aborted) break;
    }
  }
  return fallback();
}
