"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { Badge, Button, Input, Textarea } from "@/components/ui";
import { addKnowledgeCard } from "@/lib/local-store";
import type { KnowledgeCard } from "@/shared/schema";
import styles from "@/app/workspace-modules.module.css";

export function ReviewCardForm({ tags, existing, cardId }: { tags: string[]; existing?: KnowledgeCard; cardId?: string }) {
  const id = useRef(cardId);
  const [status, setStatus] = useState("");
  const [failed, setFailed] = useState(false);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const title = String(data.get("title")).trim();
    const summary = String(data.get("summary")).trim();
    const content = String(data.get("content")).trim();
    if (!title || !summary || !content) {
      setFailed(true);
      setStatus("请填写标题、复盘要点和下次做法。");
      return;
    }
    try {
      id.current ??= `review-${crypto.randomUUID()}`;
      addKnowledgeCard({ id: id.current, title, summary, content,
        tags, source_type: "user_review", official_url: null, zhihu_url: null });
      setFailed(false);
      setStatus("经验卡已保存，下次处理同类场景时会置顶显示。");
    } catch {
      setFailed(true);
      setStatus("保存未完成，请检查浏览器存储权限。");
    }
  }

  return <form className={styles.routeForm} onSubmit={save}>
    <p className={styles.reviewTags}>{tags.map((tag) => <Badge key={tag}>{tag === "ocean" ? "海运" : tag === "air" ? "空运" : tag}</Badge>)}</p>
    <label className={styles.formField}>经验卡标题 <Input name="title" defaultValue={existing?.title} maxLength={80} required /></label>
    <label className={styles.formField}>复盘要点 <Textarea name="summary" defaultValue={existing?.summary} rows={2} maxLength={300} required /></label>
    <label className={styles.formField}>下次怎么做 <Textarea name="content" defaultValue={existing?.content} rows={3} maxLength={1400} required /></label>
    <div><Button type="submit" size="sm">确认保存经验卡</Button></div>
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
    </article>)}
  </div>;
}
