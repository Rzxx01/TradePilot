import assert from "node:assert/strict";
import { test } from "node:test";
import { arrivalDate, customerCopyIssue, deskStrategies, matchingApproval, routePrefill, sourcingText, type FirstShipmentApproval } from "../lib/desk-business";
import { createOrder, inquiryScenes, matchingReviews, sceneTags } from "../lib/fulfillment";
import { analyzeLocally } from "../lib/rules/inquiry-check";
import { checkRisk } from "../lib/rules/risk-check";
import { census851762, Census851762Schema, inquiries, products } from "../lib/seed-data";
import { DemoOrderSchema, type KnowledgeCard, type RouteProduct } from "../shared/schema";

const asOf = "2026-12-02";
const ready = "2026-12-29";
const mail = inquiries.find(({ id }) => id === "savannah-sourcing")!;
const analysis = analyzeLocally(mail);
const savannah: RouteProduct = {
  ...products[0], id: "test-savannah", resource_tier: "external_partner", pod: "USSAV",
  supplier_code: "SUP-ALPHA", valid_until: asOf, carrier_service: "Weekly Service",
};

test("each port gets its own strategy, with same-day external rates and safe sourcing on expiration", () => {
  const commodity = { value: "network switches for Harborline Retail LLC billing@example.com +1 (555) 234-4567 Order #ZZ123 13812345678", evidence_text: "network switches" };
  const strategies = deskStrategies({ ...analysis, commodity }, mail.body, [], asOf);
  assert.deepEqual(strategies.map(({ pod, mode }) => [pod, mode]), [["USLAX", "优势直配模式"], ["USSAV", "外部供应商整合模式"]]);
  assert.equal(strategies[0].mode, "优势直配模式");
  assert.ok(strategies[0].alternatives.some((route) => route.pod === "USLGB"));
  assert.match(strategies[0].customer_reply_en, /14 days/);
  assert.equal(strategies[1].mode, "外部供应商整合模式");
  const request = sourcingText(strategies[1].sourcing_request);
  assert.match(request, /network switches/);
  assert.match(request, /1 × 40HQ/);
  assert.match(request, /9400 kg/);
  assert.doesNotMatch(request, /Harborline|billing|234-4567|ZZ123|13812345678/);
  const accepted = deskStrategies(analysis, mail.body, [savannah], asOf);
  assert.equal(accepted[1].mode, "外部合作资源命中模式");
  assert.doesNotMatch(accepted[1].customer_reply_en, /SUP-ALPHA|2420|approval/i);
  assert.equal(deskStrategies(analysis, mail.body, [savannah], "2026-12-03")[1].mode, "外部供应商整合模式");
});

test("external form prefill normalizes abbreviations and computes calendar-day ETA", () => {
  assert.deepEqual(routePrefill({ mode: "ocean", pol: "盐田", pod: " sav ", unit: "40 HC" }),
    { transport_mode: "ocean", pol: "CNYTN", pod: "USSAV", unit_type: "40HQ", cw: undefined });
  assert.deepEqual(routePrefill({ mode: "air", pol: "Hong Kong", pod: "LA", unit: "+500 kg", cw: "512" }),
    { transport_mode: "air", pol: "HKG", pod: "LAX", unit_type: "+500kg", cw: 512 });
  assert.equal(routePrefill({ mode: "air", pol: ["SZX", "HKG"], pod: "LAX" }), undefined);
  assert.equal(arrivalDate("2026-12-28", 30), "2027-01-27");
  assert.equal(arrivalDate("2028-02-28", 1), "2028-02-29");
  assert.equal(arrivalDate("2026-02-30", 2), "");
});

test("cost-floor copy needs matching first-shipment approval and protects internal fields", () => {
  const strategies = deskStrategies(analysis, `${mail.body}\nCan you match their rate?`, [savannah], asOf);
  const [strategy] = strategies;
  assert.equal(strategy.mode, "成本价维护评估与特批模式");
  assert.ok(strategy.approval_card);
  const pending = { ...strategy.approval_card, inquiryId: "inquiry-1" };
  const approved: FirstShipmentApproval = { ...pending, supervisor_approval: "approved", reference: "ACK-8017" };
  const copy = (body: string, approval: FirstShipmentApproval, inquiry = "inquiry-1", cargoReady = ready) =>
    customerCopyIssue(body, strategies, [savannah], inquiry, cargoReady, [approval]);
  const quote = (rate: number, etd = "2027-01-02") => `CNYTN → USLAX, ETD ${etd}: indicative freight USD ${rate} per 40HQ, subject to confirmation.`;
  assert.equal(copy(strategy.customer_reply_en, pending), "");
  assert.ok(copy(quote(2420), pending));
  assert.ok(copy(quote(2500), pending));
  assert.equal(copy(quote(2420), approved), "");
  assert.ok(copy(quote(2419), approved));
  assert.ok(copy(quote(2420, "2027-01-03"), approved));
  assert.ok(copy(quote(2420).replace("per 40HQ", ""), approved));
  assert.ok(copy(quote(2420).replace("indicative", "for a different sailing on 2027-01-03, indicative"), approved));
  assert.ok(copy(quote(2420), approved, "another-order"));
  assert.ok(copy(quote(2420), approved, "inquiry-1", "2026-12-30"));
  assert.equal(matchingApproval(approved, "inquiry-1", { ...products[0], id: "other-product" }, ready), false);
  for (const leak of ["SUP-ALPHA", "ACK-8017", "internal cost", "已提交主管审批"]) assert.ok(copy(leak, approved));
});

test("confirmed orders snapshot the service and review cards match a later inquiry and the matching exercise", () => {
  const now = "2026-12-02T12:00:00Z";
  const ocean = DemoOrderSchema.parse(createOrder("TP-OCEAN", "i1", products[0], analysis, now));
  const air = DemoOrderSchema.parse(createOrder("TP-AIR", "i2", products.find((route) => route.transport_mode === "air")!, analysis, now));
  assert.deepEqual(ocean.nodes.filter((node) => node.confirmed_at).map(({ key }) => key), ["deal"]);
  assert.equal(ocean.nodes.find(({ key }) => key === "departure")?.scheduled_at, "2027-01-02T00:00:00+08:00");
  assert.ok(ocean.nodes.some(({ key }) => key === "isf"));
  assert.ok(air.nodes.some(({ key }) => key === "screening"));
  assert.ok(!air.nodes.some(({ key }) => key === "isf"));
  const card: KnowledgeCard = { id: "review-1", title: "先确认 ISF 回执", summary: "明确申报方", content: "截关前跟进",
    tags: ocean.review_tags!, source_type: "user_review", official_url: null, zhihu_url: null };
  const old = { ...card, id: "old" };
  const related = analyzeLocally(inquiries.find(({ id }) => id === "west-coast-router")!);
  const unrelated = analyzeLocally(inquiries.find(({ id }) => id === "A1-NEW-02")!);
  assert.deepEqual(matchingReviews([old, card], inquiryScenes(related)).map(({ id }) => id), [card.id, old.id]);
  assert.deepEqual(matchingReviews([card], [sceneTags("ocean", "CNYTN", "USLAX", "851762")]), [card]);
  assert.deepEqual(matchingReviews([card], inquiryScenes(unrelated)), []);
  assert.deepEqual(matchingReviews([card], [sceneTags("air", "SZX", "LAX", "851762")]), []);
});

test("Census shows a pending state for empty data and validates continuity and year-over-year calculations", () => {
  assert.equal(census851762.metadata.status, "api_key_required");
  assert.deepEqual(census851762.months, []);
  const testRows = Array.from({ length: 24 }, (_, index) => ({
    month: `${2024 + Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, "0")}`,
    china_import_usd: index < 12 ? 100 : 120, world_import_usd: index < 12 ? 200 : 220,
    china_yoy_pct: index < 12 ? null : 20, world_yoy_pct: index < 12 ? null : 10,
  }));
  const candidate = { metadata: { ...census851762.metadata, status: "official", retrieved_at: "2026-02-15T00:00:00Z" }, months: testRows };
  assert.equal(Census851762Schema.safeParse(candidate).success, true);
  assert.equal(Census851762Schema.safeParse({ ...candidate, months: testRows.slice(1) }).success, false);
  assert.equal(Census851762Schema.safeParse({ ...candidate, months: testRows.map((row, i) => i === 16 ? { ...row, world_yoy_pct: 50 } : row) }).success, false);
});

test("the abnormal payment example shows original risk clues and human verification actions", () => {
  const risk = checkRisk(inquiries.find(({ id }) => id === "payment-change")!);
  assert.equal(risk.level, "high");
  assert.ok(risk.findings.some(({ evidence_text, verification_action }) => /verify-payment/.test(evidence_text) && /独立登录/.test(verification_action)));
});
