import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { createJiti } from "jiti";
import type { AnalysisResult } from "../lib/desk-draft";
import { analyzeLocally, completeInquiry, groundInquiryDetails, inquiryText } from "../lib/rules/inquiry-check";
import { draftInquiryReply } from "../lib/rules/inquiry-reply";
import { InquiryAnalysisSchema, InquiryInputSchema, InquiryRecordSchema, InquirySampleSchema } from "../shared/schema";

const samples = InquirySampleSchema.array().parse(JSON.parse(readFileSync("data/inquiries/samples.json", "utf8")));
const getSample = (id: string) => samples.find((sample) => sample.id === id)!;
const jiti = createJiti(import.meta.url, {
  tsconfigPaths: true,
  alias: { "server-only": createRequire(import.meta.url).resolve("server-only") },
});
const { POST: analyze } = await jiti.import<typeof import("../app/api/analyze/route")>("../app/api/analyze/route");

test("all 15 formal samples produce grounded evidence and matching draft questions", () => {
  assert.equal(new Set(samples.map(({ id }) => id)).size, 15);
  for (const sample of samples) {
    const analysis = InquiryAnalysisSchema.parse(analyzeLocally(sample));
    const source = inquiryText(sample);
    const draft = draftInquiryReply(analysis);
    for (const value of Object.values(analysis)) {
      if (value && typeof value === "object" && "evidence_text" in value) {
        assert.ok(source.includes(value.evidence_text), sample.id + ": field evidence");
      }
    }
    for (const warning of analysis.warnings) {
      assert.ok(!warning.evidence_text || source.includes(warning.evidence_text), sample.id + ": warning evidence");
    }
    assert.equal(draft.en.split("\n- ").length, draft.zh.split("\n- ").length, sample.id);
    assert.match(draft.en, /rate, .*space are subject to confirmation/);
    assert.match(draft.zh, /价格、.*舱位均以进一步确认为准/);
  }
});

test("A1 preserves air/sea conflict, alternative airports and evidence for the quoted totals", () => {
  const conflict = analyzeLocally(getSample("A1-US-11"));
  assert.equal(conflict.transport_mode, null);
  assert.equal(conflict.pol?.value, "PVG");
  assert.deepEqual(conflict.pod?.value, ["DFW"]);
  assert.equal(conflict.urgency?.value, "Saturday flight");
  assert.equal(conflict.dimensions, null);
  assert.equal(conflict.gross_weight, null);
  assert.ok(conflict.warnings.some(({ code }) => code === "transport_conflict"));
  assert.match(draftInquiryReply(conflict).en, /both ocean freight and a flight/);

  const atlanta = analyzeLocally(getSample("A1-NEW-01"));
  assert.deepEqual(atlanta.pod?.value, ["ATL"]);
  assert.equal(atlanta.pieces?.value, 2);
  assert.equal(atlanta.gross_weight?.value.amount, 290);
  assert.equal(atlanta.volume?.value.amount, 6.01);
  assert.match(atlanta.warnings.find(({ code }) => code === "origin_options")?.evidence_text ?? "", /SZX or CAN/);
  const draft = draftInquiryReply(atlanta);
  assert.match(draft.en, /origin airports separately/);
  assert.doesNotMatch(draft.en, /What is the total gross weight/);
});

test("A1 does not promote per-package figures to totals and asks for updated Savannah details", () => {
  const byPackage = analyzeLocally(getSample("A1-US-06"));
  assert.equal(byPackage.gross_weight, null);
  assert.equal(byPackage.volume, null);
  assert.equal(byPackage.chargeable_weight_kg, null);

  const savannah = getSample("A1-NEW-03");
  const analysis = analyzeLocally({ ...savannah, body: savannah.body.replaceAll("2026", "2000") });
  assert.deepEqual(analysis.container?.value, { quantity: 1, unit_type: "40HQ" });
  assert.ok(analysis.warnings.some(({ code }) => code === "past_schedule"));
  assert.ok(analysis.warnings.some(({ code }) => code === "packing_confirmation"));
  const reply = draftInquiryReply(analysis);
  assert.match(reply.en, /updated cargo-ready date/);
  assert.match(reply.en, /verify the package count, total gross weight and total volume/);
  assert.doesNotMatch(reply.en, /20 kg|20 CBM|August 22/);
});

test("per-pallet weight stays separate from the shipment total in local and model results", () => {
  const input = {
    body: "Air freight from SZX to LAX for 5 pallets. The shipment is 20 kg per pallet and 100 kg in total. The total volume is 0.05 CBM.",
  };
  const local = analyzeLocally(input);
  const model = completeInquiry(input, {
    ...local,
    gross_weight: { value: { amount: 20, unit: "kg" }, evidence_text: "20 kg" },
    chargeable_weight_kg: { value: 20, evidence_text: "20 kg" },
  });
  for (const analysis of [local, model]) {
    assert.deepEqual(analysis.gross_weight, { value: { amount: 100, unit: "kg" }, evidence_text: "100 kg" });
    assert.equal(analysis.chargeable_weight_kg?.value, 100);
    assert.ok(input.body.includes(analysis.chargeable_weight_kg!.evidence_text));
  }

  const paired = analyzeLocally(getSample("A1-US-07"));
  assert.equal(paired.gross_weight?.value.amount, 11288);
  assert.equal(paired.volume?.value.amount, 86.93);
});

test("transit airports stay distinct from alternative departure airports", () => {
  const input = { subject: "Air freight via HKG", body: "Air freight quote to LAX from SZX via HKG." };
  const local = analyzeLocally(input);
  const model = completeInquiry(input, { ...local, pol: { value: "HKG", evidence_text: "HKG" } });
  for (const analysis of [local, model]) {
    assert.deepEqual(analysis.pol, { value: "SZX", evidence_text: "SZX" });
    assert.ok(!analysis.warnings.some(({ code }) => code === "origin_options"));
  }

  const alternative = analyzeLocally({ body: "Air freight from SZX or CAN via HKG to ATL." });
  assert.deepEqual(alternative.warnings.find(({ code }) => code === "origin_options")?.evidence_text, "SZX or CAN");
});

test("readiness text retains pickup dates and asks for a full date in both drafts", () => {
  const input = { body: "Ocean freight from Yantian to Los Angeles in 1x20GP. The shipment will be ready for pickup on 05/06." };
  const analysis = analyzeLocally(input);
  const ready = { value: "05/06", evidence_text: "ready for pickup on 05/06" };
  assert.deepEqual(analysis.cargo_ready_date, ready);
  assert.deepEqual(completeInquiry(input, { ...analysis, cargo_ready_date: null }).cargo_ready_date, ready);
  const warning = analysis.warnings.find(({ code }) => code === "ambiguous_date");
  assert.equal(warning?.evidence_text, ready.evidence_text);
  const draft = draftInquiryReply(analysis);
  assert.match(draft.en, /05\/06.*May 6 or June 5.*YYYY-MM-DD/);
  assert.match(draft.zh, /05\/06.*5 月 6 日.*6 月 5 日.*YYYY-MM-DD/);
});

test("approximate cargo-ready periods retain evidence and are quoted in the follow-up", () => {
  for (const [clause, date] of [
    ["ready mid-January", "mid-January"], ["ready in early July", "early July"],
    ["ready late September 2027", "late September 2027"], ["cargo ready next week", "next week"],
  ]) {
    const analysis = analyzeLocally({ body: "The shipment will be " + clause + "." });
    assert.deepEqual(analysis.cargo_ready_date, { value: date, evidence_text: clause });
    assert.equal(analysis.warnings.find(({ code }) => code === "ambiguous_date")?.evidence_text, clause);
    assert.ok(draftInquiryReply(analysis).en.includes("“" + date + "”"));
    assert.ok(draftInquiryReply(analysis).zh.includes("“" + date + "”"));
  }
  assert.equal(analyzeLocally(getSample("A1-US-03")).cargo_ready_date?.value, "early July");
});

test("air freight sums carton groups with their own dimensions and evidence", () => {
  const sizes = "The packing list shows 4 cartons at 20 x 16 x 12 inches each and 2 cartons at 30 x 22 x 18 inches each.";
  const input = { body: "Air freight from HKG to JFK. 6 cartons, total gross weight 110 lb. " + sizes + " Cargo ready 2027-01-15." };
  const local = InquiryAnalysisSchema.parse(analyzeLocally(input));
  const model = completeInquiry(input, {
    ...local, dimensions: { value: { length: 20, width: 16, height: 12, unit: "in" }, evidence_text: "20 x 16 x 12 inches" },
    chargeable_weight_kg: { value: 62.93, evidence_text: "20 x 16 x 12 inches" },
  });
  for (const analysis of [local, model]) {
    assert.deepEqual(analysis.pieces, { value: 6, evidence_text: "6 cartons" });
    assert.deepEqual(analysis.dimension_groups, [
      { value: { pieces: 4, length: 20, width: 16, height: 12, unit: "in" }, evidence_text: "4 cartons at 20 x 16 x 12 inches each" },
      { value: { pieces: 2, length: 30, width: 22, height: 18, unit: "in" }, evidence_text: "2 cartons at 30 x 22 x 18 inches each" },
    ]);
    assert.equal(analysis.dimensions, null);
    assert.equal(analysis.chargeable_weight_kg?.value, 106.85);
    assert.ok(input.body.includes(analysis.chargeable_weight_kg!.evidence_text));
    assert.ok(analysis.dimension_groups!.every(({ evidence_text }) => analysis.chargeable_weight_kg!.evidence_text.includes(evidence_text)));
    assert.ok(!analysis.warnings.some(({ code }) => code === "ambiguous_date"));
    assert.ok(!analysis.missing_fields.includes("单件尺寸及单位"));
    assert.match(draftInquiryReply(analysis).en, /package dimensions in inches/);
  }
  const groupOnly = analyzeLocally({ body: input.body.replace("6 cartons, total", "Total") });
  assert.equal(groupOnly.pieces?.value, 6);
  assert.equal(groupOnly.chargeable_weight_kg?.value, 106.85);

  const mismatch = analyzeLocally({ body: input.body.replace("6 cartons", "7 cartons") });
  assert.equal(mismatch.pieces?.value, 7);
  assert.equal(mismatch.dimension_groups?.length, 2);
  assert.equal(mismatch.chargeable_weight_kg, null);
  assert.ok(mismatch.missing_fields.includes("单件尺寸及单位"));

  const missingUnit = analyzeLocally({ body: input.body.replace("12 inches each", "12 each") });
  assert.equal(missingUnit.chargeable_weight_kg, null);
  assert.ok(missingUnit.missing_fields.includes("单件尺寸及单位"));
});

test("known locations and an uncounted container do not imply a confirmed equipment quantity", () => {
  const ocean = analyzeLocally({ body: "From HKG to Seattle, please quote by sea." });
  assert.equal(ocean.transport_mode?.value, "ocean");
  assert.deepEqual(ocean.pod?.value, ["USSEA"]);
  assert.equal(analyzeLocally({ body: "Ocean freight from Nansha to Miami." }).pol?.value, "CNNSA");
  assert.deepEqual(analyzeLocally({ body: "Air freight from SZX to Miami International Airport." }).pod?.value, ["MIA"]);

  const headsets = analyzeLocally(getSample("A1-US-03"));
  assert.equal(headsets.container, null);
  assert.equal(headsets.additional_requirements?.evidence_text, "20GP");
  assert.match(draftInquiryReply(headsets).en, /How many 20GP containers/);
  assert.doesNotMatch(draftInquiryReply(headsets).en, /40HQ/);
});

test("reply policy keeps B's contract compatible and limits model priority to question ordering", () => {
  const input = { body: "Air freight from SZX to LAX. The device supports Bluetooth." };
  assert.ok(InquiryInputSchema.safeParse(input).success);
  assert.ok(InquiryRecordSchema.safeParse({
    ...input, id: "a1-check", status: "new", created_at: "2026-11-29T12:00:00+08:00",
  }).success);
  const analysis = analyzeLocally(input);
  const shipment = draftInquiryReply(analysis, "shipment");
  const compliance = draftInquiryReply(analysis, "compliance");
  for (const lang of ["en", "zh"] as const) {
    assert.deepEqual(shipment[lang].split("\n").sort(), compliance[lang].split("\n").sort());
  }
  assert.ok(compliance.en.indexOf("FCC ID") < compliance.en.indexOf("total gross weight"));
});

// Reconstructed from A's documented excerpts. No original correspondence is stored here.
const dubaiInquiry = "Please quote air-freight / courier from China to Dubai.\r\nCollection Address:\r\nKUNSHAN CITY\r\nNON STACKABLE";
const moldsInquiry = "Commodity : Molds\nWeight : 200 kg\nTerm:EXW\nPick up address:\n160 cm x100cm x100 cm\ncargo stackable\nAOD: Cai\nT.T / ROUTING VESSEL";

async function postInquiry(text: string): Promise<AnalysisResult> {
  const response = await analyze(new Request("https://tradepilot.test/api/analyze", {
    method: "POST", body: JSON.stringify({ text }),
  }));
  assert.equal(response.status, 200);
  return response.json();
}

test("M4 air or courier inquiry retains the collection point, destination city and stack restriction", async (t) => {
  process.env.OPENAI_API_KEY = "";
  const fetch = t.mock.method(globalThis, "fetch");
  const { mode, analysis, draft } = await postInquiry(dubaiInquiry);
  assert.equal(mode, "demo");
  assert.equal(fetch.mock.callCount(), 0);
  assert.deepEqual(analysis.pickup_location, { value: "KUNSHAN CITY", evidence_text: "Collection Address:\r\nKUNSHAN CITY" });
  assert.deepEqual(analysis.destination_location, { value: "Dubai", evidence_text: "from China to Dubai" });
  assert.deepEqual(analysis.stackable, { value: false, evidence_text: "NON STACKABLE" });
  assert.deepEqual(analysis.service_options, { value: ["air", "courier"], evidence_text: "air-freight / courier" });
  assert.equal(analysis.pol, null);
  assert.equal(analysis.pod, null);
  assert.match(draft.en, /air freight, courier service, or both/);
  assert.match(draft.en, /arrival airport in Dubai/);
  assert.match(draft.zh, /Dubai 是否有指定的到达机场/);
  assert.match(draft.en, /If you'd like door delivery by courier/);
  assert.doesNotMatch(draft.en, /full pickup address|whether the cargo can be stacked/);
});

test("M4 molds inquiry asks about EXW pickup and the meaning of Cai while retaining dimensions and quote requests", async () => {
  process.env.OPENAI_API_KEY = "";
  for (const size of ["160 cm x100cm x100 cm", "160 x 100 x 100 cm", "1.6 m × 1000 mm * 100 cm"]) {
    const { analysis, draft } = await postInquiry(moldsInquiry.replace("160 cm x100cm x100 cm", size));
    assert.deepEqual(analysis.dimensions, { value: { length: 160, width: 100, height: 100, unit: "cm" }, evidence_text: size });
    assert.equal(analysis.commodity?.value, "Molds");
    assert.deepEqual(analysis.gross_weight?.value, { amount: 200, unit: "kg" });
    assert.equal(analysis.incoterm?.value, "EXW");
    assert.equal(analysis.pickup_location, null);
    assert.equal(analysis.stackable?.value, true);
    assert.deepEqual(analysis.destination_location, { value: "Cai", evidence_text: "AOD: Cai" });
    assert.deepEqual(analysis.quote_requests, { value: ["transit_time", "routing", "vessel"], evidence_text: "T.T / ROUTING VESSEL" });
    for (const key of ["transport_mode", "pod", "pieces", "volume", "chargeable_weight_kg"] as const) {
      assert.equal(analysis[key], null, key);
    }
    assert.match(draft.en, /estimated transit time, routing, vessel details/);
    assert.match(draft.en, /full EXW pickup address/);
    assert.match(draft.en, /How many packages does the stated size apply to/);
    assert.match(draft.zh, /EXW 的完整提货地址/);
    assert.match(draft.zh, /核实“Cai”的具体目的地/);
    assert.doesNotMatch(draft.en, /What container type|total gross weight|total shipment volume|Which Incoterm/);
    assert.doesNotMatch(draft.zh, /确认所需箱型|请提供含包装的总毛重|请提供整票货物的总体积|请确认贸易条款/);
  }
});

test("M4 keeps size uncertainty, conflicting stacking and explicit LCL out of automatic FCL follow-up", () => {
  const body = "Air freight from SZX to DXB. 2 crates. Weight: 200 kg. 1 m x 1000 mm x 40 inches.";
  const known = analyzeLocally({ body });
  assert.equal(known.volume?.value.amount, 2.032);
  assert.equal(known.chargeable_weight_kg?.value, 338.67);
  const unknown = analyzeLocally({ body: body.replace("1 m x 1000 mm x 40 inches", "160 cm x 100 x 1 m") });
  assert.equal(unknown.dimensions, null);
  assert.equal(unknown.chargeable_weight_kg, null);
  assert.ok(unknown.missing_fields.includes("单件尺寸及单位"));
  const lcl = analyzeLocally({ body: "Quote LCL freight from Shanghai to Seattle. Cargo stackable.\nNON-STACKABLE." });
  assert.equal(lcl.ocean_load?.value, "lcl");
  assert.equal(lcl.stackable, null);
  assert.ok(lcl.missing_fields.includes("堆叠属性"));
  assert.ok(lcl.missing_fields.includes("单件尺寸及单位"));
  assert.ok(!lcl.missing_fields.includes("箱型与箱量"));
});

test("EXW city routes preserve bilingual packing details and ask for the missing street address and mode", () => {
  const cases = [
    {
      body: "**航线 / 条款：** EXW 宁波 → 斯德哥尔摩\n**揽收地址：** 宁波工业园（详细门牌略）\n- 品名：展示架\n- 件数：5 箱\n- 毛重：160 kg\n- 体积：0.45 CBM（单件 60×50×30 cm）",
      pickup: "宁波工业园（详细门牌略）", destination: "斯德哥尔摩", commodity: "展示架", pieces: 5, volume: 0.45,
    },
    {
      body: "EXW Shenzhen → Tallinn (TLL), Estonia.\nPickup: industrial park in Shenzhen (detailed address omitted).\nCommodity: floor lamps; 1 colli / 120 kg; 80×60×40 cm.",
      pickup: "industrial park in Shenzhen (detailed address omitted).", destination: "Tallinn (TLL), Estonia",
      commodity: "floor lamps", pieces: 1, volume: 0.192,
    },
  ];
  for (const sample of cases) {
    const analysis = analyzeLocally(sample);
    assert.equal(analysis.pickup_location?.value, sample.pickup);
    assert.equal(analysis.destination_location?.value, sample.destination);
    assert.equal(analysis.commodity?.value, sample.commodity);
    assert.equal(analysis.pieces?.value, sample.pieces);
    assert.equal(analysis.volume?.value.amount, sample.volume);
    assert.ok(analysis.dimensions);
    assert.equal(analysis.pol, null);
    assert.equal(analysis.pod, null);
    assert.equal(analysis.chargeable_weight_kg, null);
    assert.deepEqual(analysis.missing_fields, ["运输方式", "明确的货好日", "提货地址"]);
    const draft = draftInquiryReply(analysis);
    assert.match(draft.en, /full street address and postcode/);
    assert.match(draft.zh, /详细门牌及邮编/);
    assert.doesNotMatch(draft.en, /port or airport|total gross weight|shipment volume|Which Incoterm/);
  }
});

test("door-to-door air parses place labels and a package multiplier with plural cm", async () => {
  process.env.OPENAI_API_KEY = "";
  const body = [
    "Transport mode: Door to door GEN air shipment",
    "Pick up place:", "[BUILDING REDACTED]", "Shenzhen Industrial Park",
    "Delivery place:", "", "Warehouse [REDACTED]", "Tallinn, Estonia",
    "Commodity: Lamp shades", "Cargo: 5 X 50*50*30 cms. / total 150 kgs.",
  ].join("\n");
  const { analysis, draft } = await postInquiry(body);
  assert.equal(analysis.pickup_location?.value, "Shenzhen Industrial Park");
  assert.ok(body.includes(analysis.pickup_location!.evidence_text));
  assert.equal(analysis.destination_location?.value, "Warehouse [REDACTED], Tallinn, Estonia");
  assert.ok(body.includes(analysis.destination_location!.evidence_text));
  assert.deepEqual(analysis.pieces, { value: 5, evidence_text: "5 X" });
  assert.deepEqual(analysis.dimensions?.value, { length: 50, width: 50, height: 30, unit: "cm" });
  assert.equal(analysis.volume?.value.amount, 0.375);
  assert.equal(analysis.chargeable_weight_kg?.value, 150);
  assert.match(draft.en, /full delivery address/);
  assert.doesNotMatch(draft.en, /How many cartons|length, width, and height|port or airport/);
});

test("a delimited packing list flags a mode conflict and keeps its gross weight separate from the net weight", async () => {
  process.env.OPENAI_API_KEY = "";
  const seaLine = "Shipping route: Ningbo to Rotterdam by sea freight.";
  const notice = "Standard conditions apply to cargo in transit.";
  const body = [
    "Dear Team, please quote air-freight / courier from China to Rotterdam.",
    "NON STACKABLE", "Collection Address:", "", "[COMPANY REDACTED]", "Ningbo Industrial Park",
    "", "Important Notice:", notice, "", "--- Packing List (extract) ---",
    "4 cartons / 1 pallet; Carton size 41.5×35×68 cm.",
    "Total: NW 80 kg, GW 96 kg, 0.85 CBM.", seaLine,
  ].join("\n");
  const { analysis, draft } = await postInquiry(body);
  assert.equal(analysis.transport_mode, null);
  const conflict = analysis.warnings.find(({ code }) => code === "transport_conflict");
  assert.match(conflict?.evidence_text ?? "", /air-freight \/ courier[\s\S]*by sea freight/);
  assert.deepEqual(analysis.service_options?.value, ["air", "courier"]);
  assert.equal(analysis.quote_requests, null);
  assert.equal(analysis.pickup_location?.value, "Ningbo Industrial Park");
  assert.deepEqual(analysis.gross_weight, { value: { amount: 96, unit: "kg" }, evidence_text: "GW 96 kg" });
  assert.equal(analysis.volume?.value.amount, 0.85);
  assert.equal(analysis.chargeable_weight_kg, null);
  assert.match(draft.en, /while the packing list mentions sea freight/);
  assert.doesNotMatch(draft.en, /What is the total gross weight|estimated transit time/);
  const grounded = groundInquiryDetails({ body }, {
    service_options: { value: ["ocean"], evidence_text: seaLine },
    quote_requests: { value: ["transit_time"], evidence_text: notice },
  });
  assert.equal(grounded.service_options, null);
  assert.equal(grounded.quote_requests, null);
  assert.equal(analyzeLocally({ body: "NW 80 kg" }).gross_weight, null);
});

test("M4 DeepSeek supplements grounded details and keeps deterministic facts and draft guardrails", async (t) => {
  process.env.OPENAI_API_KEY = "fixture-deepseek-key";
  process.env.OPENAI_BASE_URL = "https://api.deepseek.com";
  process.env.OPENAI_MODEL = "";
  const pickup = "Please pick the crates up from our facility in Suzhou";
  const text = "From: fixture@example.test\n\n" + dubaiInquiry.replace("Collection Address:\r\nKUNSHAN CITY", pickup);
  const fetch = t.mock.method(globalThis, "fetch", async (url: string, request: RequestInit) => {
    assert.equal(url, "https://api.deepseek.com/chat/completions");
    const payload = JSON.parse(String(request.body));
    assert.equal(payload.model, "deepseek-flash");
    assert.deepEqual(payload.response_format, { type: "json_object" });
    assert.deepEqual(payload.thinking, { type: "disabled" });
    assert.doesNotMatch(payload.messages[1].content, /fixture@example[.]test/);
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({
      pickup_location: { value: "Suzhou", evidence_text: pickup },
      destination_location: { value: "Cairo", evidence_text: "from China to Dubai" },
      stackable: { value: true, evidence_text: "STACKABLE" },
      service_options: { value: ["ocean"], evidence_text: "air-freight / courier" },
    }) } }] });
  });
  const { mode, analysis, draft } = await postInquiry(text);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(mode, "live");
  assert.deepEqual(analysis.pickup_location, { value: "Suzhou", evidence_text: pickup });
  assert.equal(analysis.destination_location?.value, "Dubai");
  assert.equal(analysis.stackable?.value, false);
  assert.deepEqual(analysis.service_options?.value, ["air", "courier"]);
  assert.match(draft.en, /space are subject to confirmation/);
});

test("M4 model timeout, invalid output and ungrounded candidates return the same local drafts", async (t) => {
  process.env.OPENAI_API_KEY = "";
  const local = await postInquiry(moldsInquiry);
  process.env.OPENAI_API_KEY = "fixture-deepseek-key";
  const timeout = t.mock.method(AbortSignal, "timeout", (milliseconds: number) => {
    assert.equal(milliseconds, 12_000);
    return AbortSignal.abort(new DOMException("fixture timeout", "TimeoutError"));
  });
  const fetch = t.mock.method(globalThis, "fetch", async (_url: string, request: RequestInit) => {
    request.signal?.throwIfAborted();
    throw new Error("Expected the signal to time out");
  });
  assert.deepEqual(await postInquiry(moldsInquiry), local);
  assert.equal(fetch.mock.callCount(), 1);
  timeout.mock.restore();
  for (const modelOutput of [" ", '{"stackable":true}', '{"destination_location":{"value":"CAI","evidence_text":"AOD: Cai"}}']) {
    fetch.mock.mockImplementation(async () => Response.json({ choices: [{ message: { content: modelOutput } }] }));
    assert.deepEqual(await postInquiry(moldsInquiry), local);
  }
});

test("M4 insights cannot turn a general quote request into cargo figures", async (t) => {
  const text = "Please quote air freight from SZX to DXB.";
  process.env.OPENAI_API_KEY = "";
  const local = await postInquiry(text);
  t.mock.method(globalThis, "fetch", async () => Response.json({ choices: [{ message: { content: JSON.stringify({
    gross_weight: { value: { amount: 999, unit: "kg" }, evidence_text: text },
    draft_en: "Thank you for asking about the 999 kg shipment.",
    draft_zh: "感谢咨询这票 999 kg 的货物。",
    ai_insights: {
      score: 20, dimensions: { completeness: 5, timing: 5, intent: 5, compliance: 5 },
      profile_label: "询价", strategy_tip: "补齐箱规", customer_questions: [],
    },
  }) } }] }));
  process.env.OPENAI_API_KEY = "fixture-deepseek-key";
  const live = await postInquiry(text);
  assert.equal(live.mode, "live");
  assert.equal(live.analysis.gross_weight, null);
  assert.equal(live.analysis.chargeable_weight_kg, null);
  assert.deepEqual(live.draft, local.draft);
});

test("M4 rejects upstream JSON above the byte limit even with multibyte text", async (t) => {
  process.env.OPENAI_API_KEY = "";
  const local = await postInquiry(moldsInquiry);
  t.mock.method(globalThis, "fetch", async () => Response.json({
    padding: "货".repeat(90_000),
    choices: [{ message: { content: '{"reply_priority":"shipment"}' } }],
  }));
  process.env.OPENAI_API_KEY = "fixture-deepseek-key";
  assert.deepEqual(await postInquiry(moldsInquiry), local);
});
