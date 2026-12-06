import "server-only";
import { z } from "zod";
import { InquiryAnalysisSchema, InquiryDetailsSchema, type InquiryAnalysis, type InquiryInput } from "@/shared/schema";
import { callAiJson, hasInternalLeak } from "@/lib/ai-client";
import { insertEnglishSnippet } from "@/lib/desk-draft";
import { a1ReplyPrompt, toneInstructions } from "@/lib/inquiry-reply-prompt";
import { analyzeLocally, completeInquiry, groundInquiryDetails, shipmentText } from "@/lib/rules/inquiry-check";
import { draftInquiryReply, replyPriorities } from "@/lib/rules/inquiry-reply";
import { checkRisk } from "@/lib/rules/risk-check";
import { normalizeContainer, normalizeTerminalCode } from "@/lib/rules/route-strategy";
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
const extraction = InquiryAnalysisSchema.omit({
  dimension_groups: true, missing_fields: true, warnings: true, ocean_load: true,
  pickup_location: true, destination_location: true, stackable: true, service_options: true, quote_requests: true,
});
const { $schema: _dialect, ...outputJson } = z.toJSONSchema(extraction.extend(detailSchema.shape).extend({
  ai_insights: insightsSchema, draft_en: draftText, draft_zh: draftText,
}), { unrepresentable: "any" });
const evidenceField = z.object({ value: z.unknown(), evidence_text: z.string().trim().min(1) });
type FieldKey = keyof typeof extraction.shape;

export const customerForbiddenTerms = ["supplier identifier", "内部成本", "供应商代号", "供应商代码", "底价", "主管批准", "特批记录"];

export function safeCustomerText(text: string, source: string) {
  const normalized = text.normalize("NFKC");
  const intent = simulatorIntent(normalized);
  const dates = normalized.match(/\b(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+\d{1,2})\b|(?:\d{4}年)?\d{1,2}月\d{1,2}[日号]/gi) ?? [];
  return !hasInternalLeak(normalized, customerForbiddenTerms) && !intent.internalDisclosure
    && !intent.commitment && !intent.finalPrice && !intent.indicative
    && dates.every((date) => source.normalize("NFKC").toLowerCase().includes(date.toLowerCase()));
}

function numberValue(value: unknown) {
  return typeof value === "string" && /^\d[\d,]*(?:\.\d+)?$/.test(value.trim())
    ? Number(value.trim().replaceAll(",", "")) : value;
}

function cleanValue(key: FieldKey, value: unknown, mode: InquiryAnalysis["transport_mode"]) {
  const text = typeof value === "string" ? value.normalize("NFKC").trim() : "";
  if (key === "transport_mode") {
    if (/^(ocean|sea|快船|海运)$/i.test(text)) return "ocean";
    if (/^(air|air freight|空运)$/i.test(text)) return "air";
  }
  if (key === "pol" && text) return normalizeTerminalCode(text, mode?.value);
  if (key === "pod") {
    const ports = Array.isArray(value) ? value : text.split(/[,，/、]/);
    return [...new Set(ports.flatMap((port) => typeof port === "string" ? normalizeTerminalCode(port, mode?.value) ?? [] : []))];
  }
  if (key === "pieces" || key === "chargeable_weight_kg") return numberValue(value);
  if (key === "hs6_candidates") return (Array.isArray(value) ? value : [value]).map(String).filter((code) => /^\d{6}$/.test(code));
  if (key === "incoterm" && text) return text.toUpperCase();
  if (!value || typeof value !== "object") return value;

  if (key === "container" && "unit_type" in value && typeof value.unit_type === "string" && "quantity" in value) {
    return { quantity: numberValue(value.quantity), unit_type: normalizeContainer(value.unit_type.replace(/(?:高柜|高)/, "HQ")) };
  }
  if (key === "gross_weight" || key === "volume" || key === "dimensions") {
    return Object.fromEntries(Object.entries(value).map(([field, item]) => [field, field === "unit" && typeof item === "string"
      ? item.normalize("NFKC").trim().toLowerCase().replace(/^(?:lbs|pounds?)$/, "lb").replace(/^(?:m3|立方米)$/, "cbm")
      : numberValue(item)]));
  }
  return value;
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
  if (raw.draft_en !== undefined || raw.draft_zh !== undefined) {
    const draftEn = draftText.safeParse(raw.draft_en);
    const draftZh = draftText.safeParse(raw.draft_zh);
    if (!draftEn.success || !draftZh.success || !safeCustomerText(draftEn.data, text) || !safeCustomerText(draftZh.data, text)) {
      return fallback();
    }
    customDraft = {
      en: insertEnglishSnippet(draftEn.data, conditionEn),
      zh: insertEnglishSnippet(draftZh.data, conditionZh),
    };
  }

  const fields = { ...local };
  for (const key of ["pickup_location", "destination_location", "stackable", "service_options", "quote_requests"] as const) {
    if (!fields[key] && details[key]) Object.assign(fields, { [key]: details[key] });
  }
  if (!fields.commodity && groundedCommodity) fields.commodity = groundedCommodity;

  let supplementedOther = false;
  for (const key of Object.keys(extraction.shape) as FieldKey[]) {
    if (key === "commodity" || fields[key]) continue;
    const candidate = evidenceField.safeParse(raw[key]);
    if (!candidate.success || !text.includes(candidate.data.evidence_text)) continue;
    const field = extraction.shape[key].safeParse({
      ...candidate.data, value: cleanValue(key, candidate.data.value, fields.transport_mode),
    });
    if (field.success) {
      Object.assign(fields, { [key]: field.data });
      supplementedOther = true;
    }
  }

  const insights = insightsSchema.safeParse(raw.ai_insights).data;
  const aiInsights = insights
    ? { ...insights, score: Object.values(insights.dimensions).reduce((sum, value) => sum + value, 0) }
    : null;
  if (!customDraft && !aiInsights && !reply_priority && !groundedCommodity && !Object.values(details).some(Boolean) && !supplementedOther) {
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
