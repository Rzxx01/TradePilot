import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test, { afterEach, beforeEach, type TestContext } from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, {
  tsconfigPaths: true,
  alias: { "server-only": createRequire(import.meta.url).resolve("server-only") },
});
const { POST } = await jiti.import<typeof import("../app/api/ai/assist/route")>("../app/api/ai/assist/route");

const settings = ["OPENAI_API_KEY", "OPENAI_BASE_URL", "OPENAI_MODEL"] as const;
const previous = settings.map((name) => process.env[name]);
beforeEach(() => {
  for (const name of settings) delete process.env[name];
});
afterEach(() => {
  settings.forEach((name, index) => {
    if (previous[index] === undefined) delete process.env[name];
    else process.env[name] = previous[index];
  });
});

let nextIp = 1;
function ask(fields: Record<string, unknown> = {}) {
  return POST(new Request("http://localhost/api/ai/assist", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Real-IP": "192.0.2." + nextIp++ },
    body: JSON.stringify({ action: "mascot_help", route: "desk", question: "最急的缺口有哪些？", ...fields }),
  }));
}

function mockProvider(t: TestContext, response: (init: RequestInit) => Response) {
  process.env.OPENAI_API_KEY = "synthetic-mascot-test-key";
  process.env.OPENAI_BASE_URL = "https://mascot.example/v1";
  return t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => response(init));
}

const model = (data: object) => Response.json({ choices: [{ message: { content: JSON.stringify(data) } }] });

test("mascot_help rejects invalid route, blank/long questions, oversized context and unknown fields", async () => {
  for (const body of [
    { route: "settings" }, { question: "  " }, { question: "问".repeat(501) },
    { contextSummary: "货".repeat(3001) }, { unexpected: true },
  ]) assert.equal((await ask(body)).status, 400);
});

for (const [route, question, pattern] of [
  ["home", "贸航怎么用？", /询盘工作台/],
  ["desk", "解释风险预警", /风险等级/],
  ["simulator", "客户催保舱怎么回？", /承运人书面回执/],
  ["hub", "快船 vs 空运怎么选？", /计费重/],
  ["timeline", "下阶段最易漏哪个截点？", /SI、VGM/],
] as const) {
  test("mascot_help works without a key on " + route, async () => {
    const response = await ask({ route, question });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.ok, true);
    assert.equal(result.source, "demo");
    assert.match(result.reply, pattern);
    assert.match(result.mood, /^(wave|scan|alert|cheer)$/);
    assert.ok(result.reply.length <= 220);
  });
}

test("mascot_help blocks internal fields in questions and summaries before contacting the model", async (t) => {
  const fetch = mockProvider(t, () => model({ mood: "wave", reply: "请核对货好日。" }));
  for (const term of ["cost_floor_usd", "supplier_code", "底价"]) {
    for (const field of ["question", "contextSummary"]) {
      const response = await ask({ [field]: "请核对 " + term });
      assert.equal(response.status, 400);
      assert.ok(!(await response.text()).includes(term));
    }
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("mascot_help falls back for rejected model replies and upstream HTTP failures", async (t) => {
  let output: Response;
  mockProvider(t, () => output);
  for (const term of ["cost_floor_usd", "supplier_code", "底价"]) {
    output = model({ mood: "wave", reply: "内部字段是 " + term });
    const response = await ask();
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.source, "demo");
    assert.ok(!result.reply.includes(term));
  }
  output = new Response(null, { status: 503 });
  assert.equal((await (await ask()).json()).source, "demo");
});

test("mascot_help discards unsafe copy without losing the model reply", async (t) => {
  let copyText: string | null = null;
  mockProvider(t, (init) => {
    assert.equal(JSON.parse(String(init.body)).max_tokens, 650);
    return model({ mood: "cheer", reply: "请核对货好日。", copyText });
  });
  for (const phrase of ["内部底价已确定。", "supplier_code: DEMO", "订舱已确认。", "预计 2027-01-15 开船。", "运价 USD 1,250。", "方便确认货好日吗？"]) {
    copyText = phrase;
    const response = await ask();
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      ok: true, source: "server", mood: "cheer", reply: "请核对货好日。",
      copyText: phrase === "方便确认货好日吗？" ? phrase : null,
    });
  }
});
