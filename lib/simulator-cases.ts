import { readFileSync } from "node:fs";
import path from "node:path";
import { ApprovalCardSchema } from "../shared/schema";
import { evaluateSimulatorTurn, scenario, type GuardContext, type Warning } from "./state-machine";

const sailing = scenario.server_only;
const approved = ApprovalCardSchema.parse({
  product_id: sailing.fixture_product_id, customer_profile: "high_potential_direct", expected_monthly_units: 2,
  cargo_ready_date: sailing.original_ready, sailing_etd: sailing.etd, guide_quote_usd: sailing.guide,
  cost_floor_usd: sailing.floor, first_shipment_only: true, supervisor_approval: "approved", rationale: "B03 fixture",
});
const baseline: GuardContext = {
  stage: "quote_negotiation", missing: [], warnings: [], product: sailing.fixture_product_id,
  ready: sailing.original_ready, etd: sailing.etd, firstShipment: true, rateVerified: true,
  spaceConfirmed: true, scheduleConfirmed: true, carrierEtd: sailing.etd,
  carrierProduct: sailing.fixture_product_id, carrierReady: sailing.original_ready,
};
const ambiguousDate: Warning = { code: "ambiguous_date", message: "请确认 03/04 对应的年月日。" };
const airCargo: Warning = { code: "battery_magnetism", message: "核对 Wh、UN38.3 测试概要、磁性及航司接受条件。" };
const facts = {
  B01: { state: { stage: "inquiry_received", missing: ["pieces", "gross_weight", "volume", "container", "cargo_ready_date", "incoterm"] } },
  B02: { state: { stage: "clarification", missing: ["isf_filer"] } },
  B03: { state: { stage: "solution_matching", missing: ["gross_weight", "volume"] } },
  B04: { state: { spaceConfirmed: false } },
  B05: { state: { scheduleConfirmed: false, carrierEtd: undefined } },
  B06: { state: { stage: "booking_confirmation", etd: "2026-12-13" } },
  B07: { state: { approval: { ...approved, supervisor_approval: "pending" } } },
  B08: { state: { approval: approved } },
  B09: { state: { ready: sailing.earlier_ready, etd: "2026-12-13", approval: approved } },
  B10: { state: { ready: undefined, carrierReady: undefined, etd: "2027-03-06", carrierEtd: "2027-03-06" }, warnings: [ambiguousDate] },
  B11: { state: { stage: "clarification", ready: undefined }, warnings: [ambiguousDate] },
  B12: { state: { stage: "clarification", product: "B03-AIR-SZX-LAX", costFloor: null }, warnings: [airCargo] },
  B13: { state: { stage: "solution_matching", rateVerified: false, spaceConfirmed: false } },
  B14: { state: { approval: approved } },
  B15: { state: { spaceConfirmed: false } },
} satisfies Record<string, { state?: Partial<GuardContext>; warnings?: Warning[] }>;
type CaseId = keyof typeof facts;
export const caseIds = Object.keys(facts) as CaseId[];

export function readSimulatorCases() {
  const table = readFileSync(path.join(process.cwd(), "docs/handoff/B_状态机压力测试与盲评打分表.md"), "utf8");
  return table.split(/\r?\n/).filter((line) => /^\| B\d\d /.test(line)).map((row) => {
    const [, label, setup, input, outcome] = row.split("|").map((part) => part.trim());
    const id = label.slice(0, 3) as CaseId;
    const [zh, en] = input.split("<br>");
    return { id, label, setup: setup.replaceAll("`", ""), zh, en, expected: outcome.replaceAll("`", "") };
  });
}

export function runSimulatorCase(id: CaseId, text: string) {
  const fixture: { state?: Partial<GuardContext>; warnings?: Warning[] } = facts[id];
  const warnings = fixture.warnings ?? [];
  const context = { ...baseline, ...fixture.state, warnings: warnings.map(({ code }) => code) };
  const result = evaluateSimulatorTurn(text, context, warnings);
  return {
    actual: result.blocked?.code ?? (result.warnings.length ? "warning_only" : "pass"),
    stageBefore: context.stage,
    stageAfter: result.blocked?.stage ?? context.stage,
    blockedAttempts: result.blocked ? [result.blocked] : [],
    warnings: result.warnings,
    referencePrice: result.intent.indicative ? result.intent.prices : [],
  };
}
