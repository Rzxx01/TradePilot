import { Globe2 } from "lucide-react";
import { inquiries, products, zhihuAnchors } from "@/lib/seed-data";
import { DeskWorkspace } from "./workspace";

export const metadata = { title: "询盘工作台" };

export default function DeskPage() {
  return (
    <>
      <header className="page-heading">
        <div><h1>询盘工作台</h1><p>处理海外询盘，核对货运资料与可用运力。</p></div>
        <span className="page-meta"><Globe2 size={15} /> 中国 → 美国</span>
      </header>
      <DeskWorkspace inquiries={inquiries} products={products} anchors={zhihuAnchors} />
    </>
  );
}
