import { DemoOrderSchema, type DemoOrder, type InquiryAnalysis, type KnowledgeCard, type RouteProduct } from "../shared/schema";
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

export function confirmOrderNode(order: DemoOrder, key: string, actual: string, reference: string, now = new Date()) {
  if (!order.nodes.some((node) => node.key === key && !node.confirmed_at)) return order;
  const withSeconds = actual.trim().replace(/(T\d{2}:\d{2})(?=Z$|[+-]\d{2}:\d{2}$)/, "$1:00");
  const timestamp = DemoOrderSchema.shape.confirmed_at.safeParse(withSeconds);
  if (!timestamp.success) throw new RangeError("请输入附带时区的实际时间，例如 2026-12-06T13:15+08:00。");
  if (Date.parse(timestamp.data) > now.getTime()) throw new RangeError("实际时间还未到，请保留为计划状态。");
  const evidence = reference.trim();
  if (!evidence || evidence.length > 160) throw new RangeError("请填写 160 字以内的凭据编号或来源摘要。");
  return { ...order, nodes: order.nodes.map((node) => node.key === key
    ? { ...node, confirmed_at: timestamp.data, evidence_reference: evidence } : node) };
}

export function createOrder(id: string, inquiryId: string, product: RouteProduct, analysis: InquiryAnalysis, confirmedAt: string): DemoOrder {
  return {
    ...buildOceanDemoOrder(product, { orderId: id, confirmedAt }), inquiry_id: inquiryId,
    review_tags: sceneTags(product.transport_mode, product.pol, product.pod,
      analysis.hs6_candidates?.value.length === 1 ? analysis.hs6_candidates.value[0] : undefined),
  };
}
