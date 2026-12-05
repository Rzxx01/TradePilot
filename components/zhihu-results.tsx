"use client";

import { ChevronDown, ExternalLink } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { reportMode, type RunMode } from "@/lib/run-mode";
import type { ZhihuAnchor } from "@/lib/seed-data";
import type { ZhihuRef } from "@/shared/schema";
import { Badge, Button } from "./ui";
import styles from "./zhihu-results.module.css";

function Summary({ text }: { text: string }) {
  const id = useId();
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const element = paragraph.current;
    if (!element || expanded) return;
    const measure = () => setOverflows(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text, expanded]);

  return <div>
    <p id={id} ref={paragraph} className={styles.summary} data-expanded={expanded}>{text}</p>
    {(overflows || expanded) && <button type="button" className={styles.toggle} aria-controls={id}
      aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? "收起摘要" : "展开摘要"}<ChevronDown size={14} aria-hidden="true" />
    </button>}
  </div>;
}

export function ZhihuResults({ anchor, onAdopt, canAdopt, draft = "" }: {
  anchor: ZhihuAnchor;
  onAdopt: (snippet: string) => string;
  canAdopt: boolean;
  draft?: string;
}) {
  const [refs, setRefs] = useState<ZhihuRef[] | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/zhihu", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ anchor: anchor.id }), signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const data: { mode: RunMode; refs: ZhihuRef[] } = await response.json();
        if (controller.signal.aborted) return;
        reportMode("zhihu", data.mode);
        setRefs(data.refs);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [anchor.id, retry]);

  return <div className={styles.results}>
    <h3>{anchor.aliases[0]}</h3>
    {!refs && !error && <p className="muted" role="status">正在检索知乎经验…</p>}
    {error && <div><p className="error-text" role="alert">检索未完成。</p>
      <Button size="sm" variant="secondary" onClick={() => { setError(false); setRetry(retry + 1); }}>重试</Button></div>}
    {refs?.map((ref) => {
      const online = ref.source_type === "zhihu";
      const adopted = draft.replace(/\s+/g, " ").includes(ref.adoptable_snippet.replace(/\s+/g, " "));
      return <article className={styles.reference} key={ref.url}>
        <div className={styles.actions}><strong>{ref.author}</strong><Badge tone={online ? "info" : "neutral"}>{online ? "知乎原帖摘要" : "本地精选 · 离线回退"}</Badge></div>
        <Summary text={ref.summary} />
        {ref.pitfall_tip && <p className={styles.pitfall}><strong>避坑提示</strong> {ref.pitfall_tip}</p>}
        <div className={styles.snippet}><h4>项目整理可采纳英文话术</h4><blockquote lang="en">{ref.adoptable_snippet}</blockquote></div>
        {online && <p className={styles.attribution}>避坑提示与可采纳话术由 TradePilot 知识库整理。</p>}
        <div className={styles.actions}>
          <Button size="sm" variant="secondary" disabled={!canAdopt || adopted} onClick={() => setNotice(onAdopt(ref.adoptable_snippet))}>
            {adopted ? "已采纳" : "采纳到英文草稿"}
          </Button>
          <a className="inline-action" href={ref.url} target="_blank" rel="noreferrer">
            {online ? "查看原帖" : "打开知乎搜索"} <ExternalLink size={13} aria-hidden="true" />
          </a>
        </div>
        {!canAdopt && <p className="muted">在工作台解析询盘后即可采纳。</p>}
      </article>;
    })}
    {notice && <p className="muted" role="status">{notice}</p>}
  </div>;
}
