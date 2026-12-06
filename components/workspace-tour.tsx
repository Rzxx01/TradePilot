"use client";

import { CircleHelp } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { Button, Dialog } from "@/components/ui";

type TourRoute = "desk" | "simulator" | "hub" | "timeline";
type Tour = { title: string; steps: { title: string; body: string }[] };

const skipAllKey = "tradepilot.tour.skip_all";
const tours: Record<TourRoute, Tour> = {
  desk: {
    title: "询盘工作台",
    steps: [
      { title: "贴入或切换样本", body: "在输入区粘贴客户邮件，或从测试询盘切换一条样本。" },
      { title: "看证据和成单信号", body: "解析后核对原文证据、成单评分、待确认字段和前辈怎么说。" },
      { title: "分清对外和对内", body: "双语回信用于客户沟通，协查信息和主管特批只留在内部流程。" },
    ],
  },
  simulator: {
    title: "出海实战沙盘",
    steps: [
      { title: "看 6 阶段轨迹", body: "沿着进度条完成接询盘、核货况、匹配方案、谈价、订舱和复盘。" },
      { title: "和 Jordan 对话", body: "用输入框回复采购经理，观察规则拦截，并在拦截后让 AI 帮你合规改写。" },
      { title: "结束并复盘", body: "结束演练查看客观评分、AI 带教点评、原话改写和可保存的经验卡。" },
    ],
  },
  hub: {
    title: "知识与外部资源库",
    steps: [
      { title: "粘贴同行报价", body: "在外部航线表单中粘贴报价，让 AI 先填入可识别字段。" },
      { title: "核对后保存航线", body: "人工核对港口、费用、日期、供应商范围后，再保存为本地资源。" },
      { title: "查看资源和知识卡", body: "在航线、知识卡和前辈怎么说之间切换，回到工作台继续处理。" },
    ],
  },
  timeline: {
    title: "履约时间线",
    steps: [
      { title: "选择订单或演示单", body: "从订单下拉框选择已成交订单，或载入订舱演示单。" },
      { title: "登记节点和凭据", body: "按实际时间登记履约节点和凭据，并选择凭据是否可用于对客播报。" },
      { title: "生成播报和复盘", body: "生成双语进度播报，核对计划与实际，再生成复盘和经验卡草稿。" },
    ],
  },
};

function readFlag(key: string) {
  try { return window.localStorage.getItem(key) === "1"; } catch { return false; }
}

function writeFlag(key: string) {
  try { window.localStorage.setItem(key, "1"); } catch {}
}

export function WorkspaceTour() {
  const route = usePathname().split("/")[1] as TourRoute;
  const tour = tours[route];
  const seenKey = `tradepilot.tour.${route}.seen`;
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [ready, setReady] = useState(false);
  const current = useMemo(() => tour?.steps[step], [tour, step]);

  useEffect(() => {
    setReady(true);
    setStep(0);
    setOpen(Boolean(tour && !readFlag(skipAllKey) && !readFlag(seenKey)));
  }, [route, seenKey, tour]);

  if (!tour || !ready || !current) return null;

  function finish() {
    writeFlag(seenKey);
    setOpen(false);
  }

  function skipAll() {
    writeFlag(skipAllKey);
    writeFlag(seenKey);
    setOpen(false);
  }

  return <div className="workspace-tour">
    <Button variant="ghost" size="sm" aria-haspopup="dialog" onClick={() => { setStep(0); setOpen(true); }}>
      <CircleHelp size={15} aria-hidden="true" />使用指引
    </Button>
    <Dialog open={open} onClose={() => setOpen(false)} title={`使用指引 · ${tour.title}`}>
      <div className="tour-progress" role="status" aria-live="polite">步骤 {step + 1} / {tour.steps.length}</div>
      <section className="tour-step" aria-labelledby="tour-step-title">
        <h3 id="tour-step-title">{current.title}</h3>
        <p>{current.body}</p>
      </section>
      <div className="tour-actions">
        <Button variant="secondary" size="sm" disabled={step === 0} aria-label="上一步" onClick={() => setStep((value) => value - 1)}>上一步</Button>
        {step < tour.steps.length - 1
          ? <Button size="sm" aria-label="下一步" onClick={() => setStep((value) => value + 1)}>下一步</Button>
          : <Button size="sm" aria-label="我已了解，下次不再弹出" onClick={finish}>我已了解（下次不再自动弹出）</Button>}
        <Button variant="ghost" size="sm" className="tour-skip" onClick={skipAll}>全站跳过全部引导</Button>
      </div>
    </Dialog>
  </div>;
}
