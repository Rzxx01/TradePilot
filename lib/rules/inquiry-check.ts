import type { InquiryAnalysis, InquiryInput } from "../../shared/schema";
import { cargoMentions } from "./inquiry-cargo";
import type { InquiryMissingField } from "./inquiry-reply";

const oceanOrigins = [
  ["CNYTN", /\b(?:CNYTN|Yantian|Shenzhen)\b/i],
  ["CNSHA", /\b(?:CNSHA|Shanghai)\b/i],
  ["CNNGB", /\b(?:CNNGB|Ningbo)\b/i],
  ["CNTAO", /\b(?:CNTAO|Qingdao)\b/i],
  ["HKHKG", /\b(?:HKHKG|Hong Kong)\b/i],
  ["CNFOS", /\b(?:CNFOS|Foshan)\b/i],
  ["CNNSA", /\b(?:CNNSA|Nansha)\b/i],
] as const;
const oceanDestinations = [
  ["USLAX", /\b(?:USLAX|Los Angeles|LA)\b(?!\s+Airport)/gi],
  ["USLGB", /\b(?:USLGB|Long Beach)\b|\bLB\b/g],
  ["USSAV", /\b(?:USSAV|Savannah)\b/gi],
  ["USNYC", /\b(?:USNYC|New York)\b/gi],
  ["USHOU", /\b(?:USHOU|Houston)\b/gi],
  ["USSEA", /\b(?:USSEA|Seattle)\b/gi],
  ["USMIA", /\b(?:USMIA|Miami)\b(?!\s+(?:International )?Airport)/gi],
] as const;
const airOrigins = [
  ["SZX", /\b(?:SZX|Shenzhen(?: Bao['’]?an)?(?: Airport)?)\b/i],
  ["HKG", /\b(?:HKG|Hong Kong(?: Airport)?)\b/i],
  ["PVG", /\b(?:PVG|Shanghai Pudong(?: Airport)?)\b/i],
  ["CAN", /\b(?:Guangzhou(?: Baiyun)?(?: Airport)?)\b|\bCAN\b/],
] as const;
const airDestinations = [
  ["LAX", /\b(?:LAX|Los Angeles(?: International)? Airport|Los Angeles)\b/gi],
  ["ATL", /\b(?:ATL|Atlanta)\b/gi],
  ["DFW", /\b(?:DFW|Dallas\s*[/–-]\s*Fort Worth|Dallas Fort Worth)\b/gi],
  ["MIA", /\b(?:MIA|Miami(?: International)?(?: Airport)?)\b/gi],
  ["JFK", /\b(?:JFK|John F\.? Kennedy(?: Airport)?)\b/gi],
  ["ORD", /\b(?:ORD|Chicago O['’]Hare)\b/gi],
  ["SFO", /\b(?:SFO|San Francisco(?: International)? Airport)\b/gi],
] as const;
const countWords = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const countPattern = ["[1-9]\\d{0,2}(?:,\\d{3})+", "[1-9]\\d*", ...countWords.slice(1)].join("|");
const toNumber = (raw: string) => Number(raw.replaceAll(",", ""));
const toCount = (raw: string) => countWords.indexOf(raw.toLowerCase()) > 0 ? countWords.indexOf(raw.toLowerCase()) : toNumber(raw);
const todayInChina = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" });
const airRequest = /\b(?:air\s*(?:freight|quote|cargo|shipment)|by air|(?:(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+)?flight)\b/i;
const oceanRequest = /\b(?:ocean\s+(?:freight|FCL|LCL)|sea\s*(?:freight|quote|shipment)|by sea|FCL|LCL|vessel)\b/i;
const packageMeasure = /\bper[- ](?:package|carton|pallet|piece)\b/i;
const weightPattern = /\b(\d[\d,]*(?:\.\d+)?)\s*(kg(?:s)?|kilograms?|lb(?:s)?|pounds?)\b/gi;
const volumePattern = /\b(\d[\d,]*(?:\.\d+)?)\s*(cbm|m[³3]|cft|cu\.?\s*ft\.?|ft[³3])(?=\s|[.,;)]|$)/gi;
const evidence = <T>(value: T, evidence_text: string) => ({ value, evidence_text });
const fromMatch = <T>(match: RegExpMatchArray | null, value: (match: RegExpMatchArray) => T) =>
  match ? evidence(value(match), match[0]) : null;
const textEvidence = (match: RegExpMatchArray | null) => fromMatch(match, (m) => m[1] ?? m[0]);

type Terminals = readonly (readonly [string, RegExp])[];

function origin(text: string, terminals: Terminals) {
  const matches = terminals.flatMap(([code, expression]) => {
    const match = text.match(expression);
    return match ? [{ code, match }] : [];
  }).sort((a, b) => (a.match.index ?? 0) - (b.match.index ?? 0));
  return matches[0] ? evidence(matches[0].code, matches[0].match[0]) : null;
}

function destinations(text: string, terminals: Terminals) {
  const matches = terminals.flatMap(([code, expression]) => {
    return [...text.matchAll(expression)]
      .filter((match) => match[0] !== "LB" || !/\d\s*$/.test(text.slice(0, match.index)))
      .map((match) => ({ code, start: match.index, end: match.index + match[0].length }));
  }).sort((a, b) => a.start - b.start);
  const distinct = matches.filter((match, index) => matches.findIndex(({ code }) => code === match.code) === index);
  return distinct.length ? evidence(distinct.map(({ code }) => code), text.slice(distinct[0].start, distinct.at(-1)?.end)) : null;
}

function transportConflict(body: string) {
  const declared = body.match(/\b(?:marked|listed|labell?ed|classified)\s+as\s+((?:ocean(?:\s+FCL)?|sea\s+freight|FCL|LCL)|air(?:\s*freight)?)\b/i);
  if (!declared) return null;
  const opposite = /^air/i.test(declared[1]) ? body.match(oceanRequest) : body.match(airRequest);
  if (!opposite) return null;
  const start = Math.min(declared.index!, opposite.index!);
  const end = Math.max(declared.index! + declared[0].length, opposite.index! + opposite[0].length);
  return body.slice(start, end);
}

function quotedAirOrigins(text: string) {
  let first: InquiryAnalysis["pol"] = null;
  const phrases = text.matchAll(/\bfrom[ \t]+([^;\r\n.!?]{1,110}?)(?=[ \t]+(?:to|via|through|connecting|with a (?:connection|stopover))\b|[;\r\n.!?]|$)/gi);
  for (const [, phrase] of phrases) {
    const options = phrase.split(/\s+(?:or|and)\s+|[/,]/i).flatMap((item) => {
      const name = item.trim();
      const match = origin(name, airOrigins);
      return match && name.startsWith(match.evidence_text) ? [match] : [];
    });
    const codes = [...new Set(options.map(({ value }) => value))];
    first ??= options[0] ?? null;
    if (codes.length > 1) return { first, options: { codes, evidence: phrase } };
  }
  return { first, options: null };
}

const perItemSuffix = /^[ \t]*(?:gross[ \t]+)?(?:each\b|per[- ](?:package|carton|pallet|piece)\b)/i;
const totalSuffix = /^[ \t]*(?:(?:in[ \t]+)?total|gross)\b(?![ \t]+(?:gross[ \t]+)?(?:weight|volume)\b)/i;
const measureSuffix = (text: string, match: RegExpExecArray) => text.slice(match.index + match[0].length);

function hasPackageMeasure(text: string) {
  return packageMeasure.test(text) || [weightPattern, volumePattern].some((pattern) =>
    [...text.matchAll(pattern)].some((match) => perItemSuffix.test(measureSuffix(text, match))));
}

function shipmentTotal(text: string, kind: "weight" | "volume") {
  const expression = kind === "weight" ? weightPattern : volumePattern;
  const otherUnit = kind === "weight" ? volumePattern : weightPattern;
  const pairedMeasure = new RegExp(String.raw`^[ \t]*(?:and\b|[/,])[ \t]*(?:` + otherUnit.source + ")", "i");
  const totalPrefix = new RegExp(String.raw`\b(?:total|combined)\s+(?:gross\s+)?` + kind + String.raw`(?:\s+(?:is|of|was))?\s*[:=]?\s*$`, "i");
  const matches = [...text.matchAll(expression)];
  const explicit = matches.find((match) => {
    const before = text.slice(0, match.index).split(/[;!?\r\n]|\.(?!\d)/).at(-1) ?? "";
    const after = measureSuffix(text, match);
    if (perItemSuffix.test(after)) return false;
    const pair = after.match(pairedMeasure);
    return totalPrefix.test(before) || totalSuffix.test(after) || !!(pair && totalSuffix.test(after.slice(pair[0].length)));
  });
  return explicit ?? (matches.length === 1 && !hasPackageMeasure(text) ? matches[0] : null);
}

const reportedWeight = (text: string) => fromMatch(shipmentTotal(text, "weight"),
  (m) => ({ amount: toNumber(m[1]), unit: /^k/i.test(m[2]) ? "kg" as const : "lb" as const }));
const reportedVolume = (text: string) => fromMatch(shipmentTotal(text, "volume"),
  (m) => ({ amount: toNumber(m[1]), unit: /^(?:cbm|m)/i.test(m[2]) ? "cbm" as const : "cft" as const }));
const shipmentText = (input: InquiryInput) => [input.subject, input.body].filter(Boolean).join("\n");

function airChargeableWeight(
  text: string, gross_weight: InquiryAnalysis["gross_weight"], pieces: InquiryAnalysis["pieces"],
  dimensions: InquiryAnalysis["dimensions"], volume: InquiryAnalysis["volume"],
): InquiryAnalysis["chargeable_weight_kg"] {
  const declared = text.match(/\b(?:chargeable\s+weight|CW)\s*[:=]?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:kg|kilograms?)\b/i);
  if (gross_weight && ((dimensions && pieces) || volume)) {
    const kg = gross_weight.value.amount * (gross_weight.value.unit === "lb" ? 0.45359237 : 1);
    const scale = dimensions?.value.unit === "in" ? 2.54 : 1;
    const cubicCm = volume ? volume.value.amount * (volume.value.unit === "cft" ? 28316.846592 : 1000000)
      : pieces!.value * dimensions!.value.length * dimensions!.value.width * dimensions!.value.height * scale ** 3;
    const snippets = [gross_weight.evidence_text, ...(volume ? [volume.evidence_text] : [dimensions!.evidence_text, pieces!.evidence_text])];
    const starts = snippets.map((snippet) => text.indexOf(snippet));
    const end = Math.max(...snippets.map((snippet, index) => starts[index] + snippet.length));
    const cw = Math.ceil(Math.max(kg, cubicCm / 6000) * 100) / 100;
    return evidence(cw, text.slice(Math.min(...starts), end));
  }
  return fromMatch(declared, (match) => toNumber(match[1]));
}

export function inquiryText(input: InquiryInput) {
  return [input.from && "From: " + input.from, input.reply_to && "Reply-To: " + input.reply_to,
    input.subject && "Subject: " + input.subject, input.body].filter(Boolean).join("\n");
}

export function completeInquiry(input: InquiryInput, result: InquiryAnalysis): InquiryAnalysis {
  const { pod, commodity, pieces, dimensions, container, cargo_ready_date, incoterm, isf_filer } = result;
  const conflict = transportConflict(input.body);
  const transport_mode = conflict ? null : result.transport_mode;
  const air = transport_mode?.value === "air";
  const text = shipmentText(input);
  const airports = air ? quotedAirOrigins(text) : null;
  const pol = airports?.first ?? result.pol;
  const originOptions = airports?.options;
  const checkTotals = !!conflict || hasPackageMeasure(text);
  const gross_weight = checkTotals ? reportedWeight(text) : result.gross_weight;
  const volume = checkTotals ? reportedVolume(text) : result.volume;
  let chargeable_weight_kg = result.chargeable_weight_kg;
  if (conflict || (checkTotals && !gross_weight)) chargeable_weight_kg = null;
  else if (checkTotals && air) chargeable_weight_kg = airChargeableWeight(inquiryText(input), gross_weight, pieces, dimensions, volume);
  const bodyCargo = cargoMentions(input.body);
  const subject = input.subject ?? "";
  const subjectCargo = cargoMentions(subject);
  const cargo = bodyCargo.length ? bodyCargo : subjectCargo;
  const source = bodyCargo.length ? input.body : subject;
  const lastCargo = cargo.at(-1);
  const special_cargo = lastCargo ? evidence(
    [...new Set(cargo.map(({ sentence }) => sentence))].join("\n"),
    source.slice(cargo[0].start, lastCargo.start + lastCargo.sentence.length),
  ) : result.special_cargo;
  const wirelessSource = bodyCargo.some(({ kind }) => kind === "wireless") ? bodyCargo : subjectCargo;
  const wirelessMentions = wirelessSource.filter(({ kind }) => kind === "wireless");
  const fccEvidence = wirelessMentions.length ? wirelessMentions.find(({ negated }) => !negated)
    : [...bodyCargo, ...subjectCargo].find(({ kind, negated }) => kind === "fcc" && !negated);
  const missingSpecialCargo = cargo.length ? !cargo.some(({ kind }) => kind === "battery" || kind === "magnetism") : !special_cargo;
  const ocean = transport_mode?.value === "ocean";
  const dateEvidence = cargo_ready_date?.evidence_text ?? "";
  const numericDate = dateEvidence.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  const first = Number(numericDate?.[1]);
  const second = Number(numericDate?.[2]);
  const ambiguousFormat = first <= 12 && second <= 12 && first !== second;
  const ambiguousDate = cargo_ready_date && (numericDate
    ? ambiguousFormat || numericDate[3]?.length !== 4
    : !/\b\d{4}\b/.test(dateEvidence));
  const usOcean = ocean && pod?.value.some((code) => code.startsWith("US"));
  const sentences = input.body.split(/(?<=[.!?])\s+|\r?\n/);
  const requestedSchedule = sentences.find((sentence) => /\brequested (?:departure|arrival|sailing)\b/i.test(sentence));
  const today = Date.parse(todayInChina.format(new Date()));
  const hasPastSchedule = requestedSchedule && [...requestedSchedule.matchAll(/\b(?:\d{4}-\d{2}-\d{2}|(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s*\d{4})\b/gi)]
    .some(([date]) => Date.parse(date.includes("-") ? date : date + " UTC") < today);
  // shortcut: flag very low metric density; extend this check if other units need it.
  const packingMismatch = ocean && gross_weight?.value.unit === "kg" && volume?.value.unit === "cbm"
    && volume.value.amount >= 10 && gross_weight.value.amount / volume.value.amount <= 1
    ? sentences.find((line) => line.includes(gross_weight.evidence_text) && line.includes(volume.evidence_text))
    : undefined;
  const imperial = [gross_weight?.value.unit === "lb" && gross_weight.evidence_text,
    dimensions?.value.unit === "in" && dimensions.evidence_text, volume?.value.unit === "cft" && volume.evidence_text]
    .find((value): value is string => typeof value === "string");
  const checks: [boolean | null | undefined, InquiryMissingField][] = [
    [!transport_mode, "运输方式"], [!pol, "起运港／机场"], [!pod, "目的港／机场"], [!commodity, "品名"],
    [!pieces, "件数"], [!gross_weight, "总毛重及单位"], [(air || !!conflict) && !dimensions, "单件尺寸及单位"],
    [!air && !volume && !dimensions, "体积"], [ocean && !container, "箱型与箱量"],
    [!cargo_ready_date || ambiguousDate || !!hasPastSchedule, "明确的货好日"], [!incoterm, "贸易条款及交接地点"],
    [missingSpecialCargo && (air || !!fccEvidence), "无线、锂电池及磁性属性"], [usOcean && !isf_filer, "ISF 申报责任方"],
  ];
  const missing_fields = checks.filter(([missing]) => missing).map(([, label]) => label);

  const warnings: InquiryAnalysis["warnings"] = [];
  if (conflict) warnings.push({
    code: "transport_conflict", message: "邮件同时给出相互冲突的海运与空运要求。请先确认运输方式及适用班次。",
    evidence_text: conflict,
  });
  if (originOptions) warnings.push({
    code: "origin_options", message: "客户询价涉及多个起运机场，请分别核价：" + originOptions.codes.join(" / ") + "。",
    evidence_text: originOptions.evidence,
  });
  if (packingMismatch) warnings.push({
    code: "packing_confirmation", message: "所报总毛重与总体积的比例很低，请核实件数和整票实测重量、体积及单位。",
    evidence_text: packingMismatch,
  });
  if (hasPastSchedule && requestedSchedule) warnings.push({
    code: "past_schedule", message: "原文所列拟订船期已有日期过期，请确认最新货好日和目标离港／到港日期。",
    evidence_text: requestedSchedule,
  });
  if (ambiguousDate && cargo_ready_date) warnings.push({
    code: "ambiguous_date", message: ambiguousFormat
      ? "日期可能使用 MM/DD 或 DD/MM，请用 YYYY-MM-DD 确认货好日。"
      : "货好日缺少明确的完整日期，请用 YYYY-MM-DD 确认。",
    evidence_text: cargo_ready_date.evidence_text,
  });
  if (imperial) warnings.push({
    code: "imperial_units", message: "核实原始单位后换算。1 lb = 0.45359237 kg，1 in = 2.54 cm，1 ft³ ≈ 0.0283168 m³。",
    evidence_text: imperial,
  });
  if (fccEvidence) warnings.push({
    code: "fcc", message: "按型号确认射频属性、FCC ID 或适用的设备授权，并向进口方核对标签和资料。",
    evidence_text: fccEvidence.sentence,
  });
  if (air) {
    warnings.push({
      code: "air_chargeable_weight", message: "常规空运 1:167，泡重按 cm³ ÷ 6000。计费重取总实重与总泡重较大值，逐件尺寸与进位按航司口径确认。",
      evidence_text: chargeable_weight_kg?.evidence_text ?? transport_mode.evidence_text,
    }, {
      code: "battery_magnetism", message: "确认电池类型、Wh、装配方式及磁性。适用时提供 UN38.3 测试摘要和航司要求的磁检资料。",
      evidence_text: special_cargo?.evidence_text ?? commodity?.evidence_text ?? transport_mode.evidence_text,
    });
  }
  if (usOcean) warnings.push({
    code: "isf", message: "核对 ISF 10+2 的 ISF Importer 与申报代理，一般货物应在境外装船前 24 小时提交主要数据。",
    evidence_text: isf_filer?.evidence_text ?? pod?.evidence_text ?? null,
  });
  return { ...result, transport_mode, pol, gross_weight, volume, chargeable_weight_kg, special_cargo, missing_fields, warnings };
}

export function analyzeLocally(input: InquiryInput): InquiryAnalysis {
  const text = shipmentText(input);
  const box = text.match(new RegExp("\\b(" + countPattern + ")\\s*(?:(?:x|×|/)\\s*)?((?:20|40|45)\\s*['’]?\\s*(?:HQ|HC|GP|DC|DV|RF|RH|OT|FR))\\b", "i"));
  const explicitAir = text.match(airRequest);
  const explicitOcean = text.match(oceanRequest) ?? box;
  const air = explicitAir ?? (explicitOcean ? null : text.match(/\b(?:fly|LAX|SZX|HKG|JFK|PVG|ATL|DFW|MIA)\b/));
  const ocean = explicitOcean ?? (explicitAir ? null : text.match(/\b(?:ocean|Yantian|Savannah|Nansha)\b/i));
  const isAir = !!air && (!ocean || (air.index ?? 0) < (ocean.index ?? 0));
  const transport_mode = isAir ? evidence("air" as const, air[0]) : ocean ? evidence("ocean" as const, ocean[0]) : null;
  const pol = origin(text, isAir ? airOrigins : oceanOrigins);
  const pod = destinations(text, isAir ? airDestinations : oceanDestinations);
  const commodity = textEvidence(text.match(/\b(?:Wi-?Fi routers?|wireless routers?|Bluetooth headsets?|(?:100%\s+)?cotton thread|food shipment|network(?:ing)? (?:equipment|switches)|(?:electronic|industrial) (?:goods|equipment|components|controllers|modules|sensors)|power adapters?|consumer electronics|electronics|lithium[- ]ion batter(?:y|ies)|LED (?:lights?|fixtures?)|printed circuit boards?|tablets?|laptops?|furniture|apparel)\b/i)
    ?? text.match(/\b(?:commodity|description of goods|goods)\s*:\s*([^,\r\n;]{2,100})/i));
  const explicitHs = text.match(/\bHS(?:\s*(?:6|code))?\s*[:#]?\s*(\d{6})(?:\.\d{2,4})?\b/i);
  const hs6_candidates = explicitHs ? evidence([explicitHs[1]], explicitHs[0])
    : commodity && /\b(?:routers?|network(?:ing)? switches)\b/i.test(commodity.value) ?
      evidence(["851762"], commodity.evidence_text) : null;
  const pieces = /\b(?:the )?(?:two|three|four|several) groups\b/i.test(input.body) ? null
    : fromMatch(text.match(new RegExp("\\b(" + countPattern + ")\\s*(?:cartons?|ctns?|pieces?|pcs|crates?|packages?|pallets?|pkgs?)\\b", "i")), (m) => toCount(m[1]));
  const gross_weight = reportedWeight(text);
  const sizes = [...text.matchAll(/\b(\d[\d,]*(?:\.\d+)?)\s*[×x*]\s*(\d[\d,]*(?:\.\d+)?)\s*[×x*]\s*(\d[\d,]*(?:\.\d+)?)\s*(cm|centimeters?|m(?:eters?)?|in(?:ches)?|")(?=\s|[.,;)]|$)/gi)];
  const dimensions = fromMatch(sizes.every((size) => size[0] === sizes[0]?.[0]) ? sizes[0] ?? null : null, (m) => {
    const scale = /^m/i.test(m[4]) ? 100 : 1;
    return {
      length: toNumber(m[1]) * scale, width: toNumber(m[2]) * scale, height: toNumber(m[3]) * scale,
      unit: /^[cm]/i.test(m[4]) ? "cm" as const : "in" as const,
    };
  });
  const volume = reportedVolume(text);
  const container = fromMatch(box, (m) => ({
    quantity: toCount(m[1]),
    unit_type: m[2].replace(/[\s'’]/g, "").toUpperCase().replace(/HC$/, "HQ").replace(/(?:DV|DC)$/, "GP"),
  }));
  const cargo_ready_date = textEvidence(text.match(/\b(?:cargo[- ]ready(?: date)?|ready|available)(?:\s+(?:on|by|is|in)|\s*[:=])?\s*(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|next\s+(?:week|month|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)|(?:early|mid|late)[ -]+(?:January|February|March|April|May|June|July|August|September|October|November|December)|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?(?:\s+\d{4})?)\b/i));
  const incoterm = fromMatch(text.match(/\b(?:EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)\b/i), (m) => m[0].toUpperCase());
  const specifiedService = input.body.match(/\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+(?:flight|sailing)\b/i);
  const urgency = textEvidence(specifiedService
    ?? text.match(/\b(?:ASAP|as soon as possible|urgent|time-sensitive|next available (?:flight|sailing)|(?:deliver|arrive|arrival) by [^,\n;.]{2,45})\b/i));
  const isf_filer = textEvidence(text.match(/\b(?:our (?:US )?(?:customs )?broker|(?:the )?importer|we)\s+(?:will\s+)?(?:file|handle|submit|take care of)\s+(?:the\s+)?ISF(?:\s*10\s*\+\s*2)?/i));
  const additional_requirements = textEvidence(text.match(/\b(?:all[- ]in(?: rate| quote)?|(?:other|another|competing)\s+(?:forwarder|broker)\b[^.\r\n;]{0,110}|target(?:\s+(?:rate|budget))?\s+(?:is\s+)?(?:USD\s*|\$)[\d.,]+|please\s+beat\b[^.\r\n;]{0,70}|BCO arrangement)\b/i)
    ?? (ocean && !box ? text.match(/\b(?:20|40|45)\s*['’]?\s*(?:HQ|HC|GP|DC|DV|RF|RH|OT|FR)\b/i) : null));
  const customer = input.from ? evidence(input.from, input.from) : textEvidence(input.body.match(/^From:[ \t]*(.+)$/im));

  const chargeable_weight_kg = isAir ? airChargeableWeight(text, gross_weight, pieces, dimensions, volume) : null;

  return completeInquiry(input, {
    transport_mode, pol, pod, customer, commodity, hs6_candidates, pieces, gross_weight, dimensions, volume, container,
    chargeable_weight_kg, cargo_ready_date, incoterm, urgency, isf_filer, special_cargo: null, additional_requirements,
    missing_fields: [], warnings: [],
  });
}
