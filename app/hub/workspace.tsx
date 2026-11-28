"use client";

import { ArrowRight, BookOpen, ExternalLink, Plane, Plus, Ship, Trash2 } from "lucide-react";
import { useState } from "react";

import { Badge, Button, Dialog, Tabs } from "@/components/ui";
import { getActiveExternalRoutes, removeExternalRoute, useLocalAssets } from "@/lib/local-store";
import type { KnowledgeCard, RouteProduct } from "@/shared/schema";

import styles from "../workspace-modules.module.css";
import { ExternalRouteForm } from "./external-route-form";

const tierNames = {
  own_advantage: "自有优势",
  external_partner: "外部合作",
  standard_high_cost: "常规运价",
} satisfies Record<RouteProduct["resource_tier"], string>;

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

type HubWorkspaceProps = {
  products: RouteProduct[];
  cards: KnowledgeCard[];
};

export function HubWorkspace({ products, cards }: HubWorkspaceProps) {
  const { externalRoutes, knowledgeCards } = useLocalAssets();
  const [tab, setTab] = useState("routes");
  const [showForm, setShowForm] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<RouteProduct | null>(null);
  const [notice, setNotice] = useState("");
  const routes = [...externalRoutes, ...products];
  const allCards = [...knowledgeCards, ...cards];
  const activeExternalIds = new Set(getActiveExternalRoutes(externalRoutes).map((route) => route.id));

  function deleteRoute() {
    if (!pendingRemoval) return;
    try {
      removeExternalRoute(pendingRemoval.id);
      setNotice("已删除外部航线。");
    } catch {
      setNotice("删除未完成，请检查浏览器存储权限。");
    }
    setPendingRemoval(null);
  }

  return (
    <>
      <div className={styles.toolbar}>
        <Tabs
          value={tab}
          onChange={setTab}
          label="资源库视图"
          items={[
            { value: "routes", label: `航线资源 ${routes.length}` },
            { value: "cards", label: `知识卡 ${allCards.length}` },
          ]}
        />
        <Button onClick={() => setShowForm(true)}>
          <Plus size={16} aria-hidden="true" /> 录入外部航线
        </Button>
      </div>
      {notice && <p className={styles.notice} role="status">{notice}</p>}

      {tab === "routes" ? (
        <section className="panel" aria-label="航线运价">
          <div className="table-wrap" tabIndex={0} aria-label="航线运价表">
            <table className={`data-table ${styles.routeTable}`}>
              <thead>
                <tr>
                  <th scope="col">航线与服务</th><th scope="col">ETD / ETA</th><th scope="col">截单 / 截关</th>
                  <th scope="col">规格 · 时效</th><th scope="col">指导价 (USD)</th>
                  <th scope="col">运价有效至</th><th scope="col">来源</th>
                  {externalRoutes.length > 0 && <th scope="col">操作</th>}
                </tr>
              </thead>
              <tbody>
                {routes.map((route) => {
                  const ModeIcon = route.transport_mode === "air" ? Plane : Ship;
                  const isExternal = route.resource_tier === "external_partner";
                  return (
                    <tr key={route.id}>
                      <td>
                        <strong className={styles.routeCode}>
                          <ModeIcon size={15} aria-hidden="true" /> {route.pol} <ArrowRight size={13} aria-hidden="true" /> {route.pod}
                        </strong>
                        <span className={styles.secondary}>{route.carrier_service}</span>
                        {isExternal && <span className={styles.secondary}>{route.supplier_code}</span>}
                      </td>
                      <td className={styles.numerals}>
                        <time dateTime={route.etd}>{route.etd}</time>
                        <span className={styles.secondary}><time dateTime={route.eta}>{route.eta}</time></span>
                      </td>
                      <td className={styles.numerals}><time dateTime={route.cut_off}>{route.cut_off}</time></td>
                      <td>
                        <strong>{route.unit_type}</strong>
                        <span className={styles.secondary}>{route.transit_days} 天</span>
                      </td>
                      <td className={styles.numerals}>
                        <strong>{usd.format(route.guide_quote_usd)}</strong>
                        {isExternal && <span className={styles.secondary}>内部成本 {usd.format(route.cost_floor_usd)}</span>}
                      </td>
                      <td className={styles.numerals}>
                        <time dateTime={route.valid_until}>{route.valid_until}</time>
                        {isExternal && !activeExternalIds.has(route.id) && (
                          <span className={styles.secondary}>已过期</span>
                        )}
                      </td>
                      <td>
                        <Badge tone={isExternal ? "accent" : "neutral"}>{isExternal ? "商务新录入" : "示例产品"}</Badge>
                        <span className={styles.secondary}>{tierNames[route.resource_tier]}</span>
                      </td>
                      {externalRoutes.length > 0 && (
                        <td>
                          {isExternal && (
                            <Button
                              size="sm"
                              variant="ghost"
                              title="删除外部航线"
                              aria-label={`删除 ${route.pol} 至 ${route.pod} 外部航线`}
                              onClick={() => setPendingRemoval(route)}
                            >
                              <Trash2 size={15} aria-hidden="true" />
                            </Button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className={styles.knowledgeGrid} aria-label="知识卡">
          {allCards.map((card) => (
            <article className={`panel ${styles.knowledgeCard}`} key={card.id}>
              <div className={styles.knowledgeHeader}>
                <BookOpen size={18} aria-hidden="true" />
                <h2>{card.title}</h2>
                {card.source_type === "user_review" && <Badge tone="accent">来自你的复盘经验</Badge>}
              </div>
              <p className={styles.knowledgeSummary}>{card.summary}</p>
              <details className={styles.cardDetails}>
                <summary>业务要点</summary>
                <p>{card.content}</p>
              </details>
              <div className={styles.knowledgeLinks}>
                {card.official_url && (
                  <a className="inline-action" href={card.official_url} target="_blank" rel="noreferrer">
                    官方来源 <ExternalLink size={13} aria-hidden="true" />
                  </a>
                )}
                {card.zhihu_url && (
                  <a className="inline-action" href={card.zhihu_url} target="_blank" rel="noreferrer">
                    {card.zhihu_url.includes("/search?") ? "知乎搜索" : "知乎经验"}
                    <ExternalLink size={13} aria-hidden="true" />
                  </a>
                )}
              </div>
            </article>
          ))}
        </section>
      )}

      <Dialog open={showForm} onClose={() => setShowForm(false)} title="录入外部航线">
        {showForm && <ExternalRouteForm
          onCancel={() => setShowForm(false)}
          onSave={() => {
            setTab("routes");
            setShowForm(false);
            setNotice("外部航线已入库。");
          }}
        />}
      </Dialog>
      <Dialog open={pendingRemoval !== null} onClose={() => setPendingRemoval(null)} title="删除外部航线">
        <p>删除 {pendingRemoval?.pol} 至 {pendingRemoval?.pod} 的商务录入记录？</p>
        <div className={styles.formActions}>
          <Button variant="secondary" onClick={() => setPendingRemoval(null)}>取消</Button>
          <Button variant="danger" onClick={deleteRoute}>删除</Button>
        </div>
      </Dialog>
    </>
  );
}
