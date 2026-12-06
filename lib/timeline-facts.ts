import { milestoneParts } from "./fulfillment";
import { destinationZone } from "./rules/ocean-milestones";
import type { DemoOrder } from "../shared/schema";

export const publicReferencePrefix = "对客：";
export const privateOrderIds = (order: DemoOrder) => [order.id, order.inquiry_id, order.product.id, order.product.supplier_code]
  .filter((value): value is string => Boolean(value));

export function customerReference(value: string, order: DemoOrder) {
  const candidate = value.trim();
  return /^[A-Z][A-Z0-9_-]{3,39}$/i.test(candidate) && /\d/.test(candidate)
    && !/(?:supplier|cost|floor|价格|底价)/i.test(candidate)
    && !privateOrderIds(order).some((id) => candidate.toLowerCase().includes(id.toLowerCase()))
    ? candidate : null;
}

const names = {
  booking: ["订舱", "Booking"], empty_pickup: ["提空柜", "Empty container pickup"],
  isf: ["ISF 申报", "ISF filing"], ams: ["AMS 申报", "AMS filing"],
  cutoff: ["截关事项", "Cut-off checks"], cargo_acceptance: ["货物交仓", "Cargo acceptance"],
  departure: ["起运", "Departure"], arrival: ["到达", "Arrival"],
  delivery: ["交付", "Delivery"], pickup: ["清关提柜", "Container pickup"],
  empty_return: ["还空柜", "Empty container return"],
} as const;
const destinationKeys = ["arrival", "delivery", "delivery_empty_return", "pickup", "empty_return"];

export function timelineFacts(order: DemoOrder) {
  const { transport_mode, pol, pod, etd, eta } = order.product;
  const nodes = order.nodes.flatMap((node) => {
    const zone = destinationKeys.includes(node.key) ? destinationZone(pod) : "Asia/Shanghai";
    const localDay = (timestamp: string) => zone
      ? new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(new Date(timestamp))
      : timestamp.slice(0, 10);
    const row = (key: keyof typeof names, planned: string | null, confirmed: string | null, receipt?: string) => {
      const actual = confirmed && receipt ? localDay(confirmed) : null;
      const dayDifference = planned && actual ? (Date.parse(actual) - Date.parse(planned)) / 86_400_000 : null;
      const reference = actual && receipt?.startsWith(publicReferencePrefix)
        ? customerReference(receipt.slice(publicReferencePrefix.length), order) : null;
      return { key, planned, actual, dayDifference, reference };
    };
    const parts = milestoneParts.get(node.key);
    if (parts) return parts.flatMap(({ key }) => {
      const part = node.parts?.[key];
      return part ? [row(key, null, part.confirmed_at, part.evidence_reference)] : [];
    });
    if (!Object.hasOwn(names, node.key)) return [];
    const planned = node.key === "departure" ? etd : node.key === "arrival" ? eta
      : node.scheduled_at && localDay(node.scheduled_at);
    return node.key === "departure" || node.key === "arrival" || (node.confirmed_at && node.evidence_reference)
      ? [row(node.key as keyof typeof names, planned, node.confirmed_at, node.evidence_reference)] : [];
  });
  return { mode: transport_mode, pol, pod, etd, eta, nodes };
}

type Facts = ReturnType<typeof timelineFacts>;
export function renderTimelineFacts(facts: Facts, language: "en" | "zh") {
  const en = language === "en";
  const route = en ? "Route " : "航线 ";
  return [route + facts.pol + " → " + facts.pod, ...facts.nodes.map(({ key, planned, actual, dayDifference, reference }) => {
    const name = names[key][en ? 1 : 0];
    const deviation = dayDifference === null ? "" : dayDifference === 0 ? (en ? " (on the planned date)" : "（与计划同日）")
      : en ? " (" + Math.abs(dayDifference) + " calendar day" + (Math.abs(dayDifference) === 1 ? "" : "s")
        + (dayDifference > 0 ? " later)" : " earlier)") : "（" + (dayDifference > 0 ? "晚 " : "早 ") + Math.abs(dayDifference) + " 天）";
    const plan = planned ? (en ? (key === "departure" ? "estimated ETD " : key === "arrival" ? "estimated ETA " : "planned ") : (key === "departure" ? "预计离港／起飞 ETD " : key === "arrival" ? "预计到达 ETA " : "计划 ")) + planned : "";
    const record = actual ? (en ? "actual " : "实际 ") + actual + deviation : (en ? "actual date pending confirmation" : "实际日期待确认");
    return name + (en ? ": " : "：") + [plan, record, reference ? (en ? "reference " : "对客凭据 ") + reference : ""].filter(Boolean).join(en ? ", " : "，") + (en ? "." : "。");
  })];
}
