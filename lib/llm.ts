import "server-only";
import { z } from "zod";
import { InquiryAnalysisSchema, InquiryDetailsSchema, type InquiryAnalysis, type InquiryInput } from "@/shared/schema";
import { callAiJson, hasInternalLeak } from "@/lib/ai-client";
import { insertEnglishSnippet } from "@/lib/desk-draft";
import { a1ReplyPrompt, toneInstructions } from "@/lib/inquiry-reply-prompt";
import { analyzeLocally, completeInquiry, groundInquiryDetails, shipmentText } from "@/lib/rules/inquiry-check";
import { draftInquiryReply, replyPriorities } from "@/lib/rules/inquiry-reply";
import { checkRisk } from "@/lib/rules/risk-check";
import { simulatorIntent } from "@/lib/simulator-intent";

export const isLlmConfigured = () => Boolean(process.env.OPENAI_API_KEY?.trim());
export const replyToneSchema = z.enum(["standard", "proactive", "strict"]);
export type ReplyTone = z.infer<typeof replyToneSchema>;
const score = z.number().int().min(0).max(25);
const insightsSchema = z.object({
  score: z.number().int().min(0).max(100),
  dimensions: z.object({ completeness: score, timing: score, intent: score, compliance: score }),
  profile_label: z.string().trim().min(1).max(80),
  strategy_tip: z.string().trim().min(1).max(360),
  customer_questions: z.array(z.string().trim().min(1).max(240)).max(10),
});
export type AiInsights = z.infer<typeof insightsSchema>;
const draftText = z.string().trim().min(1).max(6000);
const detailSchema = InquiryDetailsSchema.omit({ ocean_load: true }).extend({
  commodity: InquiryAnalysisSchema.shape.commodity.optional(),
  reply_priority: z.enum(replyPriorities).nullish(),
});
const { $schema: _dialect, ...outputJson } = z.toJSONSchema(detailSchema.extend({
  ai_insights: insightsSchema.optional(), draft_en: draftText.optional(), draft_zh: draftText.optional(),
}), { unrepresentable: "any" });

export const customerForbiddenTerms = ["supplier identifier", "内部成本", "供应商代号", "供应商代码", "底价", "主管批准", "特批记录"];

export function safeCustomerText(text: string, source: string) {
  const normalized = text.normalize("NFKC");
  const intent = simulatorIntent(normalized);
  const dates = normalized.match(/\b(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+\d{1,2})\b|(?:\d{4}年)?\d{1,2}月\d{1,2}[日号]/gi) ?? [];
  return !hasInternalLeak(normalized, customerForbiddenTerms) && !intent.internalDisclosure
    && !intent.commitment && !intent.finalPrice && !intent.indicative
    && dates.every((date) => source.normalize("NFKC").toLowerCase().includes(date.toLowerCase()));
}

function numbers(text: string) {
  return text.normalize("NFKC").replace(/(\d),(?=\d{3}\b)/g, "$1").match(/\d+(?:\.\d+)?/g) ?? [];
}

export async function analyzeInquiry(input: InquiryInput, { request, tone = "standard" }: { request?: Request; tone?: ReplyTone } = {}) {
  const local = InquiryAnalysisSchema.parse(analyzeLocally(input));
  const risk = checkRisk(input);
  const fallback = () => ({ mode: "demo" as const, analysis: local, risk, draft: draftInquiryReply(local), ai_insights: null });
  if (!request?.headers.get("x-user-llm-key")?.trim() && !isLlmConfigured()) return fallback();

  const text = shipmentText(input);
  const conditionEn = "Any rate, schedule, and space are subject to confirmation.";
  const conditionZh = "价格、班期和舱位均以进一步确认为准。";
  const result = await callAiJson({
    request: request ?? new Request("http://localhost"),
    system: [a1ReplyPrompt, toneInstructions[tone], `Include these confirmation sentences verbatim: "${conditionEn}" and "${conditionZh}".`,
      "Only return the extraction fields listed in the schema. The application decides quantities, weights, dimensions, terminals and chargeable weight.",
      "Local checks to address:", JSON.stringify({ missing_fields: local.missing_fields, checks: local.warnings.map(({ code }) => code) }),
      "Output schema (JSON): " + JSON.stringify(outputJson)].join("\n"),
    user: text, maxTokens: 2800, timeoutMs: 12_000, forbiddenTerms: customerForbiddenTerms,
  });
  if (!result.ok || !result.data || typeof result.data !== "object" || Array.isArray(result.data)) return fallback();
  const raw = result.data as Record<string, unknown>;
  const detailParsed = detailSchema.safeParse(raw);
  if (!detailParsed.success) return fallback();

  const { reply_priority, commodity, ...candidates } = detailParsed.data;
  const details = groundInquiryDetails(input, candidates);
  const groundedCommodity = commodity && text.includes(commodity.evidence_text)
    && commodity.evidence_text.includes(commodity.value) ? commodity : null;

  let customDraft: { en: string; zh: string } | null = null;
  if (!local.warnings.some(({ code }) => code === "transport_conflict" || code === "packing_confirmation")) {
    const draftEn = draftText.safeParse(raw.draft_en);
    const draftZh = draftText.safeParse(raw.draft_zh);
    const sourceNumbers = new Set(numbers(text));
    if (draftEn.success && draftZh.success && [draftEn.data, draftZh.data].every((draft) =>
      safeCustomerText(draft, text) && numbers(draft).every((number) => sourceNumbers.has(number)))) {
      customDraft = {
        en: insertEnglishSnippet(draftEn.data, conditionEn),
        zh: insertEnglishSnippet(draftZh.data, conditionZh),
      };
    }
  }

  const fields = { ...local };
  for (const key of ["pickup_location", "destination_location", "stackable", "service_options", "quote_requests"] as const) {
    if (!fields[key] && details[key]) Object.assign(fields, { [key]: details[key] });
  }
  if (!fields.commodity && groundedCommodity) fields.commodity = groundedCommodity;

  const insights = insightsSchema.safeParse(raw.ai_insights).data;
  const aiInsights = insights
    ? { ...insights, score: Object.values(insights.dimensions).reduce((sum, value) => sum + value, 0) }
    : null;
  if (!customDraft && !aiInsights && !reply_priority && !groundedCommodity && !Object.values(details).some(Boolean)) {
    return fallback();
  }

  const analysis = InquiryAnalysisSchema.parse(completeInquiry(input, fields));
  return {
    mode: "live" as const,
    analysis,
    risk,
    draft: customDraft ?? draftInquiryReply(analysis, reply_priority),
    ai_insights: aiInsights,
  };
}
