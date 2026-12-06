import "server-only";

import { lookup } from "node:dns";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";
import { Readable } from "node:stream";
import { z } from "zod";

const DEFAULT_BASE_URL = "https://api.deepseek.com/v1";
const responseSchema = z.object({
  choices: z.array(z.object({
    finish_reason: z.string().nullish(),
    message: z.object({ content: z.string() }),
  })).min(1),
});
const requestTimes = new Map<string, number[]>();
const blocked = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["224.0.0.0", 3],
] as const) blocked.addSubnet(address, prefix);
blocked.addSubnet("2001:db8::", 32, "ipv6");
blocked.addSubnet("2002::", 16, "ipv6");
const publicIpv6 = new BlockList();
publicIpv6.addSubnet("2000::", 3, "ipv6");
const publicUrlError = "自定义 Base URL 必须是 HTTPS 公网域名。";

function completionUrl(value: string, byok: boolean) {
  try {
    const url = new URL(value);
    if (byok) {
      const host = url.hostname.replace(/\.$/, "");
      const domain = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
      if (url.protocol !== "https:" || url.username || url.password || !domain.test(host)
        || /\.(local|localhost|internal|lan)$/.test(host)) return null;
      url.hostname = host;
    } else if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.pathname = url.pathname.replace(/\/+$/, "") + "/chat/completions";
    return url;
  } catch {
    return null;
  }
}

class PrivateAddressError extends Error {}

async function readAiJson(body: ReadableStream<Uint8Array> | null): Promise<unknown> {
  if (!body) throw new SyntaxError("AI response is empty");
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let content = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(content + decoder.decode());
      bytes += value.byteLength;
      if (bytes > 256 * 1024) {
        await reader.cancel();
        throw new Error("AI response too large");
      }
      content += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

function requestPublicJson(url: URL, headers: Record<string, string>, body: string, signal: AbortSignal) {
  return new Promise<{ status: number; payload?: unknown }>((resolve, reject) => {
    // Validate the address used by the socket. The HTTPS client does not follow redirects.
    const outbound = httpsRequest(url, {
      method: "POST", headers, signal, agent: false,
      lookup(hostname, options, callback) {
        lookup(hostname, { ...options, all: true }, (error, addresses) => {
          if (error) return callback(error, "");
          const publicAddresses = addresses.filter(({ address, family }) => family === 4
            ? !blocked.check(address)
            : publicIpv6.check(address, "ipv6") && !blocked.check(address, "ipv6"));
          if (!publicAddresses.length) return callback(new PrivateAddressError(), "");
          if (options.all) return callback(null, publicAddresses);
          const { address, family } = publicAddresses[0];
          callback(null, address, family);
        });
      },
    }, async (upstream) => {
      const status = upstream.statusCode ?? 502;
      if (status < 200 || status >= 300) {
        upstream.destroy();
        resolve({ status });
        return;
      }
      try {
        const body = Readable.toWeb(upstream) as ReadableStream<Uint8Array>;
        resolve({ status, payload: await readAiJson(body) });
      } catch (error) {
        reject(error);
      }
    });
    outbound.on("error", reject);
    outbound.end(body);
  });
}

// ponytail: 15 calls per IP per rolling minute in this process. Share counters if scaled out.
setInterval(() => {
  const cutoff = Date.now() - 60_000;
  for (const [ip, times] of requestTimes) {
    if (times[times.length - 1] <= cutoff) requestTimes.delete(ip);
  }
}, 60_000).unref();

function allowed(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim()
    || request.headers.get("x-real-ip")?.trim() || "";
  const ip = isIP(forwarded) ? forwarded : "unknown";
  const now = Date.now();
  const recent = (requestTimes.get(ip) || []).filter((time) => now - time < 60_000);
  if (recent.length >= 15) return false;
  recent.push(now);
  requestTimes.set(ip, recent);
  return true;
}

export function hasInternalLeak(text: string, forbiddenTerms: readonly string[] = []) {
  const value = text.toLowerCase();
  return /\b(?:cost[ _-]floor|supplier[ _-]code)(?:_usd)?\b/i.test(text)
    || forbiddenTerms.some((term) => term.length > 0 && value.includes(term.toLowerCase()));
}

export async function callAiJson({
  request, system, user, maxTokens = 1400, timeoutMs = 15_000, forbiddenTerms, internalOutput = false,
}: {
  request: Request;
  system: string;
  user: string;
  maxTokens?: number;
  timeoutMs?: number;
  forbiddenTerms?: readonly string[];
  internalOutput?: boolean;
}) {
  const started = Date.now();
  const userKey = request.headers.get("x-user-llm-key")?.trim();
  const userBase = request.headers.get("x-user-llm-base-url")?.trim();
  const userModel = request.headers.get("x-user-llm-model")?.trim();
  if (userKey && (!userBase || !userModel)) return { ok: false as const, source: "byok" as const, model: null, latencyMs: Date.now() - started, error: "自带 API Key 需要同时填写 Base URL 和 Model。" };
  const key = userKey || process.env.OPENAI_API_KEY?.trim();
  const source = userKey ? "byok" as const : key ? "server" as const : "none" as const;
  const base = (userKey ? userBase : process.env.OPENAI_BASE_URL)?.trim();
  const endpoint = key ? completionUrl(base || DEFAULT_BASE_URL, Boolean(userKey)) : null;
  const deepseek = endpoint?.hostname === "api.deepseek.com";
  const model = (userKey ? userModel : process.env.OPENAI_MODEL)?.trim() || (deepseek ? "deepseek-flash" : "gpt-4o-mini");
  const details = () => ({ source, model: key && !model.includes(key) ? model : null, latencyMs: Date.now() - started });
  const fail = (error: string) => ({ ok: false as const, ...details(), error });
  if (!allowed(request)) return { ...fail("请求过于频繁，请稍后再试。"), reason: "rate_limited" as const };
  if (!key) return fail("未配置 AI 服务。");
  if (!endpoint) return fail(userKey ? publicUrlError : "服务端 AI 地址配置无效。");

  try {
    const signal = AbortSignal.timeout(timeoutMs);
    const headers = { "Content-Type": "application/json", Authorization: `Bearer ${key}` };
    const body = JSON.stringify({
      model,
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
      max_tokens: maxTokens,
      response_format: { type: "json_object" },
      ...(deepseek ? { thinking: { type: "disabled" } } : {}),
    });
    let result;
    if (userKey) {
      result = await requestPublicJson(endpoint, headers, body, signal);
    } else {
      const response = await fetch(endpoint.toString(), { method: "POST", headers, body, signal, cache: "no-store", redirect: "error" });
      if (!response.ok) await response.body?.cancel();
      result = { status: response.status, payload: response.ok ? await readAiJson(response.body) : undefined };
    }
    if (result.status < 200 || result.status >= 300) return fail(`AI 服务返回 HTTP ${result.status}。`);
    const parsed = responseSchema.safeParse(result.payload);
    if (!parsed.success) return fail("AI 服务返回格式无效。");
    const [choice] = parsed.data.choices;
    if (choice.finish_reason && choice.finish_reason !== "stop") return fail("AI 服务返回不完整。");
    const content = choice.message.content.trim().replace(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i, "$1");
    const data: unknown = JSON.parse(content);
    const normalized = JSON.stringify(data);
    if ((!internalOutput && hasInternalLeak(normalized, forbiddenTerms)) || normalized.includes(key)) return fail("AI 返回内容包含内部字段。");
    return { ok: true as const, ...details(), data };
  } catch (error) {
    if (error instanceof PrivateAddressError) return fail(publicUrlError);
    if (error instanceof SyntaxError) return fail("AI 服务未返回 JSON。");
    const timedOut = error instanceof Error && ["AbortError", "TimeoutError"].includes(error.name);
    return fail(timedOut ? "AI 服务连接超时。" : "AI 服务连接失败。");
  }
}
