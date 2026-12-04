import { useState } from "react";
import type { RouteProduct } from "@/shared/schema";
import hub from "./hub.module.css";

export function RouteComparison({ routes }: { routes: RouteProduct[] }) {
  const [price, setPrice] = useState(false);
  const groups = new Map<string, RouteProduct[]>();
  for (const route of routes) {
    const unit = !price ? "天" : route.transport_mode === "air" ? "USD/kg" : `USD/${route.unit_type}`;
    if (!groups.has(unit)) groups.set(unit, []);
    groups.get(unit)!.push(route);
  }
  const value = (route: RouteProduct) => price ? route.guide_quote_usd : route.transit_days;
  return <aside className={`panel ${hub.comparison}`} aria-label="航线对比">
    <h2>航线对比</h2>
    <div className={hub.segment} role="group" aria-label="对比指标">
      <button type="button" aria-pressed={!price} onClick={() => setPrice(false)}>时效（天）</button>
      <button type="button" aria-pressed={price} onClick={() => setPrice(true)}>运价（USD）</button>
    </div>
    {[...groups].map(([unit, group]) => {
      const max = Math.max(...group.map(value));
      return <div key={unit} className={hub.barGroup}>
        <div className={hub.scale}><span>0</span><b>{unit}</b><span>{max}</span></div>
        {group.map(route => <div className={hub.barRow} key={route.id}>
          <span>{route.carrier_service}<small>{route.pol} → {route.pod}</small></span>
          <span className={hub.track} aria-hidden="true"><i style={{ width: `${max ? 100 * value(route) / max : 0}%` }} /></span>
          <b>{value(route)}</b>
        </div>)}
      </div>;
    })}
    {!routes.length && <p className="muted">没有可对比的航线。</p>}
  </aside>;
}
