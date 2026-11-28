import { cards, products } from "@/lib/seed-data";

import { HubWorkspace } from "./workspace";

export default function HubPage() {
  return (
    <>
      <header className="page-heading">
        <h1>知识与外部资源库</h1>
        <p>航线、商务运价与美线业务知识</p>
      </header>
      <HubWorkspace products={products} cards={cards} />
    </>
  );
}
