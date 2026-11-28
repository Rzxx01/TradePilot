import "server-only";
import { z } from "zod";
import { cards, zhihuAnchors } from "@/lib/seed-data";
import { ZhihuRefSchema, type ZhihuRef } from "@/shared/schema";

const topics = [
  { keywords: /isf|10\+2/i, id: "isf-10-plus-2", snippet: "Could you confirm who will file the ISF and share the filing contact before loading?" },
  { keywords: /fcc|wi.?fi|无线/i, id: "fcc-wireless", snippet: "Please provide the model numbers and applicable FCC IDs for the wireless units." },
  { keywords: /日期|货好|mm\/dd|英制|单位/i, id: "dates-imperial", snippet: "Could you confirm the cargo-ready date with the month spelled out and specify the packing list units?" },
  { keywords: /外采|同行|savannah|商务/i, id: "sourcing-privacy", snippet: "We're checking an alternate routing and will confirm the sailing and charges once space is verified." },
  { keywords: /压价|特批|成本|首单/i, id: "first-shipment-approval", snippet: "We can review first-shipment support once the cargo-ready date and expected volume are confirmed." },
  { keywords: /计费重|泡重|cw|1:167/i, id: "air-chargeable-weight", snippet: "Please confirm gross weight and the length, width, and height of each carton so we can verify chargeable weight." },
  { keywords: /电池|磁检|un38\.3/i, id: "air-battery-magnetism", snippet: "Please confirm the battery configuration and Wh rating, and share the UN38.3 test summary if applicable." },
  { keywords: /fob|fca|条款/i, id: "fob-vs-fca", snippet: "Could you confirm the Incoterm and the exact named place of delivery?" },
  { keywords: /账户|付款|回邮|核验|风险/i, id: null, snippet: "For payment changes, we'll verify the instructions with the finance contact already on file." },
];
const cache = new Map<string, { until: number; refs: ZhihuRef[] }>();
const sourceSchema = ZhihuRefSchema.omit({ anchor: true, source_type: true });
const searchResponse = z.object({
  Code: z.literal(0),
  Data: z.object({ Items: z.array(z.object({ Title: z.string(), ContentText: z.string(), AuthorName: z.string(), Url: z.string() })) }),
});
const answerResponse = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
});
const usage = { day: "", counts: { search: 0, answer: 0 } };
const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" });

type SearchKind = "search" | "answer";
export const isZhihuConfigured = () => Boolean(process.env.ZHIHU_API_KEY?.trim());
const defaultSnippet = "Please confirm the origin, destination, cargo-ready date and packing details so we can check available options.";
const normalizeAnchor = (value: string) => value.normalize("NFKC").trim().toLowerCase();
const findAnchor = (value: string) => {
  const key = normalizeAnchor(value);
  return zhihuAnchors.find((anchor) => [anchor.id, ...anchor.aliases].some((alias) => normalizeAnchor(alias) === key));
};
const riskSummaries: Record<string, string> = {
  free_mail_impersonation: "通过企业官网或历史客户档案独立核对单位和联系人。",
  reply_to_mismatch: "用历史验证过的企业邮箱新建邮件，核对回邮域名及经办授权。",
  suspicious_link: "从已知业务入口核对文件或指令，保留原邮件供复核。",
  payment_change_pressure: "涉及收款变更时，使用留档电话独立回拨并交财务复核。",
};
const getTopic = (anchor: string, query: string) =>
  topics.find((item) => item.id !== null && item.id === findAnchor(anchor)?.card_id)
    ?? topics.find((item) => item.keywords.test(anchor + " " + query));

function localRefs(anchor: string, query: string): ZhihuRef[] {
  const configured = findAnchor(anchor);
  const topic = getTopic(anchor, query);
  const card = cards.find((item) => item.id === (configured?.card_id ?? topic?.id));
  return [ZhihuRefSchema.parse({
    anchor, author: "知乎外贸货代精选索引", source_type: "local_playbook",
    summary: card?.summary ?? (configured ? riskSummaries[configured.id] : undefined) ?? (topic?.id === null
      ? "涉及收款信息变更时，使用已留档联系方式独立核验，经财务复核后再处理。"
      : "先核对起讫地、货好日、货物规格和贸易条款，再对齐报价范围及舱位。"),
    url: "https://www.zhihu.com/search?type=content&q=" + encodeURIComponent(query),
    adoptable_snippet: topic?.snippet ?? defaultSnippet,
  })];
}

function validRefs(items: unknown[], anchor: string): ZhihuRef[] {
  return items.flatMap((item) => {
    const ref = sourceSchema.safeParse(item);
    if (!ref.success) return [];
    const { hostname, pathname } = new URL(ref.data.url);
    if (!(hostname === "zhihu.com" || hostname.endsWith(".zhihu.com"))
      || !/^\/(?:question|answer|p|pin|zvideo)\//.test(pathname)) return [];
    return [{ ...ref.data, anchor, source_type: "zhihu" as const }];
  }).slice(0, 5);
}

async function fetchRefs(anchor: string, query: string, kind: SearchKind) {
  const key = JSON.stringify([kind, anchor, query]);
  const cached = cache.get(key);
  if (cached && cached.until > Date.now()) return cached.refs;
  const today = date.format(new Date());
  if (usage.day !== today) {
    usage.day = today;
    usage.counts = { search: 0, answer: 0 };
  }
  if (usage.counts[kind] >= (kind === "answer" ? 100 : 5000)) return null;
  usage.counts[kind]++;
  try {
    const base = (process.env.ZHIHU_OPENAPI_BASE_URL?.trim() || "https://developer.zhihu.com").replace(/\/+$/, "");
    const searching = kind === "search";
    const url = new URL(base + (searching ? "/api/v1/content/zhihu_search" : "/v1/chat/completions"));
    if (searching) {
      url.searchParams.set("Query", query);
      url.searchParams.set("Count", "5");
    }
    const response = await fetch(url, {
      method: searching ? "GET" : "POST", signal: AbortSignal.timeout(3000), cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.ZHIHU_API_KEY?.trim()}`,
        "X-Request-Timestamp": String(Math.floor(Date.now() / 1000)),
      },
      body: searching ? undefined : JSON.stringify({
        model: "zhida-agent", stream: false,
        messages: [{
          role: "user",
          content: "基于可溯源的知乎原帖回答货代问题。只返回 JSON 数组，每项含 author（原帖作者）、url（原帖链接）、summary（简短中文摘要）、adoptable_snippet（可用的英文客户确认语句）。无来源请返回空数组。\n问题：" + query,
        }],
      }),
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    const snippets = searching
      ? searchResponse.parse(data).Data.Items.map((item) => ({
        author: item.AuthorName,
        summary: (item.ContentText || item.Title).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 420),
        url: item.Url,
        adoptable_snippet: getTopic(anchor, query)?.snippet ?? defaultSnippet,
      }))
      : z.array(z.unknown()).parse(JSON.parse(
        answerResponse.parse(data).choices[0].message.content.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ""),
      ));
    const refs = validRefs(snippets, anchor);
    if (!refs.length) return null;
    const oldest = cache.keys().next().value;
    if (cache.size >= 128 && oldest) cache.delete(oldest);
    cache.set(key, { until: Date.now() + 15 * 60_000, refs });
    return refs;
  } catch {
    return null;
  }
}

export async function lookupZhihu(anchor: string, query?: string, kind: SearchKind = "search") {
  const searchQuery = query?.trim() || findAnchor(anchor)?.query || anchor;
  if (isZhihuConfigured()) {
    const refs = await fetchRefs(anchor, searchQuery, kind)
      ?? (kind === "answer" ? await fetchRefs(anchor, searchQuery, "search") : null);
    if (refs) return { mode: "live" as const, refs };
  }
  return { mode: "demo" as const, refs: localRefs(anchor, searchQuery) };
}
