import { scenario, operationNames } from "@/lib/state-machine";
import { cards } from "@/lib/seed-data";
import { sceneTags } from "@/lib/fulfillment";
import Link from "next/link";
import { SimulatorWorkspace } from "./workspace";

export const metadata = { title: "出海实战沙盘", icons: { icon: "/assets/tradepilot.png" } };

export default function SimulatorPage() {
  return <>
    <header className="page-heading">
      <div><h1>出海实战沙盘</h1><p>{scenario.title} · 盐田 → 洛杉矶 · 1 × 40HQ</p></div>
      <div><p>演练业务日 {scenario.as_of}</p><Link href="/simulator/cases" className="inline-action">B03 压力验收</Link></div>
    </header>
    <SimulatorWorkspace
      opening={scenario.opening_en} stages={scenario.stages.map(({ id, title }) => ({ id, title }))}
      operationNames={operationNames}
      reviewTags={sceneTags("ocean", "CNYTN", "USLAX", "851762")}
      knowledge={Object.fromEntries(cards.filter(({ id }) => scenario.scorecard.card_ids.includes(id)).map(({ id, title }) => [id, title]))}
    />
  </>;
}
