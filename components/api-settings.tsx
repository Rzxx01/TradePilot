"use client";

import { useEffect, useState } from "react";
import { PlugZap, RotateCcw, Save, Settings2, Trash2 } from "lucide-react";
import { emptyUserAiConfig, getUserAiConfig, getUserAiHeaders, saveUserAiConfig, subscribeUserAiConfig, type UserAiConfig } from "@/lib/client-ai";
import { Button, Dialog, Input } from "@/components/ui";

const DEFAULT_BASE_URL = "https://api.deepseek.com/v1";
const DEFAULT_MODEL = "deepseek-chat";

export function ApiSettings() {
  const [open, setOpen] = useState(false);
  const [config, setConfig] = useState(emptyUserAiConfig);
  const [hasKey, setHasKey] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const sync = () => setHasKey(Boolean(getUserAiConfig().apiKey.trim()));
    sync();
    return subscribeUserAiConfig(sync);
  }, []);

  function openSettings() {
    setConfig(getUserAiConfig());
    setStatus("");
    setOpen(true);
  }

  function update(field: keyof UserAiConfig, value: string) {
    setConfig((current) => ({ ...current, [field]: value }));
  }

  async function testConnection() {
    setBusy(true);
    setStatus("正在测试连接…");
    try {
      const response = await fetch("/api/ai/assist", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getUserAiHeaders(config) },
        body: JSON.stringify({ action: "test" }),
      });
      const result = await response.json().catch(() => null);
      if (result?.ok) {
        setStatus(`连接成功 · ${result.source === "byok" ? "自带 Key" : "内置服务"} · ${result.model} · ${result.latencyMs}ms`);
      } else {
        setStatus(result?.error || "连接失败。");
      }
    } catch {
      setStatus("连接失败，请检查网络或配置。");
    } finally {
      setBusy(false);
    }
  }

  function save() {
    const next = { baseUrl: config.baseUrl.trim(), model: config.model.trim(), apiKey: config.apiKey.trim() };
    if (!next.apiKey) {
      setStatus("请填写 API Key。");
      return;
    }
    try {
      saveUserAiConfig(next);
      setConfig(next);
      setStatus("已保存自带配置。");
    } catch {
      setStatus("浏览器未允许保存 API 设置。");
    }
  }

  function clear() {
    try {
      saveUserAiConfig(null);
      setConfig(emptyUserAiConfig);
      setStatus("已清除，恢复默认服务端配置。");
    } catch {
      setStatus("浏览器未允许清除 API 设置。");
    }
  }

  return <>
    <Button variant="secondary" size="sm" className="api-settings-trigger" aria-haspopup="dialog" aria-label={hasKey ? "API 设置（已配置自带 Key）" : "API 设置"} onClick={openSettings}>
      <Settings2 size={15} aria-hidden="true" /><span>API 设置</span><span className="api-status-dot" data-configured={hasKey || undefined} aria-hidden="true" />
    </Button>
    <Dialog open={open} onClose={() => setOpen(false)} title="API 设置">
      <div className="api-guide">
        <p><strong>3 步接入</strong></p>
        <ol>
          <li>比赛评审期默认使用内置服务，无需填写。</li>
          <li>赛后或个人长期使用时，准备 DeepSeek / OpenAI 兼容 Key。</li>
          <li>填入配置、测试并保存。Key 仅保存在本机浏览器，请求时随请求发送。</li>
        </ol>
      </div>
      <div className="api-settings-form">
        <label htmlFor="api-base-url">Base URL</label>
        <Input id="api-base-url" value={config.baseUrl} onChange={(event) => update("baseUrl", event.target.value)} placeholder={DEFAULT_BASE_URL} autoComplete="url" />
        <label htmlFor="api-model">Model</label>
        <Input id="api-model" value={config.model} onChange={(event) => update("model", event.target.value)} placeholder={DEFAULT_MODEL} />
        <label htmlFor="api-key">API Key</label>
        <Input id="api-key" type="password" value={config.apiKey} onChange={(event) => update("apiKey", event.target.value)} placeholder="sk-..." autoComplete="off" />
      </div>
      <div className="api-settings-actions">
        <Button variant="ghost" size="sm" onClick={() => setConfig({ baseUrl: DEFAULT_BASE_URL, model: DEFAULT_MODEL, apiKey: config.apiKey })}><RotateCcw size={14} />一键填入 DeepSeek 默认值</Button>
        <Button variant="secondary" size="sm" disabled={busy} onClick={testConnection}><PlugZap size={14} />测试连接</Button>
        <Button size="sm" disabled={busy} onClick={save}><Save size={14} />保存生效</Button>
        <Button variant="danger" size="sm" disabled={busy} onClick={clear}><Trash2 size={14} />清除恢复默认</Button>
      </div>
      <p className="api-status" role="status" aria-live="polite">{status}</p>
    </Dialog>
  </>;
}
