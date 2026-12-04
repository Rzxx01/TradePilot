import { cards, products, zhihuAnchors } from "@/lib/seed-data";
import { routePrefill } from "@/lib/desk-business";

import { HubWorkspace } from "./workspace";
import { CensusTrend } from "./census-trend";
import { WorkspaceFooter, WorkspaceHeading } from "@/components/workspace-heading";

export const metadata = { title: "知识与外部资源库", icons: { icon: "/assets/tradepilot.png" } };

export default async function HubPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const initialCard = typeof query.card === "string" ? query.card : undefined;
  const prefill = routePrefill(query);
  return (
    <>
      <WorkspaceHeading english="Resource hub" title="知识与外部资源库"><p>航线、商务运价与美线业务知识</p></WorkspaceHeading>
      <HubWorkspace key={JSON.stringify([initialCard, prefill, query.view])} initialCards={query.view === "cards"} products={products} cards={cards}
        anchors={zhihuAnchors} initialCard={initialCard} prefill={prefill} />
      <CensusTrend />
      <WorkspaceFooter />
    </>
  );
}
