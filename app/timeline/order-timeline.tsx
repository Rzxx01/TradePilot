"use client";

import { ArrowRight, CalendarClock, Check, ClipboardCheck, Container, FileText, Ship } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui";
import { useLocalAssets } from "@/lib/local-store";

import styles from "../workspace-modules.module.css";

const oceanMilestones = [
  { key: "booking", label: "订舱确认", notes: "核对订舱单与船期，记录截单和截关时间。" },
  { key: "empty_pickup", label: "提柜", notes: "按提箱指示安排车队、装柜与重柜返场。" },
  { key: "cutoff", label: "截关", notes: "核对补料、VGM 与码头进场截止时间。" },
  { key: "isf", label: "ISF 申报", notes: "核对申报责任人与回执，并按装船前适用时限申报。" },
  { key: "departure", label: "开船", notes: "确认实际离港时间和提单信息。" },
  { key: "arrival", label: "到港", notes: "跟进到货通知、清关放行和免堆期。" },
  { key: "delivery", label: "提货", notes: "确认提货安排、空柜归还及额外费用。" },
];

const dateTime = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Shanghai",
});

export function OrderTimeline() {
  const { orders } = useLocalAssets();
  const [orderId, setOrderId] = useState("");
  const order = orders.find((item) => item.id === orderId) ?? orders[0];
  const milestones = order
    ? order.nodes.map((node) => ({
        ...node,
        notes: null,
      }))
    : oceanMilestones.map((node) => ({ ...node, confirmed_at: null, scheduled_at: null }));

  return (
    <div className={styles.workspaceColumns}>
      <section className="panel">
        <div className="panel-heading">
          <h2><Ship size={18} aria-hidden="true" /> {order ? "订单进度" : "美线海运标准节点"}</h2>
          {order && <Badge tone="accent">演示订单</Badge>}
        </div>
        {order && (
          <div className={styles.orderRoute}>
            <label className={styles.formField}>
              订单
              <select className={styles.select} value={order.id} onChange={(event) => setOrderId(event.target.value)}>
                {orders.map((item) => <option value={item.id} key={item.id}>{item.id}</option>)}
              </select>
            </label>
            <strong className={styles.routeCode}>
              {order.product.pol} <ArrowRight size={15} aria-hidden="true" /> {order.product.pod}
            </strong>
            <span className={styles.secondary}>{order.product.carrier_service}</span>
          </div>
        )}
        {milestones.length === 0 && <p className={styles.statusBody}>暂无已安排的履约节点。</p>}
        <ol className={styles.milestones}>
          {milestones.map((milestone) => {
            const timestamp = milestone.confirmed_at ?? milestone.scheduled_at;
            return (
              <li key={milestone.key}>
                <span className={styles.milestoneMarker} data-confirmed={Boolean(milestone.confirmed_at)}>
                  {milestone.confirmed_at ? <Check size={14} aria-hidden="true" /> : <span />}
                </span>
                <div>
                  <strong>{milestone.label}</strong>
                  {timestamp ? (
                    <time className={styles.secondary} dateTime={timestamp}>{dateTime.format(new Date(timestamp))} 北京时间</time>
                  ) : <span className={styles.secondary}>{milestone.notes ?? "时间待确认"}</span>}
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
          <div className={styles.statusBody}>
            <FileText size={18} aria-hidden="true" />
            <div>
              <strong>复盘记录</strong>
              <span className={styles.secondary}>核对计划与实际节点、异常费用和客户沟通，沉淀可复用的处理经验。</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
