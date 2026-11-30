"use client";

import Link from "next/link";
import { ArrowRight, BookOpen, Copy, FileSearch, Inbox, Plane, ScanLine, Send, ShieldCheck, Ship } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Badge, Button, Card, Textarea } from "@/components/ui";
import { ZhihuResults } from "@/components/zhihu-results";
import { insertEnglishSnippet, readDeskSession, writeDeskSession, type AnalysisResult, type ReplyDraft } from "@/lib/desk-draft";
import { getActiveExternalRoutes, useLocalAssets } from "@/lib/local-store";
import { reportMode } from "@/lib/run-mode";
import type { ZhihuAnchor } from "@/lib/seed-data";
import type { InquiryAnalysis, InquirySample, RouteProduct } from "@/shared/schema";
import styles from "./workspace.module.css";

const fieldNames = {
  transport_mode: "运输方式", pol: "起运港／机场", pod: "目的港／机场", customer: "发件人", commodity: "品名",
  hs6_candidates: "HS6 候选", pieces: "件数", gross_weight: "总毛重", dimensions: "单件尺寸",
  volume: "总体积", container: "箱型与箱量", chargeable_weight_kg: "计费重 CW", cargo_ready_date: "货好日",
  incoterm: "贸易条款", urgency: "时效诉求", isf_filer: "ISF 申报方", special_cargo: "特殊货属性",
  additional_requirements: "附加要求",
} satisfies Record<Exclude<keyof InquiryAnalysis, "missing_fields" | "warnings" | "dimension_groups">, string>;

const warningNames = {
  ambiguous_date: "货好日歧义", imperial_units: "英制单位", fcc: "FCC 无线核验",
  air_chargeable_weight: "空运计费重 1:167", battery_magnetism: "UN38.3 与磁检", isf: "ISF 10+2",
  transport_conflict: "运输方式冲突", origin_options: "多个起运机场",
  packing_confirmation: "件重尺待复核", past_schedule: "拟订船期已过期",
};
const riskNames = {
  free_mail_impersonation: "免费邮箱身份核验", reply_to_mismatch: "Reply-To 域名不同",
  suspicious_link: "可疑外链", payment_change_pressure: "收款账户变更",
};
const todayInChina = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" });
const warningAnchors: Partial<Record<keyof typeof warningNames, string>> = {
  transport_conflict: "terminals", origin_options: "terminals",
  packing_confirmation: "imperial_units", past_schedule: "ocean-cutoff-vgm-si-cy",
};

function emailText(sample?: InquirySample) {
  return sample ? [
    `From: ${sample.from}`, sample.reply_to ? `Reply-To: ${sample.reply_to}` : null,
    `Subject: ${sample.subject}`, "", sample.body,
  ].filter((line) => line !== null).join("\n") : "";
}

function displayValue(value: NonNullable<InquiryAnalysis[keyof typeof fieldNames]>["value"], key: keyof typeof fieldNames) {
  if (Array.isArray(value)) return value.join(" / ");
  if (typeof value === "number") return key === "chargeable_weight_kg" ? `${value} kg` : String(value);
  if (typeof value === "string") return value === "air" ? "空运" : value === "ocean" ? "海运" : value;
  if ("quantity" in value) return `${value.quantity} × ${value.unit_type}`;
  if ("amount" in value) return `${value.amount.toLocaleString("en-US")} ${value.unit}`;
  return `${value.length} × ${value.width} × ${value.height} ${value.unit}`;
}

function eligibleRoutes(routes: RouteProduct[], analysis: InquiryAnalysis, destination: string) {
  const today = todayInChina.format(new Date());
  const date = analysis.cargo_ready_date?.value;
  const ready = date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date > today ? date : today;
  const mode = analysis.transport_mode?.value;
  const requiredUnit = analysis.container?.value.unit_type;
  const weight = analysis.chargeable_weight_kg?.value;
  return routes.filter((route) => {
    if (route.transport_mode !== mode || route.pol !== analysis.pol?.value || route.pod !== destination
      || route.valid_until < today || route.cut_off < ready) return false;
    if (mode === "ocean") return requiredUnit === route.unit_type;
    const threshold = route.unit_type.match(/^\+(\d+)kg$/i)?.[1];
    return !threshold || (weight !== undefined && weight >= Number(threshold));
  }).sort((a, b) => {
    const rank = { own_advantage: 0, external_partner: 1, standard_high_cost: 2 };
    return rank[a.resource_tier] - rank[b.resource_tier] || a.transit_days - b.transit_days;
  });
}

function RouteLine({ product }: { product: RouteProduct }) {
  const air = product.transport_mode === "air";
  const Icon = air ? Plane : Ship;
  const external = product.resource_tier === "external_partner";
  return (
    <li className={styles.route}>
      <strong><Icon size={15} aria-hidden="true" />{product.pol}<ArrowRight size={12} aria-hidden="true" />{product.pod}</strong>
      <Badge tone={external ? "accent" : "neutral"}>{external ? "商务新录入" : "示例产品"}</Badge>
      <p>{product.carrier_service}</p>
      <small>{product.transit_days} 天 · {product.unit_type} · ETD {product.etd.slice(5)}</small>
    </li>
  );
}

export function DeskWorkspace({ inquiries, products, anchors }: {
  inquiries: InquirySample[];
  products: RouteProduct[];
  anchors: ZhihuAnchor[];
}) {
  const [sampleId, setSampleId] = useState(inquiries[0]?.id ?? "");
  const [text, setText] = useState(emailText(inquiries[0]));
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [draft, setDraft] = useState<ReplyDraft | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const englishDraft = useRef<HTMLTextAreaElement>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState("");
  const [anchorId, setAnchorId] = useState("");
  const [restored, setRestored] = useState(false);
  const knowledge = useRef<HTMLElement>(null);
  useEffect(() => {
    const saved = readDeskSession();
    if (saved) {
      setSampleId(saved.sampleId);
      setText(saved.text);
      setResult(saved.result);
      setDraft(saved.draft);
    }
    setRestored(true);
  }, []);
  useEffect(() => {
    if (restored) writeDeskSession({ sampleId, text, result, draft });
  }, [restored, sampleId, text, result, draft]);
  const { externalRoutes } = useLocalAssets();
  const sample = inquiries.find((item) => item.id === sampleId);
  const allRoutes = [...products, ...getActiveExternalRoutes(externalRoutes)];
  const analysis = result?.analysis;
  const destinations = analysis?.pod?.value ?? [];
  const routeNeedsConfirmation = analysis?.warnings.some(({ code }) => code === "transport_conflict" || code === "origin_options");
  const missingContainer = analysis?.transport_mode?.value === "ocean" && !analysis.container;
  const pricePressure = /(?:another|competing|other) (?:forwarder|broker)|match (?:their|the) rate|beat (?:their|the)/i.test(text);
  const strategyAnchors = analysis && !routeNeedsConfirmation && !missingContainer ? destinations.map((destination) => {
    const route = eligibleRoutes(allRoutes, analysis, destination)[0];
    if (!route) return "external_sourcing";
    if (pricePressure || route.resource_tier === "standard_high_cost") return "cost_approval";
    return route.resource_tier;
  }) : [];
  const suggested = [...new Set([
    ...(analysis?.warnings.map(({ code }) => warningAnchors[code] ?? code) ?? []),
    ...(result?.risk.findings.map(({ code }) => code) ?? []),
    ...(analysis?.missing_fields.flatMap((field) => anchors.find(({ aliases }) => aliases.includes(field))?.id ?? []) ?? []),
    ...strategyAnchors, "ambiguous_date", "fcc", "isf",
  ])].flatMap((id) => anchors.find((anchor) => anchor.id === id) ?? []);
  const activeAnchor = anchors.find(({ id }) => id === anchorId);
  const oceanBackup = analysis?.transport_mode?.value === "air" && /\bocean option\b/i.test(text)
    ? products.filter((route) => route.transport_mode === "ocean" && route.pod === "USLAX"
      && route.resource_tier === "own_advantage" && route.valid_until >= todayInChina.format(new Date())).slice(0, 2) : [];
  const alternateAir = analysis?.transport_mode?.value === "air" && /\bHKG as an alternative\b/i.test(text)
    ? eligibleRoutes(allRoutes, { ...analysis, pol: { value: "HKG", evidence_text: "HKG" } }, "LAX") : [];

  function changeText(next: string, id = "") {
    setSampleId(id);
    setText(next);
    setResult(null);
    setDraft(null);
    setCopyStatus("");
    setError("");
    setAnchorId("");
  }

  async function analyze(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAnalyzing(true);
    setError("");
    try {
      const response = await fetch("/api/analyze", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }),
      });
      if (!response.ok) throw new Error();
      const data: AnalysisResult = await response.json();
      reportMode("llm", data.mode);
      setResult(data);
      setDraft(data.draft);
      setCopyStatus("");
    } catch {
      setError("解析未完成，请重试。");
    } finally {
      setAnalyzing(false);
    }
  }

  async function copyEnglish() {
    if (!draft?.en.trim()) return;
    try {
      await navigator.clipboard.writeText(draft.en);
      setCopyStatus("已复制英文回复。");
    } catch {
      englishDraft.current?.focus();
      englishDraft.current?.select();
      setCopyStatus("无法访问剪贴板，请手动复制已选中的英文回复。");
    }
  }

  function openKnowledge(id: string) {
    setAnchorId(id);
    knowledge.current?.scrollIntoView({ block: "nearest" });
  }

  return (
    <div className={styles.grid}>
      <Card>
        <div className="panel-heading"><h2><Inbox size={17} />询盘原文</h2><Badge tone={sample ? "accent" : "info"} title={sample?.source_note}>{sample?.source_label ?? "实时输入"}</Badge></div>
        <form className={styles.editor} onSubmit={analyze}>
          <label className={styles.samplePicker}>
            <span>测试询盘</span>
            <select value={sampleId} disabled={analyzing}
              onChange={(event) => { const id = event.target.value; changeText(emailText(inquiries.find((item) => item.id === id)), id); }}>
              <option value="">手动输入</option>
              {inquiries.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
          </label>
          <label htmlFor="inquiry-text">英文邮件</label>
          <Textarea id="inquiry-text" lang="en" rows={18} maxLength={20_000} value={text}
            placeholder="Paste an inquiry email…" onChange={(event) => changeText(event.target.value)}
            disabled={analyzing} spellCheck={false} className={styles.email} />
          {error && <p className="error-text" role="alert">{error}</p>}
          <Button type="submit" disabled={!text.trim() || analyzing}><ScanLine size={16} />{analyzing ? "解析中…" : result ? "重新解析" : "解析询盘"}</Button>
        </form>
      </Card>

      <div className={styles.stack}>
        <Card>
          <div className="panel-heading"><h2><FileSearch size={17} />字段与证据</h2>{result && <Badge tone={result.mode === "demo" ? "warning" : "accent"}>{result.mode === "demo" ? "本地规则解析" : "模型解析"}</Badge>}</div>
          {!analysis ? (
            <div className={styles.empty}>
              <FileSearch size={22} aria-hidden="true" />
              <p>{analyzing ? "正在核对询盘字段…" : "等待解析"}</p>
              <span>起讫地 · 品名 · 件重尺 · 货好日 · 贸易条款</span>
            </div>
          ) : (
            <>
              <dl className={styles.fields}>
                {(Object.keys(fieldNames) as (keyof typeof fieldNames)[]).map((key) => {
                  if (key === "dimensions" && analysis.dimension_groups) {
                    return analysis.dimension_groups.map(({ value, evidence_text }, index) => (
                      <div key={"dimension-group-" + index}><dt>箱规分组 {index + 1}</dt><dd>
                        <details><summary>{value.pieces} 件 · {displayValue(value, "dimensions")}</summary><mark lang="en">{evidence_text}</mark></details>
                      </dd></div>
                    ));
                  }
                  const field = analysis[key];
                  if (!field) return null;
                  return <div key={key}><dt>{fieldNames[key]}</dt><dd>
                    <details><summary>{displayValue(field.value, key)}</summary><mark lang="en">{field.evidence_text}</mark></details>
                  </dd></div>;
                })}
              </dl>
              {analysis.missing_fields.length > 0 && <section className={styles.part}>
                <h3>待确认字段</h3><div className={styles.badgeRow}>
                  {analysis.missing_fields.map((field) => <Badge key={field}>{field}</Badge>)}
                </div>
              </section>}
            </>
          )}
        </Card>
        <Card>
          <div className="panel-heading"><h2><ShieldCheck size={17} />歧义与风险</h2>{result && <Badge tone={result.risk.level === "high" ? "danger" : result.risk.level === "medium" ? "warning" : "accent"}>{{ high: "高风险", medium: "待人工核验", low: "低风险" }[result.risk.level]}</Badge>}</div>
          <div className="section-body">
            {!result && <p className="muted">日期、单位、合规与邮件线索</p>}
            {result && !result.risk.findings.length && !result.analysis.warnings.length && <p className="muted">暂无命中项。</p>}
            {result?.risk.findings.map((item) => <article className={styles.finding} key={item.code}>
              <h3>{riskNames[item.code]}</h3><p>{item.verification_action}</p><mark lang="en">{item.evidence_text}</mark>
            </article>)}
            {analysis?.warnings.map((item) => <article className={styles.finding} key={item.code}>
              <h3>{warningNames[item.code]}</h3><p>{item.message}</p>
              {item.evidence_text && <mark lang="en">{item.evidence_text}</mark>}
              <button type="button" className="inline-action" onClick={() => openKnowledge(warningAnchors[item.code] ?? item.code)}>
                <BookOpen size={13} />查相关经验
              </button>
            </article>)}
          </div>
        </Card>
      </div>

      <div className={styles.stack}>
        <Card>
          <div className="panel-heading"><h2><Send size={17} />双语回复草稿</h2></div>
          {draft ? <div className={styles.editor}>
            <label htmlFor="reply-en">英文回复</label>
            <Textarea id="reply-en" lang="en" rows={10} value={draft.en} ref={englishDraft} disabled={analyzing}
              onChange={(event) => { setDraft({ ...draft, en: event.target.value }); setCopyStatus(""); }} />
            <Button variant="secondary" size="sm" onClick={copyEnglish} disabled={analyzing || !draft.en.trim()}>
              <Copy size={14} />复制英文回复
            </Button>
            {copyStatus && <p className="muted" role="status">{copyStatus}</p>}
            <label htmlFor="reply-zh">中文回复</label>
            <Textarea id="reply-zh" lang="zh-CN" rows={8} value={draft.zh} disabled={analyzing}
              onChange={(event) => setDraft({ ...draft, zh: event.target.value })} />
          </div> : <p className="section-body muted">解析询盘后生成回复。</p>}
        </Card>
        <Card>
          <div className="panel-heading"><h2><Ship size={17} />航线资源</h2><Link href="/hub" className="inline-action">查看资源库 <ArrowRight size={13} /></Link></div>
          {!analysis && <ul className={styles.routeList}>{products.slice(0, 2).map((product) => <RouteLine key={product.id} product={product} />)}</ul>}
          {analysis && !destinations.length && <p className="section-body muted">确认起讫地后可查询航线。</p>}
          {routeNeedsConfirmation && <p className="section-body muted">请先核对运输方式或按起运机场分别核价。</p>}
          {missingContainer && <p className="section-body muted">请先确认箱型与箱量。</p>}
          {analysis && !routeNeedsConfirmation && !missingContainer && destinations.map((destination) => {
            const candidates = eligibleRoutes(allRoutes, analysis, destination);
            const tier = candidates[0]?.resource_tier;
            const mode = !candidates.length ? "外部供应商整合模式"
              : pricePressure || tier === "standard_high_cost" ? "成本价维护评估与特批模式"
              : tier === "external_partner" ? "外部合作资源命中模式" : "优势直配模式";
            return <section className={styles.lane} key={destination}>
              <div className={styles.laneTitle}><h3>{destination}</h3><Badge tone={candidates.length && !pricePressure ? "accent" : "warning"}>{mode}</Badge></div>
              {candidates.length ? <ul className={styles.routeList}>{candidates.map((product) => <RouteLine key={product.id} product={product} />)}</ul>
                : <p className="section-body muted">{analysis.pol ? "暂无有效覆盖，请向商务确认船期或航班、费用与有效期。" : "请先核对起运地。"}</p>}
              {candidates.length > 0 && (pricePressure || tier === "standard_high_cost") && <p className={styles.guard}>首票支持须经主管批准。先核实货好日、同行报价范围及后续货量。</p>}
            </section>;
          })}
          {alternateAir.length > 0 && <section className={styles.lane}><h3 className={styles.laneTitle}>HKG 备选</h3><ul className={styles.routeList}>{alternateAir.map((product) => <RouteLine key={product.id} product={product} />)}</ul></section>}
          {oceanBackup.length > 0 && <section className={styles.lane}><h3 className={styles.laneTitle}>海运备选 · 待核箱型</h3><ul className={styles.routeList}>{oceanBackup.map((product) => <RouteLine key={product.id} product={product} />)}</ul></section>}
        </Card>
        <section className="panel" ref={knowledge}>
          <div className="panel-heading"><h2><BookOpen size={17} />前辈怎么说</h2></div>
          <div className={styles.knowledge}>
            <div className={styles.anchorList}>
              {suggested.map((anchor) => <Button key={anchor.id} variant="secondary" size="sm"
                aria-pressed={anchorId === anchor.id} onClick={() => setAnchorId(anchor.id)}>{anchor.aliases[0]}</Button>)}
            </div>
            {activeAnchor && <ZhihuResults key={activeAnchor.id} anchor={activeAnchor} canAdopt={!!draft && !analyzing}
              draft={draft?.en} onAdopt={(snippet) => {
                setDraft((current) => current && { ...current, en: insertEnglishSnippet(current.en, snippet) });
                setCopyStatus("");
                return "已写入当前英文草稿。";
              }} />}
          </div>
        </section>
      </div>
    </div>
  );
}
