import { cards, products, zhihuAnchors } from "@/lib/seed-data";
import { routePrefill } from "@/lib/desk-business";

import { HubWorkspace } from "./workspace";
import { CensusTrend } from "./census-trend";

export default async function HubPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const initialCard = typeof query.card === "string" ? query.card : undefined;
  return (
    <>
      <header className="page-heading">
        <h1>知识与外部资源库</h1>
        <p>航线、商务运价与美线业务知识</p>
      </header>
      <HubWorkspace products={products} cards={cards} anchors={zhihuAnchors} initialCard={initialCard} prefill={routePrefill(query)} />
      <CensusTrend />
    </>
  );
}
