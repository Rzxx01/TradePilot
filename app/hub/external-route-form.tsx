"use client";

import { Save } from "lucide-react";
import { type FormEvent, useState } from "react";

import { Button, Input, Textarea } from "@/components/ui";
import { MascotBadge } from "@/components/mascot-badge";
import { arrivalDate, type RoutePrefill } from "@/lib/desk-business";
import { addExternalRoute } from "@/lib/local-store";
import { getUserAiHeaders } from "@/lib/client-ai";
import { normalizeAirTier, normalizeContainer, normalizeTerminalCode } from "@/lib/rules/route-strategy";
import { SupplierEntrySchema, type TransportMode } from "@/shared/schema";

import styles from "../workspace-modules.module.css";
import hub from "./hub.module.css";

const groups = [
  { title: "航线与服务", fields: [
    { name: "pol", label: "起运港 / 机场代码", placeholder: "CNYTN 或 SZX" },
    { name: "pod", label: "目的港 / 机场代码", placeholder: "USSAV 或 LAX" },
    { name: "supplier_code", label: "供应商内部代号", placeholder: "美东合作商 A" },
    { name: "carrier_service", label: "承运人与服务", placeholder: "美东周班 · 经中转港" },
    { name: "unit_type", label: "箱型 / 计费重档位", placeholder: "40HQ 或 +500kg" },
  ] },
  { title: "船期与有效期", fields: [
    { name: "transit_days", label: "运程（天）", type: "number", min: 1, step: 1 },
    { name: "etd", label: "预计起运 ETD", type: "date" },
    { name: "cut_off", label: "截单 / 截关日期", type: "date" },
    { name: "valid_until", label: "运价有效期至", type: "date" },
  ] },
  { title: "成本与指导价", fields: [
    { name: "cost_floor_usd", label: "成本底价 (USD)", type: "number", min: 0.01, step: 0.01 },
    { name: "guide_quote_usd", label: "指导价 (USD)", type: "number", min: 0.01, step: 0.01 },
  ] },
] as const;
const fields = [...groups[0].fields, ...groups[1].fields, ...groups[2].fields];

type ExternalRouteFormProps = { prefill?: RoutePrefill; onCancel: () => void; onSave: () => void };

export function ExternalRouteForm({ prefill, onCancel, onSave }: ExternalRouteFormProps) {
  const [error, setError] = useState("");
  const [mode, setMode] = useState<TransportMode>(prefill?.transport_mode ?? "ocean");
  const [etd, setEtd] = useState("");
  const [days, setDays] = useState("");
  const [quoteText, setQuoteText] = useState("");
  const [parsing, setParsing] = useState(false);
  const [aiStatus, setAiStatus] = useState("");
  const [filled, setFilled] = useState(false);
  const eta = arrivalDate(etd, Number(days));

  async function parseQuote(event: React.MouseEvent<HTMLButtonElement>) {
    const form = event.currentTarget.form;
    if (!form) return;
    setParsing(true);
    setFilled(false);
    setAiStatus("正在解析…");
    try {
      const response = await fetch("/api/ai/assist", { method: "POST", headers: { "Content-Type": "application/json", ...getUserAiHeaders() }, body: JSON.stringify({ action: "parse_quote", text: quoteText }) });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || "AI 解析失败。");
      for (const { name } of fields) {
        const value = result.fields[name];
        if (value == null) continue;
        if (name === "etd") setEtd(String(value));
        else if (name === "transit_days") setDays(String(value));
        else {
          const input = form.elements.namedItem(name);
          if (input instanceof HTMLInputElement) input.value = String(value);
        }
      }
      if (result.fields.transport_mode) setMode(result.fields.transport_mode);
      setFilled(Object.values(result.fields).some((value) => value != null));
      const missing = result.missing.map((name: string) =>
        fields.find((field) => field.name === name)?.label ?? "运输方式");
      setAiStatus(missing.length ? `请核对解析结果，报价中缺少或无效的字段：${missing.join("、")}。` : "已填入解析结果，请人工核对。");
    } catch (error) {
      setAiStatus(error instanceof Error ? error.message : "AI 解析失败，请稍后重试。");
    } finally {
      setParsing(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const get = (name: string) => String(data.get(name) ?? "").trim();
    const parsed = SupplierEntrySchema.safeParse({
      id: `external-${crypto.randomUUID()}`,
      transport_mode: mode,
      pol: normalizeTerminalCode(get("pol"), mode),
      pod: normalizeTerminalCode(get("pod"), mode),
      supplier_code: get("supplier_code"),
      carrier_service: get("carrier_service"),
      unit_type: mode === "ocean" ? normalizeContainer(get("unit_type")) : normalizeAirTier(get("unit_type")),
      transit_days: Number(get("transit_days")),
      etd: get("etd"),
      eta,
      cut_off: get("cut_off"),
      valid_until: get("valid_until"),
      cost_floor_usd: Number(get("cost_floor_usd")),
      guide_quote_usd: Number(get("guide_quote_usd")),
      resource_tier: "external_partner",
      advantage_tags: [],
      remarks: get("remarks"),
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const field = fields.find((candidate) => candidate.name === issue.path[0]);
      setError(issue.code === "custom" ? issue.message : `请检查${field?.label ?? "航线信息"}。`);
      return;
    }
    try {
      addExternalRoute(parsed.data);
      onSave();
    } catch {
      setError("保存未完成，请检查浏览器存储权限。");
    }
  }

  return (
    <form className={`${styles.routeForm} ${hub.form}`} onSubmit={submit}>
      <details>
        <summary>粘贴同行报价，AI 智能填表</summary>
        <Textarea aria-label="同行报价" value={quoteText} onChange={(event) => setQuoteText(event.target.value)} maxLength={4000} rows={4} placeholder="粘贴同行微信或邮件报价" />
        <Button type="button" variant="secondary" disabled={parsing || !quoteText.trim()} onClick={parseQuote}>AI 解析填入</Button>
        {aiStatus && <p className="muted" role="status">{aiStatus}</p>}
        {filled && <MascotBadge pose="carry" size="md" bubble="基础字段已先帮您抄入，底价与供应商范围请亲手核对后再保存。" />}
      </details>
      {groups.map((group, index) => <fieldset key={group.title}>
        <legend>{group.title}</legend>
        <div className={styles.formGrid}>
          {index === 0 && <label className={styles.formField}>
            运输方式
            <select name="transport_mode" className={styles.select} value={mode} onChange={(event) => setMode(event.target.value as TransportMode)}>
              <option value="ocean">海运</option>
              <option value="air">空运</option>
            </select>
          </label>}
          {group.fields.map(({ name, label, ...inputProps }) => (
            <label className={styles.formField} key={name}>
              {name === "cost_floor_usd" || name === "guide_quote_usd" ? `${label}／${mode === "air" ? "kg CW" : "规格单位"}` : label}
              <Input name={name} required {...inputProps}
                {...(name === "etd" ? { value: etd, onChange: (event) => setEtd(event.target.value) }
                  : name === "transit_days" ? { value: days, onChange: (event) => setDays(event.target.value) }
                    : { defaultValue: name === "pol" || name === "pod" || name === "unit_type" ? prefill?.[name] : undefined })} />
            </label>
          ))}
          {index === 1 && <label className={styles.formField}>预计抵达 ETA <Input type="date" value={eta} readOnly /></label>}
        </div>
        {index === 0 && mode === "air" && prefill?.cw && <p className="muted">参考计费重 {prefill.cw} kg，请按航司费率核定重量档。</p>}
        {index === 2 && <label className={styles.formField}>
          附加费备注
          <Textarea name="remarks" rows={2} placeholder="如美国目的港费用、舱位确认条件" />
        </label>}
      </fieldset>)}
      {error && <p className={styles.formError} role="alert">{error}</p>}
      <div className={styles.formActions}>
        <Button type="button" variant="secondary" onClick={onCancel}>取消</Button>
        <Button type="submit"><Save size={16} aria-hidden="true" /> 保存航线</Button>
      </div>
    </form>
  );
}
