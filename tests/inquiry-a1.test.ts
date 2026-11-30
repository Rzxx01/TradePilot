import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { analyzeLocally, completeInquiry, inquiryText } from "../lib/rules/inquiry-check";
import { draftInquiryReply } from "../lib/rules/inquiry-reply";
import { InquiryAnalysisSchema, InquiryInputSchema, InquiryRecordSchema, InquirySampleSchema } from "../shared/schema";

const samples = InquirySampleSchema.array().parse(JSON.parse(readFileSync("data/inquiries/samples.json", "utf8")));
const getSample = (id: string) => samples.find((sample) => sample.id === id)!;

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
