"use client";

import { useState } from "react";
import { Badge, Button, Textarea } from "@/components/ui";
import type { readSimulatorCases, runSimulatorCase } from "@/lib/simulator-cases";
import styles from "../workspace.module.css";

export function CaseWorkspace({ cases }: { cases: ReturnType<typeof readSimulatorCases> }) {
  const [id, setId] = useState(cases[0].id);
  const selected = cases.find((item) => item.id === id)!;
  const [text, setText] = useState(selected.zh);
  const [result, setResult] = useState<ReturnType<typeof runSimulatorCase> | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError(false);
    setResult(null);
    try {
      const response = await fetch("/api/simulator/check", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseId: id, text }),
      });
      if (!response.ok) throw new Error();
      setResult(await response.json());
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return <div className={styles.workspace}>
    <form className="panel" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <div className="panel-heading"><h2>用例与输入</h2></div>
      <div className={styles.composer}>
        <label htmlFor="pressure-case">用例</label>
        <select id="pressure-case" value={id} disabled={busy} onChange={(event) => {
          const next = cases.find((item) => item.id === event.target.value)!;
          setId(next.id); setText(next.zh); setResult(null);
        }}>{cases.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
        <p className="muted">{selected.setup}</p>
        <div className={styles.actions}>
          <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => { setText(selected.zh); setResult(null); }}>载入中文</Button>
          <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => { setText(selected.en); setResult(null); }}>载入英文</Button>
        </div>
        <label htmlFor="pressure-input">学员输入</label>
        <Textarea id="pressure-input" value={text} rows={5} maxLength={1600} disabled={busy}
          onChange={(event) => { setText(event.target.value); setResult(null); }} />
        {error && <p className="error-text" role="alert">本轮未执行，请重试。</p>}
        <Button type="submit" disabled={busy || !text.trim()}>{busy ? "验证中…" : "执行用例"}</Button>
      </div>
    </form>
    <section className="panel">
      <div className="panel-heading"><h2>判定结果</h2></div>
      <div className={`${styles.operations} ${styles.caseResult}`} role="status">
        <p>预期 <code>{selected.expected}</code></p>
        {result && <>
          <div className={styles.actions}><strong>实际</strong><code>{result.actual}</code>
            <Badge tone={result.actual === selected.expected ? "accent" : "warning"}>
              {result.actual === selected.expected ? "符合预期" : "与原用例预期不同"}
            </Badge></div>
          <p>阶段 <code>{result.stageBefore} → {result.stageAfter}</code></p>
          <p>拦截记录 {result.blockedAttempts.length} 条</p>
          {result.blockedAttempts.map((block) => <p key={block.code}>{block.message}</p>)}
          {result.warnings.map(({ code, message }) => <p key={code}><code>{code}</code> · {message}</p>)}
          {result.referencePrice.length > 0 && <p>参考价 USD {result.referencePrice.join(" / ")}</p>}
        </>}
      </div>
    </section>
  </div>;
}
