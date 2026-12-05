"use client";

import Link from "next/link";
import { BookOpen, ClipboardList, MessageCircle, Send, ShieldAlert } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Badge, Button, Textarea } from "@/components/ui";
import { ReviewCardForm, ReviewCards } from "@/components/review-card";
import { matchingReviews } from "@/lib/fulfillment";
import { useLocalAssets } from "@/lib/local-store";
import type { SimulatorResult } from "@/app/api/simulator/route";
import type { Exercise, Operation, SimulatorAction } from "@/lib/state-machine";
import styles from "./workspace.module.css";

type Props = {
  opening: string;
  stages: { id: string; title: string }[];
  operationNames: Record<Operation, string>;
  knowledge: Record<string, string>;
  reviewTags: string[];
};
const missingNames: Record<string, string> = {
  pieces: "件数", gross_weight: "毛重", volume: "体积或尺寸", cargo_ready_date: "明确货好日",
  incoterm: "条款和指定地点", special_cargo: "无线、带电及磁性", isf_filer: "ISF 申报责任方",
};
const roleNames = { buyer: "Jordan Reed · 美国采购经理", learner: "你 · 销售", operation: "演练操作回执" };

export function SimulatorWorkspace({ opening, stages, operationNames, knowledge, reviewTags }: Props) {
  const [exercise, setExercise] = useState<Exercise>("guide");
  const [actions, setActions] = useState<SimulatorAction[]>([]);
  const [session, setSession] = useState<SimulatorResult | null>(null);
  const [rewritten, setRewritten] = useState<Record<number, string>>({});
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { knowledgeCards } = useLocalAssets();
  const pending = useRef(false);
  const log = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLOListElement>(null);
  const stage = session?.state.stage ?? stages[0].id;
  const turns = session?.turns ?? [{ role: "buyer" as const, text: opening }];
  const review = session?.review;
  const done = stage === "review";
  const atLimit = actions.length >= 59;

  useEffect(() => {
    if (log.current && session && !session.status) log.current.scrollTop = log.current.scrollHeight;
  }, [session]);

  useEffect(() => {
    const strip = track.current;
    const active = strip?.querySelector('[aria-current="step"]');
    if (!strip || !active || strip.scrollWidth <= strip.clientWidth) return;
    const item = active.getBoundingClientRect();
    const view = strip.getBoundingClientRect();
    if (item.left < view.left) strip.scrollLeft += item.left - view.left;
    else if (item.right > view.right) strip.scrollLeft += item.right - view.right;
  }, [stage]);

  async function submit(action: SimulatorAction) {
    if (pending.current || done) return;
    const next = [...actions, action];
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/simulator", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ exercise, actions: next }),
      });
      if (!response.ok) throw new Error();
      const result: SimulatorResult = await response.json();
      setActions(next);
      setSession(result);
      if (result.buyerReply) setRewritten((current) => ({ ...current, [result.turns.length - 1]: result.buyerReply! }));
      if (action.kind === "send" && !result.blocked) setDraft("");
    } catch {
      setError("本轮未提交。草稿已保留，请重试。");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const knowledgeLink = (id: string) => (
    <Link key={id} href={`/hub?card=${encodeURIComponent(id)}`} className="inline-action">{knowledge[id] ?? id}</Link>
  );

  return <div className={styles.workspace}>
    <ol className={styles.stages} ref={track} aria-label="业务进度" tabIndex={0}>
      {stages.map(({ id, title }, index) => {
        const current = id === stage;
        const complete = !current && !!session?.visitedStages.some(visited => visited === id);
        return <li key={id} data-complete={complete} aria-current={current ? "step" : undefined}>
          <span className={styles.stepNumber}>{String(index + 1).padStart(2, "0")} / {String(stages.length).padStart(2, "0")}</span>
          <strong>{title}</strong>
          <span className={styles.stepStatus}>{current ? "当前阶段" : complete ? "已完成" : "待进入"}</span>
        </li>;
      })}
    </ol>
    <section className={`panel ${done ? styles.fullWidth : ""}`} aria-label="采购对话">
      <div className="panel-heading"><h2><MessageCircle size={18} aria-hidden="true" /> 采购对话</h2></div>
      <ReviewCards cards={matchingReviews(knowledgeCards, [reviewTags])} />
      <div className={styles.log} ref={log} tabIndex={0} aria-label="对话记录">
        {turns.map((turn, index) => <article className={styles.turn} data-role={turn.role} key={index}>
          <strong><span>{index + 1} · </span>{roleNames[turn.role]}</strong>
          <p lang={turn.role === "buyer" ? "en" : undefined}>{rewritten[index] ?? turn.text}</p>
        </article>)}
      </div>
      {!done && <form className={styles.composer} onSubmit={(event) => { event.preventDefault(); void submit({ kind: "send", text: draft }); }}>
        <label htmlFor="learner-message">给 Jordan 的回复</label>
        <Textarea id="learner-message" rows={4} maxLength={1600} value={draft} disabled={busy || atLimit}
          onChange={(event) => setDraft(event.target.value)} placeholder="可用中文或英文练习" />
        {session?.status && <div className={styles.feedback} role="alert">
          <strong><ShieldAlert size={17} aria-hidden="true" />{session.blocked ? "发送已拦截" : "操作暂不可用"}</strong>
          <p>{session.status}</p>
          {session.blocked && <code>{session.blocked.code}</code>}
        </div>}
        {error && <p className="error-text" role="alert">{error}</p>}
        {atLimit && <p className="muted">本轮已达练习上限，可结束并查看复盘。</p>}
        <div className={styles.actions}>
          <Button type="submit" disabled={busy || !draft.trim() || atLimit}><Send size={15} aria-hidden="true" />{busy ? "处理中…" : "发送回复"}</Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => void submit({ kind: "finish" })}>结束并复盘</Button>
        </div>
      </form>}
    </section>

    {!done && <aside className="panel" aria-label="操作与待核项">
      <div className="panel-heading"><h2><ClipboardList size={18} aria-hidden="true" /> 操作与待核项</h2></div>
      <div className={styles.operations}>
        {actions.length === 0 && <label>
          <span>演练方式</span>
          <select value={exercise} onChange={(event) => setExercise(event.target.value === "approval" ? "approval" : "guide")} disabled={busy}>
            <option value="guide">标准指导价</option><option value="approval">首单审批回放</option>
          </select>
        </label>}
        {session?.state.known_fields.cargo_ready_date && <p className={styles.readyDate}>确认货好日 <strong>{session.state.known_fields.cargo_ready_date.value}</strong></p>}
        {session?.state.missing_fields.length ? <div className={styles.pendingFields}><strong>待核字段</strong><div className={styles.actions}>
          {session.state.missing_fields.map((field) => <Badge key={field} tone="warning">{missingNames[field] ?? field}</Badge>)}
        </div></div> : null}
        {session?.warnings.map((warning) => <p className="muted" key={warning.code}>{warning.message}</p>)}
        {session?.operations.length ? <div className={styles.actions}>
          {session.operations.map((event) => <Button variant="secondary" size="sm" key={event} disabled={busy || atLimit}
            onClick={() => void submit({ kind: "operation", event })}>{operationNames[event]}</Button>)}
        </div> : <p className="muted">操作入口随货况和对话进度开放。</p>}
      </div>
    </aside>}

    {review && <section className={`panel ${styles.fullWidth}`} aria-label="本轮复盘">
      <div className="panel-heading"><h2><BookOpen size={18} aria-hidden="true" /> 本轮复盘</h2></div>
      <div className={styles.reviewBody}>
        <div className={styles.scoreSummary}>
          <div className={styles.ring} style={{ "--score": `${review.total}%` } as CSSProperties}
            role="meter" aria-label="本轮总分" aria-valuemin={0} aria-valuemax={100} aria-valuenow={review.total}>
            <span><b>{review.total}</b> / 100</span>
          </div>
          <div><strong>{review.outcome}</strong><div className={styles.actions}>
            <Badge tone={review.blocks.length ? "warning" : "neutral"}>拦截尝试 {review.blocks.length}</Badge>
            <Badge tone={review.sentViolations ? "warning" : "neutral"}>已发送违规 {review.sentViolations}</Badge>
          </div></div>
        </div>
        <div className={styles.scores}>
          {review.dimensions.map(({ key, name, items }) => {
            const score = review.scores[key as keyof typeof review.scores];
            return <details key={key}>
              <summary><strong>{name}</strong><span>{score} / 25</span>
                <progress max={25} value={score} aria-label={name} />
              </summary>
              <ol>{items.map((item) => <li key={item.label}><strong>{item.label} · {item.points} 分</strong>
                <p>{item.turn && `记录 ${item.turn} · `}{item.evidence}</p></li>)}</ol>
            </details>;
          })}
        </div>
        {review.blocks.length > 0 && <section>
          <h3>发送前拦截</h3>
          {review.blocks.map((block, index) => <article className={styles.reviewLine} key={index}>
            <blockquote>{block.attempt_text}</blockquote><p>{block.message}</p>
            <p lang="en">{block.rewrite}</p>{knowledgeLink(block.card)}
          </article>)}
        </section>}
        <section>
          <h3>逐句反馈</h3>
          {review.sentences.length === 0 && <p className="muted">可从澄清货好日和装箱信息开始下一轮。</p>}
          {review.sentences.map((sentence, index) => <article className={styles.reviewLine} key={index}>
            <blockquote>{sentence.number} · {sentence.line}</blockquote><p>{sentence.note}</p>
            {"rewrite" in sentence && <p lang="en">{sentence.rewrite}</p>}
            {sentence.card && knowledgeLink(sentence.card)}
          </article>)}
        </section>
        {session.warnings.length > 0 && <details><summary>本轮出现过的核验提醒</summary>
          <ul>{session.warnings.map(({ code, message }) => <li key={code}>{message}</li>)}</ul>
        </details>}
        <section><h3>关联知识卡</h3><div className={styles.actions}>{review.cardIds.map(knowledgeLink)}</div></section>
        <section><h3>保存本轮经验</h3><ReviewCardForm tags={reviewTags} /></section>
        <Button variant="secondary" onClick={() => { setActions([]); setSession(null); setRewritten({}); setDraft(""); setError(""); }}>再练一轮</Button>
      </div>
    </section>}
  </div>;
}
