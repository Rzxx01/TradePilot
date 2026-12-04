import { cards, products, zhihuAnchors } from "@/lib/seed-data";
import { routePrefill } from "@/lib/desk-business";

import { HubWorkspace } from "./workspace";
import { CensusTrend } from "./census-trend";

export const metadata = { title: "知识与外部资源库", icons: { icon: "/assets/tradepilot.png" } };

export default async function HubPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const initialCard = typeof query.card === "string" ? query.card : undefined;
  const prefill = routePrefill(query);
  return (
    <>
      <header className="page-heading">
        <h1>知识与外部资源库</h1>
        <p>航线、商务运价与美线业务知识</p>
      </header>
      <HubWorkspace key={JSON.stringify([initialCard, prefill])} products={products} cards={cards}
        anchors={zhihuAnchors} initialCard={initialCard} prefill={prefill} />
      <CensusTrend />
    </>
  );
}
