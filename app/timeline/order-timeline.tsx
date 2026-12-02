"use client";

import { ArrowRight, CalendarClock, Check, ClipboardCheck, Container, Plane, Ship } from "lucide-react";
import { useState } from "react";

import { Badge, Button } from "@/components/ui";
import { ReviewCardForm } from "@/components/review-card";
import { milestonesByMode, sceneTags } from "@/lib/fulfillment";
import { addOrder, listOrders, useLocalAssets } from "@/lib/local-store";

import styles from "../workspace-modules.module.css";

const dateTime = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Shanghai",
});

export function OrderTimeline({ initialOrder }: { initialOrder?: string }) {
  const { orders, knowledgeCards } = useLocalAssets();
  const [orderId, setOrderId] = useState(initialOrder ?? "");
  const [error, setError] = useState("");
  const order = orders.find((item) => item.id === orderId) ?? orders.at(-1);
  const mode = order?.product.transport_mode ?? "ocean";
  const ModeIcon = mode === "air" ? Plane : Ship;
  const templates = milestonesByMode[mode];
  const milestones = order
    ? order.nodes.map((node) => ({
        ...node,
        notes: templates.find(({ key }) => key === node.key)?.notes,
      }))
    : templates.filter(({ key }) => key !== "deal").map((node) => ({ ...node, confirmed_at: null, scheduled_at: null }));

  function confirmMilestone(key: string) {
    const current = listOrders().find((item) => item.id === order?.id);
    if (!current || !current.nodes.some((node) => node.key === key && !node.confirmed_at)) return;
    try {
      addOrder({ ...current, nodes: current.nodes.map((node) => node.key === key
        ? { ...node, confirmed_at: new Date().toISOString() } : node) });
      setError("");
    } catch {
      setError("节点未保存，请检查浏览器存储权限后重试。");
    }
  }

  return (
    <div className={styles.workspaceColumns}>
      <section className="panel">
        <div className="panel-heading">
          <h2><ModeIcon size={18} aria-hidden="true" /> {order ? "订单进度" : "美线海运标准节点"}</h2>
          {order && <Badge tone="accent">{mode === "air" ? "空运" : "海运"}</Badge>}
        </div>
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
        {error && <p className="section-body error-text" role="alert">{error}</p>}
        {milestones.length === 0 && <p className={styles.statusBody}>暂无已安排的履约节点。</p>}
        <ol className={styles.milestones}>
          {milestones.map((milestone) => {
            return (
              <li key={milestone.key}>
                <span className={styles.milestoneMarker} data-confirmed={Boolean(milestone.confirmed_at)}>
                  {milestone.confirmed_at ? <Check size={14} aria-hidden="true" /> : <span />}
                </span>
                <div>
                  <strong>{milestone.label}</strong>
                  {milestone.notes && <p className={styles.secondary}>{milestone.notes}</p>}
                  {milestone.scheduled_at && <time className={styles.secondary} dateTime={milestone.scheduled_at}>计划日期 {milestone.scheduled_at.slice(0, 10)}</time>}
                  {milestone.confirmed_at && <time className={styles.secondary} dateTime={milestone.confirmed_at}>记录于 {dateTime.format(new Date(milestone.confirmed_at))} 北京时间</time>}
                  {order && !milestone.confirmed_at && <Button size="sm" variant="ghost" onClick={() => confirmMilestone(milestone.key)}
                    aria-label={`确认节点 ${milestone.label}`}>确认节点</Button>}
                </div>
                {order && <Badge tone={milestone.confirmed_at ? "accent" : "neutral"}>{milestone.confirmed_at ? "已确认" : "计划"}</Badge>}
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
        </section>
        <section className="panel">
          <div className="panel-heading">
            <h2><ClipboardCheck size={18} aria-hidden="true" /> 到港复盘</h2>
          </div>
          {order?.nodes.at(-1)?.confirmed_at ? <div className="section-body">
            <p className="muted">核对计划与已确认节点、异常费用和客户沟通，记录可复用的处理经验。</p>
            <ReviewCardForm key={order.id} cardId={`review-${order.id}`} existing={knowledgeCards.find(({ id }) => id === `review-${order.id}`)}
              tags={order.review_tags ?? sceneTags(mode, order.product.pol, order.product.pod)} />
          </div> : <p className={styles.statusBody}>{order ? "确认提货或交付节点后可记录履约复盘。" : "成交后可记录履约复盘。"}</p>}
        </section>
      </div>
    </div>
  );
}
