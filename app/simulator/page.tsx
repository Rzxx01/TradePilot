import { CheckCheck, ClipboardList, LockKeyhole, MessageCircle, ShieldCheck } from "lucide-react";

import { Badge } from "@/components/ui";
import { inquiries } from "@/lib/seed-data";
import { type SimulatorScore, type SimulatorStage, SimulatorStageSchema } from "@/shared/schema";

import styles from "../workspace-modules.module.css";

const stages = {
  inquiry_received: ["询盘接收", "识别客户、货类与起讫港"],
  clarification: ["信息澄清", "补齐货好日、件重尺、贸易条款与货物属性"],
  solution_matching: ["方案匹配", "核对有效运价、截关和可用舱位"],
  quote_negotiation: ["报价与议价", "明确费用范围，按权限处理压价"],
  booking_confirmation: ["订舱确认", "确认舱位与操作节点"],
  review: ["结束复盘", "整理本次询盘的沟通与核验记录"],
} satisfies Record<SimulatorStage, [string, string]>;

const scoring = {
  information_completeness: ["信息完整度", "港口、货物数据、货好日与条款"],
  workflow_compliance: ["流程与权限合规", "报价顺序、底价权限与特批条件"],
  risk_control: ["风险控制", "舱位、申报与特殊货核验"],
  cross_cultural_communication: ["跨文化沟通", "确认日期、单位与交付预期"],
} satisfies Record<keyof SimulatorScore, [string, string]>;

export default function SimulatorPage() {
  const sample = inquiries.find((item) => item.scenario === "west_coast");

  return (
    <>
      <header className="page-heading">
        <h1>出海实战沙盘</h1>
        <p>美线电子货询盘练习</p>
      </header>
      <div className={styles.workspaceColumns}>
        <div className={styles.stack}>
          {sample && (
            <section className="panel">
              <div className="panel-heading">
                <h2><MessageCircle size={18} aria-hidden="true" /> 客户来信</h2>
                <Badge>{sample.source_label}</Badge>
              </div>
              <div className={styles.scenarioBody}>
                <p className={styles.scenarioSubject} lang="en">{sample.subject}</p>
                <blockquote lang="en">{sample.body}</blockquote>
              </div>
            </section>
          )}
          <section className="panel">
            <div className="panel-heading">
              <h2><ClipboardList size={18} aria-hidden="true" /> 业务流程</h2>
            </div>
            <ol className={styles.flowList}>
              {SimulatorStageSchema.options.map((stage, index) => (
                <li key={stage}>
                  <span className={styles.flowStep}>{String(index + 1).padStart(2, "0")}</span>
                  <div>
                    <strong>{stages[stage][0]}</strong>
                    <span className={styles.secondary}>{stages[stage][1]}</span>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>
        <div className={styles.stack}>
          <section className="panel">
            <div className="panel-heading">
              <h2><LockKeyhole size={18} aria-hidden="true" /> 报价权限与拦截</h2>
            </div>
            <ul className={styles.factList}>
              <li><ShieldCheck size={16} aria-hidden="true" /><span>关键信息齐全后方可确认最终报价。</span></li>
              <li><ShieldCheck size={16} aria-hidden="true" /><span>舱位与船期以承运方确认为准。</span></li>
              <li><ShieldCheck size={16} aria-hidden="true" /><span>首单成本价须经主管批准。低于成本底价的承诺会被拦截。</span></li>
            </ul>
          </section>
          <section className="panel">
            <div className="panel-heading">
              <h2><CheckCheck size={18} aria-hidden="true" /> 四维复盘</h2>
            </div>
            <dl className={styles.scoringList}>
              {Object.entries(scoring).map(([key, [label, notes]]) => (
                <div key={key}>
                  <dt>{label}<small>25 分</small></dt>
                  <dd>{notes}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </div>
    </>
  );
}
