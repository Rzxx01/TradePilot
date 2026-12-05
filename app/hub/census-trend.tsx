import { Badge } from "@/components/ui";
import { census851762 } from "@/lib/seed-data";
import styles from "../workspace-modules.module.css";
import hub from "./hub.module.css";

type Month = (typeof census851762.months)[number];
type Metric = "import_usd" | "yoy_pct" | "share_pct";
const series = [
  { name: "自中国进口", id: "china", color: "#0754ac" },
  { name: "全球进口合计", id: "world", color: "#b6791c" },
] as const;
const money = new Intl.NumberFormat("en-US");
const axis = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
const percent = (value: number | null) => value === null ? "—" : `${value}%`;

function Trend({ months, metric, label }: { months: Month[]; metric: Metric; label: string }) {
  const plotSeries = metric === "share_pct" ? series.slice(0, 1) : series;
  const amount = (row: Month, id: typeof series[number]["id"]) => metric === "share_pct" ? row.china_share_pct : row[`${id}_${metric}`];
  const numbers = plotSeries.flatMap(({ id }) => months.map((row) => amount(row, id))).filter((value) => value !== null);
  const min = Math.min(0, ...numbers);
  const max = Math.max(0, ...numbers);
  const x = (index: number) => 42 + index * 270 / (months.length - 1);
  const y = (value: number) => 108 - (value - min) * 98 / (max - min || 1);

  return <figure className={styles.trend}>
    <figcaption>{label}</figcaption>
    <svg viewBox="0 0 320 112" role="img" aria-label={`${label}，数据详见下方月度明细`}>
      {[...new Set([min, 0, max])].map((value) => <g key={value}>
        <line x1="42" x2="312" y1={y(value)} y2={y(value)} stroke="var(--line)" />
        <text x="0" y={y(value)} dy="0.32em" fontSize="8" fill="var(--muted)">{axis.format(value)}</text>
      </g>)}
      {plotSeries.map(({ id, color }) => {
        let drawing = false;
        const path = months.map((row, index) => {
          const value = amount(row, id);
          if (value === null) { drawing = false; return ""; }
          const point = `${drawing ? "L" : "M"}${x(index)} ${y(value)}`;
          drawing = true;
          return point;
        }).join(" ");
        return <path key={id} d={path} stroke={color} strokeWidth="2" strokeDasharray={id === "world" ? "5 3" : undefined} fill="none" />;
      })}
    </svg>
    <div className={styles.trendDates}><span>{months[0].month}</span><span>{months.at(-1)?.month}</span></div>
  </figure>;
}

export function CensusTrend() {
  const { metadata, months } = census851762;
  return <section className={`panel ${hub.census}`} aria-label="美国进口趋势">
    <div className="panel-heading"><h2>美国进口趋势 · HS {metadata.commodity}</h2><Badge tone={months.length ? "accent" : "warning"}>
      {months.length ? "官方数据" : "待数据"}</Badge></div>
    <div className="section-body">
      {months.length === 0 ? <p className="muted">等待经核验的 Census 月度观测值。</p> : <>
        <p className={styles.trendLegend}>{series.map(s => <span key={s.id} style={{ color: s.color }}>{s.id === "china" ? "━" : "┄"} {s.name}</span>)}</p>
        <div className={hub.plots}>
        <Trend months={months} metric="import_usd" label="进口额（USD）" />
        <Trend months={months} metric="yoy_pct" label="同比（%）" />
        <Trend months={months} metric="share_pct" label="中国占全球进口比重（%）" />
        </div>
        <details>
          <summary>24 个月月度明细</summary>
          <div className="table-wrap" tabIndex={0} aria-label="24 个月月度明细表">
            <table className="data-table"><thead><tr><th scope="col">月份</th><th scope="col">中国（USD）</th><th scope="col">全球（USD）</th><th scope="col">中国占比</th><th scope="col">中国同比</th><th scope="col">全球同比</th></tr></thead>
              <tbody>{months.map((row) => <tr key={row.month}><th scope="row">{row.month}</th>
                <td>{money.format(row.china_import_usd)}</td><td>{money.format(row.world_import_usd)}</td>
                <td>{percent(row.china_share_pct)}</td><td>{percent(row.china_yoy_pct)}</td><td>{percent(row.world_yoy_pct)}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </details>
      </>}
      <details className={styles.censusSource}><summary>来源与统计口径</summary>
        <p>{metadata.method}</p>
        {metadata.retrieved_at && <p>采集日期 <time dateTime={metadata.retrieved_at}>{metadata.retrieved_at.slice(0, 10)}</time></p>}
        <a href={metadata.source_url} className="inline-action" target="_blank" rel="noreferrer">{metadata.source}</a>
      </details>
    </div>
  </section>;
}
