"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { Badge, Button, Input, Textarea } from "@/components/ui";
import { addKnowledgeCard } from "@/lib/local-store";
import type { KnowledgeCard } from "@/shared/schema";
import styles from "@/app/workspace-modules.module.css";

export function ReviewCardForm({ tags, existing, example, cardId, suggestion }: {
  tags: string[]; existing?: KnowledgeCard; example?: KnowledgeCard; cardId?: string;
  suggestion?: Pick<KnowledgeCard, "title" | "summary" | "review_details">;
}) {
  const id = useRef(cardId);
  const form = useRef<HTMLFormElement>(null);
  const initial = existing ?? example;
  const details = initial?.review_details;
  const [status, setStatus] = useState("");
  const [failed, setFailed] = useState(false);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const get = (name: string) => String(data.get(name) ?? "").trim();
    const title = get("title");
    const summary = get("summary");
    const review_details = {
      scenario: get("scenario"), evidence: get("evidence"), actions: get("actions"), outcome: get("outcome"),
      english: get("english") || undefined,
      topics: [...new Set(get("topics").split(/[,，、]/).map((topic) => topic.trim()).filter(Boolean))],
    };
    if (![title, summary, review_details.scenario, review_details.evidence, review_details.actions, review_details.outcome].every(Boolean)
      || review_details.topics.length > 8) {
      setFailed(true);
      setStatus("请填写必填的复盘字段，并保留最多 8 个主题标签。");
      return;
    }
    const content = [
      `适用场景　${review_details.scenario}`, `事实与出处　${review_details.evidence}`,
      `处理动作　${review_details.actions}`, `结果　${review_details.outcome}`, `下次触发与处理　${summary}`,
    ].join("\n");
    try {
      id.current ??= `review-${crypto.randomUUID()}`;
      addKnowledgeCard({ id: id.current, title, summary, content,
        tags, review_details, source_type: "user_review", official_url: null, zhihu_url: null });
      setFailed(false);
      setStatus("经验卡已保存，下次处理同类场景时会置顶显示。");
    } catch {
      setFailed(true);
      setStatus("保存未完成，请检查浏览器存储权限。");
    }
  }

  function fillSuggestion() {
    if (!suggestion || !form.current) return;
    const values = { title: suggestion.title, summary: suggestion.summary, ...suggestion.review_details };
    let filled = false;
    for (const [name, value] of Object.entries(values)) {
      const field = form.current.elements.namedItem(name);
      if (typeof value !== "string" || !(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) continue;
      if (!field.value.trim() || (!existing && field.value === field.defaultValue)) {
        field.value = value;
        filled = true;
      }
    }
    setFailed(false);
    setStatus(filled ? "已填入 AI 建议，手改和已保存的内容已保留。" : "当前字段已有内容，AI 建议可在上方查看。");
  }

  return <form ref={form} className={styles.routeForm} onSubmit={save}>
    <p className={styles.reviewTags}>{tags.map((tag) => <Badge key={tag}>{tag === "ocean" ? "海运" : tag === "air" ? "空运" : tag}</Badge>)}</p>
    <p className="muted">请用脱敏简述记录出处。联系人、详细地址和内部底价留在原始记录。</p>
    <label className={styles.formField}>经验卡标题 <Input name="title" defaultValue={initial?.title} maxLength={80} required /></label>
    <label className={styles.formField}>适用场景 <Input name="scenario" defaultValue={details?.scenario} maxLength={200} required /></label>
    <label className={styles.formField}>关键事实与出处 <Textarea name="evidence" defaultValue={details?.evidence ?? existing?.content} rows={2} maxLength={1400} required /></label>
    <label className={styles.formField}>已做动作或建议动作 <Textarea name="actions" defaultValue={details?.actions} rows={2} maxLength={400} required /></label>
    <label className={styles.formField}>已知结果 <Textarea name="outcome" defaultValue={details?.outcome} placeholder="未取得反馈时写「结果未知」" rows={2} maxLength={400} required /></label>
    <label className={styles.formField}>下次触发条件和处理动作 <Textarea name="summary" defaultValue={initial?.summary} rows={2} maxLength={300} required /></label>
    <label className={styles.formField}>英文话术（选填） <Textarea name="english" lang="en" defaultValue={details?.english} rows={2} maxLength={500} /></label>
    <label className={styles.formField}>主题标签（选填，逗号分隔） <Input name="topics" defaultValue={details?.topics.join("，")} maxLength={100} /></label>
    <div className={suggestion ? "flex flex-wrap gap-2" : undefined}>
      {suggestion && <Button size="sm" variant="secondary" onClick={fillSuggestion}>将 AI 建议填入经验卡</Button>}
      <Button type="submit" size="sm">确认保存经验卡</Button>
    </div>
    {status && <p className={failed ? "error-text" : "muted"} role={failed ? "alert" : "status"}>{status}</p>}
  </form>;
}

export function ReviewCards({ cards }: { cards: KnowledgeCard[] }) {
  if (!cards.length) return null;
  return <div className={styles.recalledReviews} aria-label="来自你的复盘经验">
    {cards.map((card) => <article key={card.id}>
      <Badge tone="accent">来自你的复盘经验</Badge>
      <h3><Link href={`/hub?card=${encodeURIComponent(card.id)}`}>{card.title}</Link></h3>
      <p>{card.summary}</p>
      {card.review_details?.english && <blockquote lang="en">{card.review_details.english}</blockquote>}
    </article>)}
  </div>;
}
