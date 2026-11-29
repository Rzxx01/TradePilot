import type { InquiryAnalysis } from "../../shared/schema";
import { cargoMentions } from "./inquiry-cargo";

const questions = {
  "运输方式": ["Would you prefer ocean freight or air freight?", "请问您希望采用海运还是空运？"],
  "起运港／机场": ["Which origin port or airport should we use?", "请确认起运港或起飞机场。"],
  "目的港／机场": ["Which destination port or airport should we quote for?", "请确认需要报价的目的港或目的机场。"],
  "品名": ["What is the exact product name and what is it used for?", "请提供准确品名及用途。"],
  "件数": ["How many cartons, pallets, or other packages are in the shipment?", "请提供包装种类和总件数。"],
  "总毛重及单位": ["What is the total gross weight, including packaging, in kg or lb?", "请提供含包装的总毛重，并注明 kg 或 lb。"],
  "单件尺寸及单位": ["Could you provide the length, width, and height per package in cm or in? If sizes differ, please give the count for each size.", "请提供单件长、宽、高及单位（厘米或英寸）。如有多种尺寸，请注明各尺寸的件数。"],
  "体积": ["What is the total shipment volume in CBM or cubic feet?", "请提供整票货物的总体积，并注明立方米或立方英尺。"],
  "箱型与箱量": ["What container type and quantity are required, for example 1 × 40HQ?", "请确认所需箱型与箱量，例如 1 × 40HQ。"],
  "明确的货好日": ["What is the cargo-ready date, including the year (YYYY-MM-DD)?", "请用 YYYY-MM-DD 确认货好日（含年份）。"],
  "贸易条款及交接地点": ["Which Incoterm and named place or port should we use?", "请确认贸易条款及指定交接地点或港口。"],
  "无线、锂电池及磁性属性": ["Does the cargo have wireless functions, contain batteries, or include magnets or magnetic components?", "请确认货物是否有无线功能、含电池或含磁铁等磁性部件。"],
  "ISF 申报责任方": ["Who will be responsible for the U.S. ISF filing, and will a customs broker file it on their behalf?", "请确认美国 ISF 申报责任方及是否委托报关代理提交。"],
} satisfies Record<string, [string, string]>;

export type InquiryMissingField = keyof typeof questions;

export function draftInquiryReply(analysis: InquiryAnalysis) {
  const followUps: [string, string][] = [];
  const reportedDate = analysis.warnings.find(({ code }) => code === "ambiguous_date")?.evidence_text
    ?.match(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/)?.[0];
  const cargo = cargoMentions(analysis.special_cargo?.value ?? "");

  for (const [field, question] of Object.entries(questions)) {
    if (!analysis.missing_fields.includes(field)) continue;
    if (field === "明确的货好日" && reportedDate) {
      followUps.push([
        `Could you confirm the full cargo-ready date for ${reportedDate}, including the year (YYYY-MM-DD)?`,
        `请将原文中的 ${reportedDate} 写成 YYYY-MM-DD，确认月、日及年份。`,
      ]);
    } else if (field === "无线、锂电池及磁性属性" && cargo.some(({ kind }) => kind === "wireless")) {
      followUps.push(["Does the shipment contain batteries, magnets, or magnetic components?", "请确认货物是否含电池、磁铁或其他磁性部件。"]);
    } else {
      followUps.push(question);
    }
  }

  const imperialUnits = [
    analysis.gross_weight?.value.unit === "lb" ? ["gross weight in lb", "总毛重以 lb 计"] : null,
    analysis.dimensions?.value.unit === "in" ? ["package dimensions in inches", "单件尺寸以英寸计"] : null,
    analysis.volume?.value.unit === "cft" ? ["total volume in cubic feet", "总体积以立方英尺计"] : null,
  ].filter((unit) => unit !== null);
  if (imperialUnits.length) {
    followUps.push([
      `Could you confirm the packing list units (${imperialUnits.map(([en]) => en).join(", ")})?`,
      `请核对装箱单上的原始单位（${imperialUnits.map(([, zh]) => zh).join("、")}）。`,
    ]);
  }
  if (analysis.warnings.some(({ code }) => code === "fcc")) {
    followUps.push(["Could you share the product model and, if applicable, the FCC ID or equipment authorization details?", "请提供产品型号及适用的 FCC ID 或设备授权信息。"]);
  }
  if (analysis.transport_mode?.value === "air") {
    if (cargo.some(({ kind, negated }) => kind === "battery" && !negated)) {
      followUps.push(["Could you confirm the battery type, watt-hours, and how the batteries are packed, and share the UN38.3 test summary if applicable?", "请确认电池类型、瓦时数及装配方式，并提供适用的 UN38.3 测试摘要。"]);
    }
    if (cargo.some(({ kind, negated }) => kind === "magnetism" && !negated)) {
      followUps.push(["Could you confirm the magnetic field strength of the packed cargo and provide a magnetic inspection report if the airline requires one?", "请确认外包装状态下的磁场强度，并提供航司要求的磁检报告（如适用）。"]);
    }
  }

  const origin = analysis.pol?.value;
  const destinations = analysis.pod?.value.join(" / ");
  const route = origin && destinations ? `${origin} → ${destinations}` : "";
  const schedule = analysis.transport_mode?.value === "air" ? "flight schedule" : analysis.transport_mode?.value === "ocean" ? "sailing schedule" : "schedule";
  const scheduleZh = analysis.transport_mode?.value === "air" ? "航班" : analysis.transport_mode?.value === "ocean" ? "船期" : "运输班期";

  return {
    en: [
      "Hello,",
      route ? `Thank you for your freight inquiry for ${route}.` : "Thank you for your freight inquiry.",
      followUps.length ? "Could you please confirm the following details so we can prepare a quotation?\n"
        + followUps.map(([question]) => `- ${question}`).join("\n") : "We'll review the shipment details and follow up with available options.",
      `Any rate, ${schedule}, and space are subject to confirmation.`,
      "Best regards,",
    ].join("\n\n"),
    zh: [
      "您好，",
      route ? `感谢您就 ${route} 发来的运输询盘。` : "感谢您发来的运输询盘。",
      followUps.length ? "为便于准备报价，烦请确认以下信息。\n"
        + followUps.map(([, question]) => `- ${question}`).join("\n") : "我们会核对货运资料，确认可选方案后再与您联系。",
      `价格、${scheduleZh}和舱位均以进一步确认为准。`,
      "顺祝商祺！",
    ].join("\n\n"),
  };
}
