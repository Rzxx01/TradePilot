import { cards, products, zhihuAnchors } from "@/lib/seed-data";

import { HubWorkspace } from "./workspace";

export default async function HubPage({ searchParams }: { searchParams: Promise<{ card?: string | string[] }> }) {
  const { card } = await searchParams;
  const initialCard = cards.find(({ id }) => id === card)?.id;
  return (
    <>
      <header className="page-heading">
        <h1>知识与外部资源库</h1>
        <p>航线、商务运价与美线业务知识</p>
      </header>
      <HubWorkspace products={products} cards={cards} anchors={zhihuAnchors} initialCard={initialCard} />
    </>
  );
}
