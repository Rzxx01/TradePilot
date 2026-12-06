import "server-only";
import { z } from "zod";
import { InquiryAnalysisSchema, InquiryDetailsSchema, type InquiryInput } from "@/shared/schema";
import { analyzeLocally, completeInquiry, groundInquiryDetails, shipmentText } from "@/lib/rules/inquiry-check";
import { checkRisk } from "@/lib/rules/risk-check";
import { draftInquiryReply, replyPriorities } from "@/lib/rules/inquiry-reply";
import { a1ReplyPrompt } from "@/lib/inquiry-reply-prompt";

export const isLlmConfigured = () => Boolean(process.env.OPENAI_API_KEY?.trim());
const responseSchema = z.object({
  choices: z.array(z.object({
    finish_reason: z.string().nullish(),
    message: z.object({ content: z.string() }),
  })).min(1),
});
const modelSchema = InquiryDetailsSchema.omit({ ocean_load: true }).extend({
  commodity: InquiryAnalysisSchema.shape.commodity.optional(),
  reply_priority: z.enum(replyPriorities).nullish(),
}).strict();

export async function analyzeInquiry(input: InquiryInput) {
  const risk = checkRisk(input);
  const local = InquiryAnalysisSchema.parse(analyzeLocally(input));
  const fallback = () => ({ mode: "demo" as const, analysis: local, risk, draft: draftInquiryReply(local) });
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return fallback();

  const text = shipmentText(input);
  try {
    const base = (process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1").replace(/\/+$/, "");
    const deepseek = new URL(base).hostname === "api.deepseek.com";
    const response = await fetch(base + "/chat/completions", {
      method: "POST", signal: AbortSignal.timeout(12_000), cache: "no-store", redirect: "error",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL?.trim() || (deepseek ? "deepseek-flash" : "gpt-4o-mini"),
        response_format: { type: "json_object" },
        ...(deepseek ? { thinking: { type: "disabled" }, max_tokens: 1400 } : {}),
        messages: [
          { role: "system", content: a1ReplyPrompt },
          { role: "user", content: text },
        ],
      }),
    });
    if (!response.ok) return fallback();
    const { choices: [choice] } = responseSchema.parse(await response.json());
    if (choice.finish_reason && choice.finish_reason !== "stop") return fallback();
    const { reply_priority, commodity, ...candidates } = modelSchema.parse(JSON.parse(choice.message.content));
    const details = groundInquiryDetails(input, candidates);
    const groundedCommodity = commodity && text.includes(commodity.evidence_text)
      && commodity.evidence_text.includes(commodity.value) ? commodity : null;
    if (!reply_priority && !groundedCommodity && !Object.values(details).some(Boolean)) return fallback();

    const analysis = InquiryAnalysisSchema.parse(completeInquiry(input, {
      ...local, ...details, commodity: local.commodity ?? groundedCommodity,
    }));
    return { mode: "live" as const, analysis, risk, draft: draftInquiryReply(analysis, reply_priority) };
  } catch {
    return fallback();
  }
}
