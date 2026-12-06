"use client";

import { ArrowRight, BookOpen, Plane, Plus, Ship, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Badge, Button, Dialog, Tabs } from "@/components/ui";
import { ZhihuResults } from "@/components/zhihu-results";
import { MascotBadge } from "@/components/mascot-badge";
import { insertEnglishSnippet, readDeskSession, writeDeskSession } from "@/lib/desk-draft";
import type { RoutePrefill } from "@/lib/desk-business";
import { removeExternalRoute, useLocalAssets } from "@/lib/local-store";
import type { ZhihuAnchor } from "@/lib/seed-data";
import type { KnowledgeCard, RouteProduct } from "@/shared/schema";

import styles from "../workspace-modules.module.css";
import hub from "./hub.module.css";
import { RouteComparison } from "./route-comparison";
import { KnowledgeGallery } from "./knowledge-gallery";
import { ExternalRouteForm } from "./external-route-form";

const tierNames = {
  own_advantage: "自有优势",
  external_partner: "外部合作",
  standard_high_cost: "常规运价",
} satisfies Record<RouteProduct["resource_tier"], string>;

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const businessDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" });

type HubWorkspaceProps = {
  products: RouteProduct[];
  cards: KnowledgeCard[];
  anchors: ZhihuAnchor[];
  initialCard?: string;
  initialView: "cards" | "routes";
  initialMode: "all" | "air" | "ocean";
  initialSearch: string;
  prefill?: RoutePrefill;
};

export function HubWorkspace({ products, cards, anchors, initialCard, initialView, initialMode, initialSearch, prefill }: HubWorkspaceProps) {
  const { externalRoutes, knowledgeCards } = useLocalAssets();
  const [tab, setTab] = useState(initialView);
  const [linkedCard, setLinkedCard] = useState(initialCard);
  const [cardId, setCardId] = useState<string>();
  const [galleryTools, setGalleryTools] = useState<HTMLDivElement | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const knowledge = useRef<HTMLElement>(null);
  useEffect(() => setDraft(readDeskSession()?.draft?.en ?? null), []);
  const [showForm, setShowForm] = useState(Boolean(prefill));
  const [pendingRemoval, setPendingRemoval] = useState<RouteProduct | null>(null);
  const [notice, setNotice] = useState("");
  const routes = [...externalRoutes, ...products];
  const allCards = [...knowledgeCards].reverse().concat(cards);
  const card = allCards.find(item => item.id === cardId);
  const activeAnchor = card && (anchors.find(anchor => anchor.card_id === card.id)
    ?? anchors.find(anchor => anchor.id === (card.tags.includes("海运") || card.tags.includes("ocean") ? "ocean-cutoff-vgm-si-cy" : "terminals")));
  const [mode, setMode] = useState<string>(initialMode);
  const [search, setSearch] = useState(initialSearch);
  const keywords = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visibleRoutes = routes.filter(route => {
    if (mode !== "all" && route.transport_mode !== mode) return false;
    const text = [route.pol, route.pod, route.carrier_service, route.supplier_code, route.unit_type, tierNames[route.resource_tier]]
      .join(" ").toLowerCase();
    return keywords.every(keyword => text.includes(keyword));
  });
  const today = businessDate.format(new Date());

  function switchTab(next: typeof tab) {
    const url = new URL(window.location.href);
    if (next === "routes" && !url.searchParams.has("card")) url.searchParams.delete("view");
    else url.searchParams.set("view", next);
    window.history.replaceState(null, "", url);
    setTab(next);
    if (next === "routes") setLinkedCard(undefined);
  }

  function clearFilters() {
    const url = new URL(window.location.href);
    if (!prefill) url.searchParams.delete("mode");
    url.searchParams.delete("q");
    window.history.replaceState(null, "", url);
    setMode("all");
    setSearch("");
  }

  function scrollToExperience() {
    knowledge.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }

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
      <div className={hub.toolbar} data-view={tab} data-tour-target="hub-views">
        <Tabs
          value={tab}
          onChange={switchTab}
          label="资源库视图"
          items={[
            { value: "routes", label: `航线资源 ${routes.length}` },
            { value: "cards", label: `知识卡 ${allCards.length}` },
          ]}
        />
        <Button data-tour-target="hub-route-entry" onClick={() => setShowForm(true)}>
          <Plus size={16} aria-hidden="true" /> 录入外部航线
        </Button>
        <div className={hub.galleryTools} ref={setGalleryTools} />
      </div>
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      {prefill && !showForm && <Link className="inline-action" href="/desk">返回工作台重查航线 <ArrowRight size={14} aria-hidden="true" /></Link>}

      {tab === "routes" ? (
        <section aria-label="航线运价">
          <div className={hub.filters} data-tour-target="hub-compare">
            <label>运输方式 <select value={mode} onChange={e => setMode(e.target.value)}>
              <option value="all">全部航线</option><option value="ocean">海运</option><option value="air">空运</option>
            </select></label>
            <input aria-label="搜索航线" placeholder="搜索港口、服务或供应商" type="search" value={search} onChange={e => setSearch(e.target.value)} />
            {(mode !== "all" || search) && <Button variant="secondary" size="sm" onClick={clearFilters}>清空筛选</Button>}
          </div>
          <div className={hub.rateLayout}>
            <div className={`panel table-wrap ${hub.register}`} tabIndex={0} aria-label="航线运价表">
              <table role="table" className={`data-table ${hub.routeTable}`}>
                <thead role="rowgroup">
                  <tr role="row">
                    <th role="columnheader" scope="col">航线与服务</th><th role="columnheader" scope="col">ETD / ETA</th><th role="columnheader" scope="col">截单 / 截关</th>
                    <th role="columnheader" scope="col">规格 · 时效</th><th role="columnheader" scope="col">指导价 (USD)</th>
                    <th role="columnheader" scope="col">运价有效至</th><th role="columnheader" scope="col">来源</th>
                    {externalRoutes.length > 0 && <th role="columnheader" scope="col">操作</th>}
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {visibleRoutes.map((route, index) => {
                    const ModeIcon = route.transport_mode === "air" ? Plane : Ship;
                    const isExternal = route.resource_tier === "external_partner";
                    return (
                      <tr role="row" key={route.id} data-tour-target={index === 0 ? "hub-route-table" : undefined}>
                        <td role="cell" data-label="航线与服务">
                          <strong className={styles.routeCode}>
                            <ModeIcon size={15} aria-hidden="true" /> {route.pol} <ArrowRight size={13} aria-hidden="true" /> {route.pod}
                          </strong>
                          <span className={styles.secondary}>{route.carrier_service}</span>
                          {isExternal && <span className={styles.secondary}>{route.supplier_code}</span>}
                        </td>
                        <td role="cell" data-label="ETD / ETA" className={styles.numerals}>
                          <time dateTime={route.etd}>{route.etd}</time>
                          <span className={styles.secondary}><time dateTime={route.eta}>{route.eta}</time></span>
                        </td>
                        <td role="cell" data-label="截单 / 截关" className={styles.numerals}><time dateTime={route.cut_off}>{route.cut_off}</time></td>
                        <td role="cell" data-label="规格 · 时效">
                          <strong>{route.unit_type}</strong>
                          <span className={styles.secondary}>{route.transit_days} 天</span>
                        </td>
                        <td role="cell" data-label="指导价 (USD)" className={styles.numerals}>
                          <strong>{usd.format(route.guide_quote_usd)}</strong>
                          {isExternal && <span className={styles.secondary}>内部成本 {usd.format(route.cost_floor_usd)}</span>}
                        </td>
                        <td role="cell" data-label="运价有效至" className={styles.numerals}>
                          <time dateTime={route.valid_until}>{route.valid_until}</time>
                          {route.valid_until < today && (
                            <span className={hub.expired}>已过期</span>
                          )}
                        </td>
                        <td role="cell" data-label="来源">
                          <Badge tone={isExternal ? "accent" : "neutral"}>{isExternal ? "商务新录入" : "示例产品"}</Badge>
                          <span className={styles.secondary}>{tierNames[route.resource_tier]}</span>
                        </td>
                        {externalRoutes.length > 0 && (
                          <td role="cell" data-label="操作">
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
              {!visibleRoutes.length && <p className="section-body muted" data-tour-target="hub-route-table">没有匹配的航线。</p>}
            </div>
            <RouteComparison routes={visibleRoutes} today={today} />
          </div>
        </section>
      ) : (
        <div className={hub.library}>
          <KnowledgeGallery tools={galleryTools} cards={allCards} initialCard={linkedCard} onExperience={id => {
            setCardId(id);
            requestAnimationFrame(scrollToExperience);
          }} />
          <section className="panel" aria-label="前辈怎么说" ref={knowledge}>
            <div className="panel-heading" data-tour-target="hub-knowledge"><h2><BookOpen size={17} aria-hidden="true" /> 前辈怎么说</h2><MascotBadge pose="scan" /></div>
            <div className="section-body">
              {activeAnchor ? <ZhihuResults key={activeAnchor.id} anchor={activeAnchor} canAdopt={draft !== null}
                draft={draft ?? ""} onAdopt={(snippet) => {
                  const session = readDeskSession();
                  if (!session?.draft) return "当前没有英文草稿，请先在工作台解析询盘。";
                  const en = insertEnglishSnippet(session.draft.en, snippet);
                  if (!writeDeskSession({ ...session, draft: { ...session.draft, en } })) return "当前浏览器无法保存草稿，请在工作台采纳。";
                  setDraft(en);
                  return "已写入工作台的英文草稿。";
                }} /> : <p className="muted">从知识卡选择一个问题。</p>}
              {activeAnchor && <Link href="/desk" className="inline-action">返回工作台 <ArrowRight size={13} aria-hidden="true" /></Link>}
            </div>
          </section>
        </div>
      )}

      <Dialog open={showForm} onClose={() => setShowForm(false)} title="录入外部航线">
        {showForm && <ExternalRouteForm
          prefill={prefill}
          onCancel={() => setShowForm(false)}
          onSave={() => {
            switchTab("routes");
            clearFilters();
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
