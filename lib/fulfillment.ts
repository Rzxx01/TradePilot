import type { DemoOrder, InquiryAnalysis, KnowledgeCard, RouteProduct } from "../shared/schema";

const deal = { key: "deal", label: "成交确认", notes: "销售已人工确认成交。" };
export const milestonesByMode = {
  ocean: [
    deal,
    { key: "booking", label: "订舱确认", notes: "核对订舱单、船期与舱位回执。" },
    { key: "empty_pickup", label: "提柜", notes: "按提箱指示安排车队、装柜与重柜返场。" },
    { key: "cutoff", label: "截关", notes: "核对补料、VGM 与码头进场截止时间。" },
    { key: "isf", label: "ISF 申报", notes: "核对申报责任人与回执，并按装船前适用时限申报。" },
    { key: "departure", label: "开船", notes: "确认实际离港日期和提单信息。" },
    { key: "arrival", label: "到港", notes: "跟进到货通知、清关放行和免堆期。" },
    { key: "delivery", label: "提货", notes: "确认提货安排、空柜归还及额外费用。" },
  ],
  air: [
    deal,
    { key: "booking", label: "订舱确认", notes: "核对航班、舱位与航司书面回执。" },
    { key: "cutoff", label: "交仓", notes: "复核件重尺、计费重与交仓截止日期。" },
    { key: "screening", label: "安检与收运", notes: "核对航司收运条件及适用的带电和磁性文件。" },
    { key: "departure", label: "起飞", notes: "核对实际起飞与运单状态。" },
    { key: "arrival", label: "落地", notes: "跟进到货通知、清关和地面交接。" },
    { key: "delivery", label: "提货", notes: "确认交付回执与仓储费用。" },
  ],
};

export function sceneTags(mode?: string, pol?: string, pod?: string, hs?: string) {
  return mode && pol && pod ? [mode, pol, pod, ...(hs ? [`HS ${hs}`] : [])] : [];
}

export function inquiryScenes(analysis?: InquiryAnalysis) {
  return analysis?.pod?.value.map((pod) => sceneTags(analysis.transport_mode?.value, analysis.pol?.value, pod,
    analysis.hs6_candidates?.value.length === 1 ? analysis.hs6_candidates.value[0] : undefined)) ?? [];
}

export function matchingReviews(cards: KnowledgeCard[], scenes: string[][]) {
  return cards.filter((card) => card.source_type === "user_review" && card.tags.length >= 3
    && scenes.some((scene) => card.tags.every((tag) => scene.includes(tag)))).reverse();
}

export function createOrder(id: string, inquiryId: string, product: RouteProduct, analysis: InquiryAnalysis, confirmedAt: string): DemoOrder {
  const plans: Record<string, string> = { cutoff: product.cut_off, departure: product.etd, arrival: product.eta };
  return {
    id, inquiry_id: inquiryId, product, confirmed_at: confirmedAt,
    review_tags: sceneTags(product.transport_mode, product.pol, product.pod,
      analysis.hs6_candidates?.value.length === 1 ? analysis.hs6_candidates.value[0] : undefined),
    nodes: milestonesByMode[product.transport_mode].map(({ key, label }) => ({ key, label,
      scheduled_at: plans[key] ? `${plans[key]}T00:00:00+08:00` : null,
      confirmed_at: key === "deal" ? confirmedAt : null,
    })),
  };
}
