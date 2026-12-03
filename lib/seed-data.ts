import { z } from "zod";
import inquiryJson from "../data/inquiries/samples.json";
import productJson from "../data/products.json";
import cardJson from "../data/cards.json";
import anchorJson from "../data/zhihu-anchors.json";
import zhihuCacheJson from "../data/zhihu-cache.json";
import censusJson from "../data/census-851762.json";
import { InquirySampleSchema, KnowledgeCardSchema, RouteProductSchema, ZhihuCacheEntrySchema } from "../shared/schema";

export const inquiries = z.array(InquirySampleSchema).parse(inquiryJson);
export const products = z.array(RouteProductSchema).parse(productJson);
export const cards = z.array(KnowledgeCardSchema).parse(cardJson);

const anchorText = z.string().trim().min(1);
export const zhihuAnchors = z.array(z.object({
  id: anchorText,
  aliases: z.array(anchorText).min(1),
  query: anchorText,
  card_id: anchorText.optional(),
}).strict()).refine((anchors) =>
  anchors.every((anchor) => !anchor.card_id || cards.some((card) => card.id === anchor.card_id))
).parse(anchorJson);

export type ZhihuAnchor = (typeof zhihuAnchors)[number];
export const zhihuCache = z.array(ZhihuCacheEntrySchema).refine((entries) => {
  const ids = new Set(entries.map((entry) => entry.anchor_id));
  return entries.length === zhihuAnchors.length && ids.size === entries.length
    && zhihuAnchors.every(({ id }) => ids.has(id));
}, "知乎缓存必须与检索锚点一一对应").parse(zhihuCacheJson);

const monthIndex = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5));
const censusMonth = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  china_import_usd: z.number().int().nonnegative(),
  world_import_usd: z.number().int().nonnegative(),
  china_share_pct: z.number().min(0).max(100).nullable(),
  china_yoy_pct: z.number().min(-100).nullable(),
  world_yoy_pct: z.number().min(-100).nullable(),
}).strict().refine(({ china_import_usd, world_import_usd, china_share_pct }) => china_import_usd <= world_import_usd
  && (world_import_usd === 0 ? china_share_pct === null : china_share_pct !== null
    && Math.abs(china_share_pct - china_import_usd / world_import_usd * 100) <= 0.00501), "中国占比须与同月进口额一致");

const censusEndpoint = "https://api.census.gov/data/timeseries/intltrade/imports/hs";

export const Census851762Schema = z.object({
  metadata: z.object({
    source: z.string().min(1),
    source_url: z.literal(`${censusEndpoint}.html`),
    api_endpoint: z.literal(censusEndpoint),
    commodity: z.literal("851762"),
    china_code: z.literal("5700"),
    value_field: z.literal("GEN_VAL_MO"),
    currency: z.literal("USD"),
    target_months: z.literal(24),
    status: z.enum(["official", "api_key_required"]),
    retrieved_at: z.iso.datetime({ offset: true }).nullable(),
    method: z.string().min(1),
    note: z.string(),
  }).strict(),
  months: z.array(censusMonth),
}).strict().refine(({ metadata, months }) => {
  if (metadata.status === "api_key_required") return metadata.retrieved_at === null && months.length === 0;
  return metadata.retrieved_at !== null && months.length === metadata.target_months
    && months.at(-1)!.month < metadata.retrieved_at.slice(0, 7)
    && months.every(({ month }, index) => index === 0 || monthIndex(month) - monthIndex(months[index - 1].month) === 1);
}, "Census 须提供采集日期前连续 24 个月的 HS 851762 观测值").refine(({ months }) => months.every((row, index) => {
  if (index < 12) return true;
  const base = months[index - 12];
  return (["china", "world"] as const).every((region) => {
    const previous = base[`${region}_import_usd`];
    const reported = row[`${region}_yoy_pct`];
    return previous === 0 ? reported === null : reported !== null
      && Math.abs(reported - (row[`${region}_import_usd`] / previous - 1) * 100) <= 0.00501;
  });
}), "Census 同比须与上年同月的进口额一致");

export const census851762 = Census851762Schema.parse(censusJson);
