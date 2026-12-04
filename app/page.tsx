import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { cards, inquiries, products } from "@/lib/seed-data";
import { Hero } from "./_home/hero";
import { RouteNetwork } from "./_home/route-network";
import { destinations } from "./_home/destinations";
import styles from "./_home/home.module.css";

export default function Home() {
  const rates = products.map(({ id, pol, pod, transport_mode, carrier_service, transit_days, unit_type, guide_quote_usd, etd }) =>
    ({ id, pol, pod, transport_mode, carrier_service, transit_days, unit_type, guide_quote_usd, etd }));
  return <>
    <Hero />
    <section id="route-network" className={styles.band} aria-labelledby="route-heading">
      <div className={styles.sectionHead}><h2 id="route-heading">航线资源可视化</h2><Link href="/hub">全部运价 ↗</Link></div>
      <RouteNetwork rates={rates} />
    </section>
    <section className={styles.inventory} aria-labelledby="inventory-heading">
      <h2 id="inventory-heading">工作台数据</h2>
      <dl>{[["样例询盘", inquiries.length], ["航线产品", products.length], ["知识卡", cards.length]].map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </section>
    <section className={styles.band} aria-labelledby="capabilities-heading">
      <div className={styles.sectionHead}><h2 id="capabilities-heading">业务能力</h2></div>
      <div className={styles.features}>
        {destinations.map(({ href, title, english, photo }) => <Link href={href} key={href}>
          <img alt="" loading="lazy" src={`/assets/${photo}`} />
          <div><strong>{title}</strong><small lang="en">{english}</small></div><ArrowUpRight aria-hidden="true" size={19} />
        </Link>)}
      </div>
    </section>
  </>;
}
