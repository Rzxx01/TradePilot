"use client";

import { ArrowRight, CalendarClock, Check, ClipboardCheck, Container, Plane, Ship } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Badge, Button, Dialog, Input } from "@/components/ui";
import { ReviewCardForm } from "@/components/review-card";
import { confirmOrderNode, milestoneParts, sceneTags } from "@/lib/fulfillment";
import { addOrder, listOrders, useLocalAssets } from "@/lib/local-store";
import { OCEAN_MILESTONE_TEMPLATES } from "@/lib/rules/ocean-milestones";
import type { DemoOrder, KnowledgeCard, MilestonePart } from "@/shared/schema";

import styles from "../workspace-modules.module.css";

const dateTime = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Shanghai",
});

const nodeNotes: Record<string, string> = {
  booking: "待承运人书面确认。按回执核对起讫港、规格、货好日和当前班次。",
  empty_pickup: "待确认空柜提取。核对提柜时间、柜号和提箱记录，再安排装柜及重柜返场。",
  isf_ams: "分别核对 ISF 与 AMS 的责任方、实际装船计划及申报回执。",
  isf: "待进口方或授权代理反馈申报状态。按回执记录编号和时间。",
  cutoff: "按本航次通知分项核对补料、VGM 与进港截止时间，分别登记完成记录。",
  cargo_acceptance: "复核交仓时限、件重尺及适用的带电和磁性文件。",
  departure: "预计离港或起飞，实际时间待确认。收到承运人更新后再同步目的地预计到达时间。",
  arrival: "实际到达待确认。分别核对放货、可提状态和预约情况。",
  delivery: "等候车队或收货方提供提货、签收记录。",
  delivery_empty_return: "以承运人确认的免期、到货通知及实际放行时间为准。",
};

const confirmations: Record<string, string> = {
  booking: "已收到订舱确认，班次及截点详见回执。",
  empty_pickup: "车队已提空柜，提箱记录见凭据。",
  cutoff: "本票适用的截点事项已核对，完成情况见凭据。",
  isf: "已收到代理的申报回执。",
  arrival: "已确认实际到达，请继续核对放货和提货条件。",
  delivery: "已取得交付记录。",
};

function plannedTime(value: string) {
  const time = value.slice(11, 16);
  const day = value.slice(0, 10);
  const offset = value.slice(-6);
  if (time === "00:00" && offset === "+08:00") return `计划日期 ${day}`;
  return offset.startsWith("-") ? `计划 ${day} ${time} 目的地当地时间（UTC${offset}）`
    : `计划 ${dateTime.format(new Date(value))} 北京时间`;
}

function ActualEvidence({ confirmed_at, evidence_reference }: Pick<DemoOrder["nodes"][number], "confirmed_at" | "evidence_reference">) {
  return <>
    {confirmed_at && <time className={styles.secondary} dateTime={confirmed_at}>
      实际 {confirmed_at.slice(0, 16).replace("T", " ")} UTC{confirmed_at.match(/[+-]\d{2}:\d{2}$/)?.[0]}
    </time>}
    {evidence_reference && <p className={styles.secondary}>凭据 {evidence_reference}</p>}
  </>;
}

export function OrderTimeline({ initialOrder, demoOrder, demoReview }: { initialOrder?: string; demoOrder: DemoOrder; demoReview: KnowledgeCard }) {
  const { orders, knowledgeCards } = useLocalAssets();
  const [orderId, setOrderId] = useState(initialOrder ?? "");
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState<{ orderId: string; key: string; label: string; part?: MilestonePart } | null>(null);
  const order = orders.find((item) => item.id === orderId) ?? orders.at(-1);
  const mode = order?.product.transport_mode ?? "ocean";
  const ModeIcon = mode === "air" ? Plane : Ship;
  const milestones: DemoOrder["nodes"] = order?.nodes ?? OCEAN_MILESTONE_TEMPLATES.map((node) => ({ ...node, confirmed_at: null, scheduled_at: null }));

  function confirmMilestone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const current = listOrders().find((item) => item.id === confirming?.orderId);
    if (!current || !confirming) return;
    const values = new FormData(event.currentTarget);
    try {
      const updated = confirmOrderNode(current, confirming.key, String(values.get("actual") ?? ""), String(values.get("reference") ?? ""), new Date(), confirming.part);
      if (updated !== current) addOrder(updated);
      setConfirming(null);
      setError("");
    } catch (cause) {
      setError(cause instanceof RangeError ? cause.message : "节点未保存，请检查浏览器存储权限后重试。");
    }
  }

  function loadDemo() {
    try {
      if (!listOrders().some(({ id }) => id === demoOrder.id)) addOrder(demoOrder);
      setOrderId(demoOrder.id);
      setError("");
    } catch {
      setError("演示订单未保存，请检查浏览器存储权限后重试。");
    }
  }

  return (
    <div className={styles.workspaceColumns}>
      <section className="panel">
        <div className="panel-heading">
          <h2><ModeIcon size={18} aria-hidden="true" /> {order ? "订单进度" : "美线海运标准节点"}</h2>
          {order && <Badge tone="accent">{mode === "air" ? "空运" : "海运"}</Badge>}
          {order?.id === demoOrder.id && <Badge>演示订单</Badge>}
        </div>
        <div className="section-body"><Link className="inline-action" href="/hub?card=planned-and-actual-milestones">查看 ETD、ETA 与 ATD 说明</Link></div>
        {order && (
          <div className={styles.orderRoute}>
            <label className={styles.formField}>
              订单
              <select className={styles.select} value={order.id} onChange={(event) => { setOrderId(event.target.value); setError(""); }}>
                {orders.map((item) => <option value={item.id} key={item.id}>{item.id}</option>)}
              </select>
            </label>
            <strong className={styles.routeCode}>
              {order.product.pol} <ArrowRight size={15} aria-hidden="true" /> {order.product.pod}
            </strong>
            <span className={styles.secondary}>{order.product.carrier_service}</span>
          </div>
        )}
        {error && !confirming && <p className="section-body error-text" role="alert">{error}</p>}
        {milestones.length === 0 && <p className={styles.statusBody}>暂无已安排的履约节点。</p>}
        <ol className={styles.milestones}>
          {milestones.map((milestone) => {
            const parts = milestoneParts.get(milestone.key);
            const confirmedParts = parts?.filter(({ key }) => Boolean(milestone.parts?.[key])).length ?? 0;
            const confirmed = parts ? confirmedParts === parts.length : Boolean(milestone.confirmed_at && milestone.evidence_reference);
            const note = !parts && confirmed ? milestone.key === "departure"
              ? (mode === "air" ? "已起飞，已登记 ATD。" : "已离港，已登记 ATD。") : confirmations[milestone.key] : nodeNotes[milestone.key];
            const status = confirmed ? "已确认" : confirmedParts ? "部分确认" : !parts && milestone.confirmed_at
              ? "早期记录" : milestone.scheduled_at ? "计划" : "待安排／待核";
            return (
              <li key={milestone.key}>
                <span className={styles.milestoneMarker} data-confirmed={confirmed}>
                  {confirmed ? <Check size={14} aria-hidden="true" /> : <span />}
                </span>
                <div>
                  <strong>{milestone.label}</strong>
                  {note && <p className={styles.secondary}>{note}</p>}
                  {milestone.scheduled_at ? <time className={styles.secondary} dateTime={milestone.scheduled_at}>{plannedTime(milestone.scheduled_at)}</time>
                    : order && !confirmed && <p className={styles.secondary}>计划时间待核</p>}
                  {parts && (milestone.confirmed_at || milestone.evidence_reference) && <p className={styles.secondary}>早期合并记录，具体事项待核。</p>}
                  <ActualEvidence {...milestone} />
                  {order && parts && <div className={styles.milestoneParts}>
                    {parts.map(({ key, label }) => {
                      const receipt = milestone.parts?.[key];
                      return <section key={key} aria-label={label}>
                        <strong>{label}</strong> <Badge tone={receipt ? "accent" : "neutral"}>{receipt ? "已确认" : "待核"}</Badge>
                        {receipt ? <ActualEvidence {...receipt} /> : <Button size="sm" variant="ghost"
                          onClick={() => { setConfirming({ orderId: order.id, key: milestone.key, label, part: key }); setError(""); }}
                          aria-label={`确认子项 ${label}`}>登记实际与凭据</Button>}
                      </section>;
                    })}
                  </div>}
                  {order && !parts && !milestone.confirmed_at && <Button size="sm" variant="ghost"
                    onClick={() => { setConfirming({ orderId: order.id, key: milestone.key, label: milestone.label }); setError(""); }}
                    aria-label={`确认节点 ${milestone.label}`}>登记实际与凭据</Button>}
                </div>
                {order && <Badge tone={confirmed ? "accent" : "neutral"}>{status}</Badge>}
              </li>
            );
          })}
        </ol>
      </section>
      <div className={styles.stack}>
        <section className="panel">
          <div className="panel-heading">
            <h2><Container size={18} aria-hidden="true" /> 本地订单</h2>
            <Badge>{orders.length} 票</Badge>
          </div>
          {order ? (
            <div className={styles.statusBody}>
              <CalendarClock size={18} aria-hidden="true" />
              <div>
                <strong>{order.product.unit_type} · {order.product.transport_mode === "air" ? "空运" : "海运"}</strong>
                <time className={styles.secondary} dateTime={order.confirmed_at}>
                  成交确认于 {dateTime.format(new Date(order.confirmed_at))} 北京时间
                </time>
              </div>
            </div>
          ) : <p className={styles.statusBody}>暂无已确认订单。</p>}
          {!orders.some(({ id }) => id === demoOrder.id) && <div className="section-body"><Button variant="secondary" size="sm" onClick={loadDemo}>载入订舱演示单</Button></div>}
        </section>
        <section className="panel">
          <div className="panel-heading">
            <h2><ClipboardCheck size={18} aria-hidden="true" /> 单票复盘</h2>
          </div>
          {order?.nodes.some(({ confirmed_at, parts }) => confirmed_at || (parts && Object.keys(parts).length)) ? <div className="section-body">
            <p className="muted">核对计划与已确认节点、异常费用和客户沟通，记录可复用的处理经验。</p>
            <ReviewCardForm key={order.id} cardId={`review-${order.id}`} existing={knowledgeCards.find(({ id }) => id === `review-${order.id}`)}
              example={order.id === demoOrder.id ? demoReview : undefined}
              tags={order.review_tags ?? sceneTags(mode, order.product.pol, order.product.pod)} />
          </div> : <p className={styles.statusBody}>{order ? "登记至少一个实际节点后可记录复盘。" : "成交后可记录履约复盘。"}</p>}
        </section>
      </div>
      <Dialog open={!!confirming} title={`登记实际节点 ${confirming?.label ?? ""}`} onClose={() => { setConfirming(null); setError(""); }}>
        {confirming && <form className={styles.routeForm} onSubmit={confirmMilestone}>
          <label className={styles.formField}>{confirming.key === "departure" ? "实际离港／起飞 ATD（含时区）" : "实际时间（含时区）"}
            <Input name="actual" placeholder="2026-12-06T13:15+08:00" maxLength={35} required /></label>
          <label className={styles.formField}>凭据编号或来源摘要 <Input name="reference" maxLength={160} required /></label>
          {error && <p role="alert" className="error-text">{error}</p>}
          <div><Button type="submit">保存实际节点</Button></div>
        </form>}
      </Dialog>
    </div>
  );
}
