import { OrderTimeline } from "./order-timeline";
import { CensusTrend } from "./census-trend";

export default async function TimelinePage({ searchParams }: { searchParams: Promise<{ order?: string | string[] }> }) {
  const { order } = await searchParams;
  return (
    <>
      <header className="page-heading">
        <h1>履约时间线</h1>
        <p>查看已确认订单的运输节点与到港复盘</p>
      </header>
      <OrderTimeline initialOrder={typeof order === "string" ? order : undefined} />
      <CensusTrend />
    </>
  );
}
