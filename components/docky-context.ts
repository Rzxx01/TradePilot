import { readDeskSession } from "@/lib/desk-draft";
import { milestoneParts } from "@/lib/fulfillment";
import type { useLocalAssets } from "@/lib/local-store";
import { AIR_MILESTONE_TEMPLATES, OCEAN_MILESTONE_TEMPLATES } from "@/lib/rules/ocean-milestones";
import { InquiryWarningCodeSchema } from "@/shared/schema";

export type DockyRoute = "home" | "desk" | "simulator" | "hub" | "timeline";
const missingFields = new Set([
  "运输方式", "空运或快递报价范围", "起运港／机场", "目的港／机场", "派送地址", "品名", "件数",
  "总毛重及单位", "单件尺寸及单位", "体积", "整柜或拼箱", "箱型与箱量", "明确的货好日",
  "贸易条款及交接地点", "提货地址", "堆叠属性", "无线、锂电池及磁性属性", "ISF 申报责任方",
]);
const nodeKeys = new Set<string>([...OCEAN_MILESTONE_TEMPLATES, ...AIR_MILESTONE_TEMPLATES].map(({ key }) => key));
nodeKeys.add("isf");
const dimensions = (size?: { length: number; width: number; height: number; unit: "cm" | "in" }) =>
  size && [size.length, size.width, size.height, size.unit];
const readyDate = /^(?:[\d年月日／/ .-]{1,24}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.? \d{1,2}(?:,? \d{4})?)$/i;

export function redactDockyText(value: string) {
  return value.normalize("NFKC")
    .replace(/(?:https?:\/\/|www\.)[^\s，。；]+|[\w.+%-]+@[\w.-]+\.[\w-]+/gi, "[已隐藏]")
    .replace(/(?:订单(?:号|编号)|订舱号|运单号|提单号|审批(?:内码|编号)|order\s*(?:id|no\.?|number)|booking\s*(?:id|no\.?|number))\s*[:：#]?\s*[a-z\d][\w-]*/gi, "[已隐藏]");
}

export function readDockyContext(route: DockyRoute, { externalRoutes, knowledgeCards, orders }: ReturnType<typeof useLocalAssets>) {
  switch (route) {
    case "desk": {
      const result = readDeskSession()?.result;
      if (!result) return "当前尚无询盘解析结果。";
      const { analysis, risk, ai_insights } = result;
      return JSON.stringify({
        transport_mode: analysis.transport_mode?.value,
        ocean_load: analysis.ocean_load?.value,
        pol: analysis.pol?.value,
        pod: analysis.pod?.value.slice(0, 5),
        commodity: analysis.commodity && redactDockyText(analysis.commodity.value).slice(0, 160),
        pieces: analysis.pieces?.value,
        gross_weight: analysis.gross_weight && [analysis.gross_weight.value.amount, analysis.gross_weight.value.unit],
        dimensions: dimensions(analysis.dimensions?.value),
        dimension_groups: analysis.dimension_groups?.slice(0, 8).map(({ value }) => [value.pieces, dimensions(value)]),
        volume: analysis.volume && [analysis.volume.value.amount, analysis.volume.value.unit],
        cargo_ready_date: analysis.cargo_ready_date?.value.match(readyDate)?.[0],
        incoterm: analysis.incoterm?.value.match(/^(?:EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)$/i)?.[0],
        missing_fields: analysis.missing_fields.filter((field) => missingFields.has(field)),
        warnings: analysis.warnings.map(({ code }) => code).filter((code) => InquiryWarningCodeSchema.safeParse(code).success),
        risk: risk?.level,
        score: ai_insights?.score,
      });
    }
    case "simulator":
      return "沙盘合规规则：先核对货况和所缺资料，再给方案。核实费用范围和有效期后才可报价，舱位与班期须有承运人书面回执。";
    case "hub": {
      const lanes = externalRoutes.map(({ pol, pod, transport_mode }) => [pol, pod, transport_mode].join(" / "));
      return JSON.stringify({ localRoutes: lanes.length, lanes: [...new Set(lanes)].slice(0, 30), localKnowledgeCards: knowledgeCards.length });
    }
    case "timeline": {
      const selected = document.querySelector<HTMLSelectElement>('[data-tour-target="timeline-order"] select')?.selectedIndex;
      const order = selected === undefined ? orders.at(-1) : orders[selected];
      return JSON.stringify({
        orderCount: orders.length,
        mode: order?.product.transport_mode,
        nodes: order?.nodes.filter(({ key }) => nodeKeys.has(key)).map(({ key, confirmed_at, scheduled_at, parts }) => {
          const requirements = milestoneParts.get(key);
          const pending = requirements?.filter((part) => !parts?.[part.key]).map((part) => part.key);
          const state = pending ? pending.length === 0 ? "confirmed" : pending.length < requirements!.length ? "partial" : "pending"
            : confirmed_at ? "confirmed" : scheduled_at ? "planned" : "pending";
          return { key, state, pending };
        }),
      });
    }
    case "home":
      return undefined;
  }
}
