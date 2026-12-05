"use client";

import Link from "next/link";
import { ArrowDown, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { RouteProduct } from "@/shared/schema";
import { createGlobe, loadGlobe } from "./globe-engine";
import styles from "./home.module.css";

type Rate = Pick<RouteProduct, "id" | "pol" | "pod" | "transport_mode" | "carrier_service" | "unit_type" | "guide_quote_usd" | "etd" | "transit_days" | "valid_until">;
type Coordinate = [longitude: number, latitude: number];
const businessDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" });
const terminals: Partial<Record<string, Coordinate>> = {
  CNYTN: [114.28, 22.58], USLAX: [-118.26, 33.74], USLGB: [-118.21, 33.75],
  USNYC: [-74.04, 40.67], SZX: [113.81, 22.64], HKG: [113.92, 22.31], LAX: [-118.41, 33.94],
};
export type Lane = { key: string; pol: string; pod: string; air: boolean; start?: Coordinate; end?: Coordinate; rates: Rate[] };

function GlobeMap({ lanes, lane, select, onViewQuotes, today }: {
  lanes: Lane[]; lane: Lane; select: (key: string) => void; onViewQuotes: () => void; today: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const globe = useRef<ReturnType<typeof createGlobe> | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const element = host.current!;
    let disposed = false, started = false, visible = false;
    let context: WebGL2RenderingContext | null = null;
    const playback = () => globe.current?.visible(visible && !document.hidden);
    function release() {
      globe.current?.destroy();
      globe.current = null;
      context?.canvas.removeEventListener("webglcontextlost", fallback);
      context?.getExtension("WEBGL_lose_context")?.loseContext();
      context = null;
      element.replaceChildren();
    }
    function fallback() { release(); if (!disposed) setReady(false); }
    async function init() {
      try {
        context = document.createElement("canvas").getContext("webgl2", { alpha: true, antialias: true });
        if (!context) return;
        await loadGlobe();
        if (disposed || !context) return;
        context.canvas.addEventListener("webglcontextlost", fallback);
        globe.current = createGlobe(element, context, lanes, select);
        setReady(true);
        playback();
      } catch { fallback(); }
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !started) { started = true; void init(); }
      playback();
    });
    observer.observe(element);
    const resize = new ResizeObserver(() => globe.current?.size());
    resize.observe(element);
    document.addEventListener("visibilitychange", playback);
    return () => {
      disposed = true;
      observer.disconnect();
      resize.disconnect();
      document.removeEventListener("visibilitychange", playback);
      release();
    };
  }, [lanes, select]);
  useEffect(() => { if (ready) globe.current?.show(lane); }, [ready, lane]);
  const lowest = lane.rates.reduce((best, rate) => rate.guide_quote_usd < best.guide_quote_usd ? rate : best);
  return <figure className={styles.map}>
    <div className={styles.viewport} data-ready={ready}>
      <div id="route-globe" className={styles.globe} ref={host} role="group" tabIndex={ready ? 0 : undefined}
        aria-label={ready ? "三维航线地球，方向键旋转，Home 键复位" : "太平洋航线底图"}
        onKeyDown={event => {
          if (!globe.current) return;
          const deltas: Record<string, [number, number]> = { ArrowLeft: [-9, 0], ArrowRight: [9, 0], ArrowUp: [0, 7], ArrowDown: [0, -7] };
          if (event.key === "Home") globe.current.reset();
          else if (deltas[event.key]) globe.current.turn(...deltas[event.key]);
          else return;
          event.preventDefault();
        }} />
    </div>
    <figcaption>
      <div className={styles.mapLegend}><span>海运港口</span><span>空运机场</span>
        {ready && <button type="button" onClick={() => globe.current?.reset()}><RotateCcw size={14} />复位视角</button>}
      </div>
      <div className={styles.mapQuote}>
        <p role="status"><strong>{lane.pol} → {lane.pod}</strong>
          <span>参考起价 {lowest.guide_quote_usd.toLocaleString("en-US")} USD/{lane.air ? "kg" : lowest.unit_type}
            {lowest.valid_until < today ? " · 已过期" : ""}</span>
        </p>
        <button type="button" onClick={onViewQuotes}>查看报价 <ArrowDown size={14} aria-hidden="true" /></button>
      </div>
    </figcaption>
  </figure>;
}

export function RouteNetwork({ rates }: { rates: Rate[] }) {
  const lanes = useMemo(() => {
    const groups = new Map<string, Lane>();
    for (const rate of rates) {
      const { pol, pod, transport_mode } = rate;
      const key = [transport_mode, pol, pod].join(":");
      const lane = groups.get(key) ?? { key, pol, pod, air: transport_mode === "air", start: terminals[pol], end: terminals[pod], rates: [] };
      lane.rates.push(rate);
      groups.set(key, lane);
    }
    return [...groups.values()];
  }, [rates]);
  const [key, setKey] = useState(lanes[0]?.key);
  const [today, setToday] = useState("");
  useEffect(() => setToday(businessDate.format(new Date())), []);
  const quoteHeading = useRef<HTMLHeadingElement>(null);
  const lane = lanes.find(l => l.key === key) ?? lanes[0];
  if (!lane) return <p>暂无航线产品。</p>;
  const ocean = rates.filter(r => r.transport_mode === "ocean").length;
  return <div className={styles.network}>
    <GlobeMap lanes={lanes} lane={lane} select={setKey} today={today} onViewQuotes={() => {
      quoteHeading.current?.focus({ preventScroll: true });
      quoteHeading.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }} />
    <div className={styles.quotes}>
      <dl className={styles.totals}>{[["航线产品", rates.length], ["起讫线路", lanes.length], ["海运产品", ocean], ["空运产品", rates.length - ocean]].map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <label>起讫线路<select value={lane.key} onChange={e => setKey(e.target.value)}>
        {lanes.map(l => <option key={l.key} value={l.key}>{l.air ? "空运" : "海运"} · {l.pol} → {l.pod}</option>)}
      </select></label>
      <div aria-live="polite">
        <div className={styles.laneHead}><h3 ref={quoteHeading} tabIndex={-1}>{lane.pol} → {lane.pod}</h3><span>{lane.rates.length} 款产品</span></div>
        <table aria-label="航线产品报价"><thead><tr><th>服务</th><th>时效</th><th>指导价</th><th>预计启运</th></tr></thead>
          <tbody>{lane.rates.map(p => <tr key={p.id}>
            <td><Link href={{ pathname: "/hub", query: { mode: p.transport_mode, q: `${p.pol} ${p.pod}` } }}>{p.carrier_service} ↗</Link></td>
            <td>{p.transit_days} 天</td>
            <td><strong>{p.guide_quote_usd.toLocaleString("en-US")}</strong>
              <small>{lane.air ? `USD/kg · ${p.unit_type}` : `USD/${p.unit_type}`}</small>
              <small>{p.valid_until < today ? "已过期 · " : "有效至 "}<time dateTime={p.valid_until}>{p.valid_until}</time></small>
            </td>
            <td><time dateTime={p.etd}>{p.etd}</time></td>
          </tr>)}</tbody></table>
      </div>
    </div>
  </div>;
}
