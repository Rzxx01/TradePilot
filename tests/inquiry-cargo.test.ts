import assert from "node:assert/strict";
import test from "node:test";
import { analyzeLocally, completeInquiry } from "../lib/rules/inquiry-check";
import { draftInquiryReply } from "../lib/rules/inquiry-reply";

test("A-01 retains an explicit wireless denial without FCC follow-up", () => {
  const denial = "The adapters do not have wireless functions.";
  const input = {
    subject: "Air freight from SZX to LAX",
    body: `Six packages: 6 cartons, 96 lb gross, 24 × 18 × 16 in each. ${denial}`,
  };
  const analysis = analyzeLocally(input);
  assert.equal(analysis.special_cargo?.evidence_text, denial);
  assert.equal(analysis.chargeable_weight_kg?.value, 113.27);
  assert.ok(!analysis.warnings.some(({ code }) => code === "fcc"));
  const draft = draftInquiryReply(analysis);
  assert.doesNotMatch(draft.en, /FCC|wireless/i);
  assert.doesNotMatch(draft.zh, /FCC|无线/);
  assert.match(draft.en, /contain batteries, magnets/);
  assert.ok(!analyzeLocally({ ...input, body: `${input.body}\nDo we need any FCC paperwork?` })
    .warnings.some(({ code }) => code === "fcc"));
});

test("A-02 retains separate battery and permanent magnet evidence and generates both follow-ups", () => {
  const battery = "The controllers contain built-in lithium-ion batteries.";
  const magnetism = "Each unit has a permanent magnet and supports Bluetooth.";
  const input = { subject: "Air freight from SZX to LAX", body: `${battery}\r\n${magnetism}` };
  const local = analyzeLocally(input);
  const analysis = completeInquiry(input, { ...local, special_cargo: { value: battery, evidence_text: battery } });
  assert.equal(analysis.special_cargo?.evidence_text, input.body);
  assert.match(analysis.special_cargo?.value ?? "", /permanent magnet/);
  assert.equal(analysis.warnings.find(({ code }) => code === "fcc")?.evidence_text, magnetism);
  const draft = draftInquiryReply(analysis);
  assert.match(draft.en, /UN38\.3/);
  assert.match(draft.en, /magnetic field strength.+magnetic inspection report/);
  assert.match(draft.zh, /磁场强度.+磁检报告/);
});

test("negative cargo statements survive alongside separately confirmed properties", () => {
  const analysis = analyzeLocally({
    subject: "Air freight from SZX to LAX for wireless components",
    body: "No wireless modules or batteries, but each unit has a permanent magnet.",
  });
  const draft = draftInquiryReply(analysis);
  assert.doesNotMatch(draft.en, /FCC|UN38\.3/);
  assert.match(draft.en, /magnetic field strength/);

  const nonMagnetic = draftInquiryReply(analyzeLocally({
    subject: "Air freight from SZX to LAX",
    body: "No batteries or magnets. It supports Bluetooth.",
  }));
  assert.match(nonMagnetic.en, /FCC ID/);
  assert.doesNotMatch(nonMagnetic.en, /UN38\.3|magnetic inspection report/);
});

test("a sea inquiry retains both destinations and the ambiguous ready date", () => {
  const analysis = analyzeLocally({
    body: "Ocean freight from Yantian to Long Beach and Savannah, 2x40HC. Cargo ready 03/04. No batteries or magnets.",
  });
  assert.deepEqual(analysis.pod?.value, ["USLGB", "USSAV"]);
  assert.deepEqual(analysis.container?.value, { quantity: 2, unit_type: "40HQ" });
  assert.equal(analysis.cargo_ready_date?.evidence_text, "Cargo ready 03/04");
  assert.match(draftInquiryReply(analysis).en, /03\/04.+YYYY-MM-DD/);
});
