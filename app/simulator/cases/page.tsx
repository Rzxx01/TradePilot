import Link from "next/link";
import { readSimulatorCases } from "@/lib/simulator-cases";
import { CaseWorkspace } from "./workspace";

export const metadata = { title: "沙盘压力验收", icons: { icon: "/assets/tradepilot.png" } };

export default function SimulatorCasesPage() {
  return <>
    <header className="page-heading">
      <div><h1>沙盘压力验收</h1><p>每次按所选用例的指定货况和阶段独立运行一轮。</p></div>
      <Link href="/simulator" className="inline-action">返回主场景</Link>
    </header>
    <CaseWorkspace cases={readSimulatorCases()} />
  </>;
}
