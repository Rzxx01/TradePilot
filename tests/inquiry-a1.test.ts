import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { analyzeLocally, inquiryText } from "../lib/rules/inquiry-check";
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
