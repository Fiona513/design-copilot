import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, describe, test } from "node:test";
import { callStructuredModel, createAppServer, getConfig } from "../server.mjs";
import { projects, resultFor } from "./fixtures.mjs";

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    const bind = () => server.listen(0, "127.0.0.1", () => {
      // Fetch forbids port 6000 even when the OS assigns it as an ephemeral port.
      if (server.address().port === 6000) return server.close(bind);
      resolve(`http://127.0.0.1:${server.address().port}`);
    });
    bind();
  });
}

function close(server) {
  return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

function modelResponse(data, id = "resp_test") {
  return { id, model: "gpt-5-mini-test", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(data) }] }] };
}

test("reference images use image input and reject unsupported providers and invalid data", async () => {
  const config = getConfig({ OPENAI_API_KEY: "test-key", OPENAI_MODEL: "vision-test", OPENAI_BASE_URL: "https://api.openai.com/v1" });
  const imageData = "data:image/png;base64,aGVsbG8=";
  let sent;
  const result = await callStructuredModel({ operation: "analyzeReferenceImage", payload: { imageData }, config, fetchImpl: async (_url, options) => {
    sent = JSON.parse(options.body);
    return new Response(JSON.stringify(modelResponse({ colors: ["蓝色"], typography: [], layout: ["纵向"], limitations: ["无法确定字体名称"] })), { status: 200 });
  } });
  assert.equal(sent.input[0].content[1].image_url, imageData);
  assert.equal(result.data.colors[0], "蓝色");
  await assert.rejects(() => callStructuredModel({ operation: "analyzeReferenceImage", payload: { imageData: "https://example.com/image.png" }, config }), (error) => error.code === "INVALID_IMAGE");
  const deepSeek = getConfig({ OPENAI_API_KEY: "test-key", OPENAI_MODEL: "deepseek-v4-flash", OPENAI_BASE_URL: "https://api.deepseek.com/v1" });
  let deepSeekBody;
  const deepSeekResult = await callStructuredModel({ operation: "analyzeReferenceImage", payload: { imageData }, config: deepSeek, fetchImpl: async (_url, options) => {
    deepSeekBody = JSON.parse(options.body);
    return new Response(JSON.stringify({ model: "deepseek-flash", choices: [{ message: { content: JSON.stringify({ colors: ["蓝色"], typography: [], layout: [], limitations: ["需人工确认"] }) } }] }), { status: 200 });
  } });
  assert.equal(deepSeekBody.messages[1].content[1].image_url.url, imageData);
  assert.equal(deepSeekResult.data.colors[0], "蓝色");
  const unsupported = getConfig({ OPENAI_API_KEY: "test-key", OPENAI_MODEL: "deepseek-v4-pro", OPENAI_BASE_URL: "https://api.deepseek.com/v1" });
  await assert.rejects(() => callStructuredModel({ operation: "analyzeReferenceImage", payload: { imageData }, config: unsupported }), (error) => error.code === "IMAGE_MODEL_UNSUPPORTED");
});

describe("LLM proxy structured integration", () => {
  let upstream;
  let upstreamUrl;
  let app;
  let appUrl;
  const requests = [];

  before(async () => {
    upstream = createServer(async (request, response) => {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      requests.push({ headers: request.headers, body });
      const input = JSON.parse(body.input);
      const data = resultFor(input.operation, input, input.artifactKind);
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(modelResponse(data, `resp_${requests.length}`)));
    });
    upstreamUrl = await listen(upstream);
    app = createAppServer({ env: { OPENAI_API_KEY: "server-only-test-key", OPENAI_BASE_URL: upstreamUrl, OPENAI_MODEL: "gpt-5-mini-test" } });
    appUrl = await listen(app);
  });

  after(async () => {
    await close(app);
    await close(upstream);
  });

  async function call(operation, payload, artifactKind) {
    const response = await fetch(`${appUrl}/api/agent`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operation, artifactKind, payload }),
    });
    const body = await response.json();
    assert.equal(response.status, 200, JSON.stringify(body));
    assert.equal(body.ok, true);
    return body.data;
  }

  async function runProject(project) {
    const context = { project, brief: null, addedContext: { answers: [] }, approvedOutputs: {}, constraints: project.constraints, platform: project.platform };
    const understanding = await call("understandProject", { context });
    context.brief = { ...understanding.brief, approved: true, revision: 1 };
    const insights = await call("generateInsights", { context });
    context.approvedOutputs.userInsight = insights;
    const principles = await call("generatePrinciples", { context });
    context.approvedOutputs.experiencePrinciples = principles;
    const flow = await call("generateUserFlow", { context });
    context.approvedOutputs.userFlow = flow;
    const screens = await call("generateScreenStructure", { context });
    context.approvedOutputs.screenStructure = screens;
    const prototype = await call("generatePrototype", { context, prototypeOptions: { version: 1, previous: null } });
    const review = await call("reviewPrototype", { context, prototype, reviewOptions: { round: 1 } });
    const issue = review.issues.find((item) => item.status === "open");
    const revised = await call("reviseArtifact", { context, artifact: prototype, userInstruction: issue.recommendation }, "prototypeV2");
    const reReview = await call("reviewPrototype", { context, prototype: revised, reviewOptions: { round: 2, previousReview: review } });
    return { understanding, insights, principles, flow, screens, prototype, review, revised, reReview };
  }

  test("ADHD reading and ecommerce operations produce distinct data through every required node", async () => {
    const reading = await runProject(projects.reading);
    const commerce = await runProject(projects.commerce);

    assert.match(reading.understanding.brief.productType, /ADHD|阅读/);
    assert.match(commerce.understanding.brief.productType, /电商|运营/);
    assert.notDeepEqual(reading.insights, commerce.insights);
    assert.notEqual(reading.principles.principles[0].title, commerce.principles.principles[0].title);
    assert.notEqual(reading.flow.happyPath[0], commerce.flow.happyPath[0]);
    assert.notEqual(reading.screens.screens[0].name, commerce.screens.screens[0].name);
    assert.notEqual(reading.prototype.ui.productLabel, commerce.prototype.ui.productLabel);
    assert.match(reading.review.summary, /阅读/);
    assert.match(commerce.review.summary, /订单/);
    assert.equal(reading.revised.version, "V2");
    assert.equal(commerce.revised.version, "V2");
    assert.equal(reading.reReview.issues.some((item) => item.status === "open"), false);
    assert.equal(commerce.reReview.issues.some((item) => item.status === "open"), false);

    for (const captured of requests) {
      assert.equal(captured.headers.authorization, "Bearer server-only-test-key");
      assert.equal(captured.body.text.format.type, "json_schema");
      assert.equal(captured.body.text.format.strict, true);
      assert.equal(captured.body.store, false);
      assert.ok(captured.body.instructions.includes("Never return chain-of-thought"));
    }
  });

  test("missing context is model output and only asks for actually absent fields", async () => {
    const incomplete = { ...projects.commerce, constraints: "", additionalContext: "" };
    const result = await call("understandProject", { context: { project: incomplete } });
    assert.deepEqual(result.missingContext.map((item) => item.field), ["constraints", "additionalContext"]);
    assert.match(result.missingContext[0].prompt, /订单|权限|审计/);
  });
});

test("invalid model JSON is retried once and then validated", async () => {
  let attempts = 0;
  const upstream = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const input = JSON.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")).input);
    attempts += 1;
    const body = attempts === 1
      ? { id: "bad", model: "test", output: [{ type: "message", content: [{ type: "output_text", text: "{not-json" }] }] }
      : modelResponse(resultFor(input.operation, input, input.artifactKind), "good");
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify(body));
  });
  const upstreamUrl = await listen(upstream);
  const app = createAppServer({ env: { OPENAI_API_KEY: "test", OPENAI_BASE_URL: upstreamUrl } });
  const appUrl = await listen(app);
  try {
    const response = await fetch(`${appUrl}/api/agent`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operation: "understandProject", payload: { context: { project: projects.reading } } }) });
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.equal(result.meta.attempts, 2);
    assert.equal(attempts, 2);
  } finally {
    await close(app);
    await close(upstream);
  }
});

test("DeepSeek uses Chat Completions JSON mode and accepts message content", async () => {
  const expected = resultFor("understandProject", { context: { project: projects.commerce } });
  let request;
  const result = await callStructuredModel({
    operation: "understandProject",
    payload: { context: { project: projects.commerce } },
    config: getConfig({
      OPENAI_API_KEY: "deepseek-test-key",
      OPENAI_BASE_URL: "https://api.deepseek.com/v1",
      OPENAI_MODEL: "deepseek-v4-flash",
    }),
    fetchImpl: async (url, options) => {
      request = { url, body: JSON.parse(options.body) };
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            id: "ds_test",
            model: "deepseek-v4-flash",
            choices: [{ message: { role: "assistant", content: ["\\n", "```json\\n", JSON.stringify(expected), "\\n```"].join("") } }],
          };
        },
      };
    },
  });

  assert.equal(request.url, "https://api.deepseek.com/v1/chat/completions");
  assert.equal(request.body.model, "deepseek-v4-flash");
  assert.equal(request.body.response_format.type, "json_object");
  assert.equal(request.body.max_tokens, 5000);
  assert.equal(request.body.stream, false);
  assert.equal(request.body.messages[0].role, "system");
  assert.match(request.body.messages[0].content, /JSON Schema/);
  assert.equal(request.body.messages[1].role, "user");
  assert.deepEqual(result.data, expected);
  assert.equal(result.meta.provider, "deepseek");
});

test("structured output parser accepts text blocks with a JSON wrapper", async () => {
  const expected = resultFor("generateInsights", { context: { project: projects.reading } });
  const result = await callStructuredModel({
    operation: "generateInsights",
    payload: { context: { project: projects.reading } },
    config: getConfig({ OPENAI_API_KEY: "test", OPENAI_BASE_URL: "http://provider.test/v1" }),
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      async json() {
        return {
          id: "responses_text_test",
          output: [{ type: "message", content: [
            { type: "reasoning", text: "private reasoning must not be returned" },
            { type: "text", text: ["Here is the JSON:\n", "```json\n", JSON.stringify(expected), "\n```"].join("") },
          ] }],
        };
      },
    }),
  });
  assert.deepEqual(result.data, expected);
});

test("V3 structured operations enforce visible directions and target-scoped revision previews", async (t) => {
  const sharedContent = {
    brand: "Focus Reader",
    eyebrow: "CONTINUE · 8 MIN",
    title: "继续刚才的故事",
    subtitle: "已保存到第 4 页，准备好时再回来。",
    primaryAction: "继续第 4 页",
    secondaryAction: "选择其他故事",
    supportingItems: [{ label: "本周阅读", value: "42 分钟" }, { label: "已完成", value: "3 章" }, { label: "恢复位置", value: "第 4 页" }],
    navigation: ["首页", "阅读", "我的"],
  };
  const directions = {
    sharedContent,
    directions: [
      { id: "direction-a", name: "Calm task focus", principle: "Primary task first", suitableFor: "低认知负荷", changed: ["纵向布局", "克制层级", "宽松间距"], tradeoff: "信息密度更低", visual: { layout: "focus-stack", typeScale: "calm", spacing: "airy", colorSystem: "warm-neutral", surface: "soft-cards", alignment: "left" } },
      { id: "direction-b", name: "Editorial momentum", principle: "Action through contrast", suitableFor: "快速扫描", changed: ["编辑网格", "强标题", "紧凑间距"], tradeoff: "视觉张力更高", visual: { layout: "editorial-grid", typeScale: "expressive", spacing: "compact", colorSystem: "cool-contrast", surface: "flat-sections", alignment: "center" } },
    ],
  };
  const plan = {
    summary: "单一移动首页计划",
    insights: [
      { statement: "需要快速恢复阅读", basis: "input", evidence: "项目目标" },
      { statement: "单一主行动可能更易理解", basis: "assumption", evidence: "待测试" },
      { statement: "保留阅读位置", basis: "input", evidence: "设计意图" },
    ],
    principles: [{ title: "Primary task first", detail: "先显示继续阅读" }, { title: "Stable context", detail: "保留内容" }, { title: "Visible tradeoffs", detail: "说明代价" }],
    flow: ["打开首页", "理解状态", "继续阅读", "完成章节"],
    screen: { name: "Home", purpose: "恢复阅读", primaryAction: "继续第 4 页", sections: ["状态", "核心任务", "支持信息"] },
    constraints: ["保留导航", "触控区至少 48px"],
  };
  const artifact = { sharedContent, direction: directions.directions[0] };
  const candidateArtifact = structuredClone(artifact);
  candidateArtifact.sharedContent.title = "继续你的森林故事";
  const preview = {
    target: "title",
    scope: ["sharedContent.title"],
    changes: [{ path: "sharedContent.title", before: sharedContent.title, after: candidateArtifact.sharedContent.title }],
    candidate: candidateArtifact,
    rationale: "标题更具体",
    benefit: "更容易识别上次任务",
    tradeoff: "开放解释空间更少",
  };
  const review = {
    summary: "仍有待验证假设和审美取舍。",
    items: [
      { id: "c1", type: "constraint", status: "pass", title: "导航保留", observation: "三项导航存在", basis: "项目约束", benefit: "保持任务", tradeoff: "探索范围较小", recommendation: "保留" },
      { id: "h1", type: "assumption", status: "open", title: "主行动易懂", observation: "尚未测试", basis: "无用户证据", benefit: "确认理解", tradeoff: "需要测试", recommendation: "首次点击测试" },
      { id: "a1", type: "aesthetic", status: "open", title: "稳定感", observation: "暖色克制", basis: "设计意图", benefit: "更平静", tradeoff: "行动感较弱", recommendation: "由用户决定" },
    ],
  };
  const outputs = { generateDesignPlan: plan, generateDirections: directions, previewDirectionRevision: preview, reviewDirection: review };
  const config = getConfig({ OPENAI_API_KEY: "deepseek-test", OPENAI_BASE_URL: "https://api.deepseek.com/v1", OPENAI_MODEL: "deepseek-v4-flash" });
  async function call(operation, payload, override) {
    return callStructuredModel({
      operation,
      payload,
      config,
      fetchImpl: async (_url, options) => {
        const body = JSON.parse(options.body);
        const input = JSON.parse(body.messages[1].content);
        const data = override || outputs[input.operation];
        return { ok: true, status: 200, async json() { return { id: `ds_${operation}`, model: "deepseek-v4-flash", choices: [{ message: { content: JSON.stringify(data) } }] }; } };
      },
    });
  }

  assert.deepEqual((await call("generateDesignPlan", { context: { project: projects.reading } })).data, plan);
  assert.deepEqual((await call("generateDirections", { context: { project: projects.reading }, plan })).data, directions);
  const previewResult = await call("previewDirectionRevision", { context: { project: projects.reading }, artifact, userInstruction: "修改标题", target: "title" });
  assert.equal(previewResult.data.candidate.sharedContent.title, "继续你的森林故事");
  assert.deepEqual(previewResult.data.candidate.sharedContent.navigation, artifact.sharedContent.navigation);
  assert.deepEqual((await call("reviewDirection", { context: { project: projects.reading }, artifact, plan })).data, review);

  const invalidMetadata = [
    ["wrong before value", p => { p.changes[0].before = "不是原始标题"; }],
    ["wrong after value", p => { p.changes[0].after = "不是候选标题"; }],
    ["wrong scope", p => { p.scope = ["direction.visual.colorSystem"]; }],
    ["duplicate scope", p => { p.scope.push(p.scope[0]); }],
    ["duplicate change", p => { p.changes.push({ ...p.changes[0] }); }],
    ["omitted change", p => { p.changes = []; }],
    ["omitted scope", p => { p.scope = []; }],
  ];
  for (const [name, alter] of invalidMetadata) {
    await t.test(`rejects ${name}`, async () => {
      const misleading = structuredClone(preview);
      alter(misleading);
      await assert.rejects(
        call("previewDirectionRevision", { context: { project: projects.reading }, artifact, userInstruction: "修改标题", target: "title" }, misleading),
        error => error.code === "AI_SCHEMA_INVALID",
      );
    });
  }

  const invalidPreview = structuredClone(preview);
  invalidPreview.candidate.sharedContent.navigation[0] = "发现";
  await assert.rejects(
    call("previewDirectionRevision", { context: { project: projects.reading }, artifact, userInstruction: "只修改标题", target: "title" }, invalidPreview),
    (error) => error.code === "AI_SCHEMA_INVALID" && error.details.some((detail) => detail.includes("sharedContent.navigation.0")),
  );
});

test("missing key and repeated upstream failure return safe structured API errors", async () => {
  const unconfigured = createAppServer({ env: {} });
  const unconfiguredUrl = await listen(unconfigured);
  try {
    const health = await (await fetch(`${unconfiguredUrl}/api/health`)).json();
    assert.equal(health.configured, false);
    const response = await fetch(`${unconfiguredUrl}/api/agent`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operation: "generateInsights", payload: { context: { project: projects.reading } } }) });
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.equal(body.error.code, "AI_NOT_CONFIGURED");
  } finally {
    await close(unconfigured);
  }

  let attempts = 0;
  const failingUpstream = createServer((request, response) => {
    attempts += 1;
    request.resume();
    response.writeHead(500, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ error: { message: "temporary upstream failure" } }));
  });
  const failingUrl = await listen(failingUpstream);
  const app = createAppServer({ env: { OPENAI_API_KEY: "test", OPENAI_BASE_URL: failingUrl } });
  const appUrl = await listen(app);
  try {
    const response = await fetch(`${appUrl}/api/agent`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operation: "generateInsights", payload: { context: { project: projects.commerce } } }) });
    const body = await response.json();
    assert.equal(response.status, 502);
    assert.equal(body.error.code, "AI_API_ERROR");
    assert.equal(body.error.retryable, true);
    assert.equal(attempts, 2);
  } finally {
    await close(app);
    await close(failingUpstream);
  }
});
