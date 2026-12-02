import type { DemoOrder, InquiryAnalysis, KnowledgeCard, RouteProduct } from "../shared/schema";
import { buildOceanDemoOrder } from "./rules/ocean-milestones";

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
  return {
    ...buildOceanDemoOrder(product, { orderId: id, confirmedAt }), inquiry_id: inquiryId,
    review_tags: sceneTags(product.transport_mode, product.pol, product.pod,
      analysis.hs6_candidates?.value.length === 1 ? analysis.hs6_candidates.value[0] : undefined),
  };
}
