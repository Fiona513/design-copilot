import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, test } from "node:test";
import vm from "node:vm";
import { projects } from "./fixtures.mjs";

const appSource = await readFile(new URL("../v3-phase1.js", import.meta.url), "utf8");

function classList() {
  const values = new Set();
  return {
    toggle(item, force) {
      if (force === true) values.add(item);
      else if (force === false) values.delete(item);
      else if (values.has(item)) values.delete(item);
      else values.add(item);
      return values.has(item);
    },
    contains: (item) => values.has(item),
  };
}

function element(extra = {}) {
  return {
    textContent: "",
    innerHTML: "",
    disabled: false,
    className: "",
    classList: classList(),
    dataset: {},
    open: false,
    addEventListener() {},
    setAttribute() {},
    append() {},
    remove() {},
    click() {},
    close() { this.open = false; },
    showModal() { this.open = true; },
    insertAdjacentHTML(_position, html) { this.innerHTML += html; },
    ...extra,
  };
}

function makeStorage(seed = {}) {
  const data = new Map(Object.entries(seed));
  return {
    data,
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { data.set(key, String(value)); },
    removeItem(key) { data.delete(key); },
  };
}

function makeHarness({ storage = makeStorage(), fetchImpl = () => { throw new Error("Unexpected network request"); } } = {}) {
  const handlers = {};
  const dom = {
    "#context-content": element(), "#canvas-content": element(), "#agent-content": element(), "#canvas-title": element(), "#canvas-eyebrow": element(), "#canvas-meta": element(), "#project-status": element(),
    ".provider-badge": element(), ".agent-state-text": element(), "#next-step-copy": element(), ".footer-primary": element(), ".terminate-task": element(), ".export-button": element(),
    "#history-dialog": element(), "#history-list": element(), "#confirm-dialog": element(), ".mvp-toast": element(),
  };
  const steps = ["understand", "plan", "generate", "review"].map((stage) => element({ dataset: { stage } }));
  const document = {
    body: element(),
    querySelector(selector) { return dom[selector] || null; },
    querySelectorAll(selector) { return selector === ".step" ? steps : []; },
    addEventListener(type, callback) { handlers[type] = callback; },
    createElement() { return element(); },
  };
  const window = { setTimeout(callback) { callback(); return 1; }, clearTimeout() {} };
  const context = {
    window,
    document,
    localStorage: storage,
    navigator: {},
    location: { href: "http://localhost/" },
    fetch: fetchImpl,
    FormData: class { constructor(form) { this.form = form; } getAll(name) { return this.form.values?.[name] || []; } },
    FileReader: class { readAsDataURL() { this.result = "data:image/png;base64,aGVsbG8="; this.onload(); } },
    Blob,
    URL: { createObjectURL: () => "blob:test", revokeObjectURL() {} },
    AbortController,
    Date,
    Math,
    JSON,
    console,
    setTimeout: window.setTimeout,
    clearTimeout: window.clearTimeout,
  };
  vm.createContext(context);
  vm.runInContext(appSource, context, { filename: "app.js" });
  return { storage, debug: window.DesignCopilotV3Debug, dom, handlers };
}

describe("Design Copilot V3 decision flow", () => {
  const clickAction = (harness, action, data = {}) => harness.handlers.click({ target: { closest: () => ({ dataset: { action, ...data } }) } });

  test("reference selection is explicit and old project results are ignored", async () => {
    let resolveResponse;
    const h = makeHarness({ fetchImpl: () => new Promise((resolve) => { resolveResponse = resolve; }) });
    h.dom["#reference-status"] = element();
    h.debug.createProject(projects.reading, true);
    const initialNotes = h.debug.getState().designIntent.referenceNotes;
    h.handlers.change({ target: { matches: (selector) => selector === "#reference-file", files: [{ name: "sample.png", type: "image/png", size: 100 }] } });
    clickAction(h, "analyze-reference");
    resolveResponse({ ok: true, json: async () => ({ ok: true, data: { colors: ["蓝色"], typography: [], layout: ["纵向"], limitations: ["未验证"] } }) });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(h.debug.getState().designIntent.referenceNotes, initialNotes);
    h.handlers.change({ target: { matches: (selector) => selector === '#reference-form input[name="feature"]', checked: true, value: "色彩：蓝色" } });
    const restored = makeHarness({ storage: h.storage });
    assert.match(restored.dom["#context-content"].innerHTML, /色彩：蓝色/);
    assert.match(restored.dom["#context-content"].innerHTML, /checked/);
    assert.doesNotMatch(h.storage.getItem(h.debug.storageKeys.active), /data:image/);
    h.handlers.submit({ preventDefault() {}, target: { id: "reference-form", values: { feature: ["色彩：蓝色"] } } });
    const notes = h.debug.getState().designIntent.referenceNotes;
    assert.match(notes, /色彩：蓝色/);
    assert.doesNotMatch(notes, /纵向/);
    h.handlers.change({ target: { matches: (selector) => selector === "#reference-file", files: [{ name: "other.png", type: "image/png", size: 100 }] } });
    clickAction(h, "analyze-reference");
    h.debug.createProject(projects.commerce, true);
    resolveResponse({ ok: true, json: async () => ({ ok: true, data: { colors: ["过期结果"], typography: [], layout: [], limitations: ["未验证"] } }) });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(h.debug.getState().project.projectName, projects.commerce.projectName);
    assert.doesNotMatch(h.dom["#context-content"].innerHTML, /过期结果/);
  });

  test("reference analysis finishing preserves the active revision draft", async () => {
    let resolveResponse;
    const h = makeHarness({ fetchImpl: () => new Promise((resolve) => { resolveResponse = resolve; }) });
    h.dom["#reference-status"] = element();
    h.debug.createProject(projects.reading, true);
    await h.debug.generatePlan(); await h.debug.generateDirections(); await h.debug.selectDirection("direction-a");
    const projectId = h.debug.getState().project.id;
    let canvasHtml = "";
    Object.defineProperty(h.dom["#canvas-content"], "innerHTML", {
      get() { return canvasHtml; },
      set(value) {
        canvasHtml = value;
        if (value.includes('id="revision-form"')) h.dom["#revision-form"] = { dataset: { projectId }, elements: { target: { value: "title", selectedOptions: [{ textContent: "首页标题" }] }, instruction: { value: "" } } };
        else delete h.dom["#revision-form"];
      },
      configurable: true,
    });
    h.dom["#revision-form"] = { dataset: { projectId }, elements: { target: { value: "cardText", selectedOptions: [{ textContent: "第一张卡片标题" }] }, instruction: { value: "保留草稿" } } };
    h.handlers.change({ target: { matches: (selector) => selector === "#reference-file", files: [{ name: "sample.png", type: "image/png", size: 100 }] } });
    clickAction(h, "analyze-reference");
    resolveResponse({ ok: true, json: async () => ({ ok: true, data: { colors: ["蓝色"], typography: [], layout: [], limitations: ["未验证"] } }) });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(h.dom["#revision-form"].elements.target.value, "cardText");
    assert.equal(h.dom["#revision-form"].elements.instruction.value, "保留草稿");
  });

  test("creating or resetting projects discards late results and clears stale retry actions", async () => {
    const h = makeHarness();
    h.debug.createProject(projects.reading, true);
    const pending = h.debug.generatePlan();
    h.debug.createProject(projects.commerce, true);
    await pending;
    assert.equal(h.debug.getState().project.projectName, projects.commerce.projectName);
    assert.equal(h.debug.getState().designPlan, null);
    assert.equal(h.debug.getState().status, "intent");
    clickAction(h, "retry-ai");
    assert.equal(h.debug.getState().runtime.isRunning, false);
    const second = h.debug.generatePlan();
    clickAction(h, "confirm-new");
    await second;
    assert.equal(h.debug.getState().project, null);
    assert.equal(h.debug.getState().designPlan, null);
    assert.equal(h.debug.getState().status, "create");
  });

  test("loading a historical project prevents pending candidates from another project attaching", async () => {
    const h = makeHarness();
    h.debug.createProject(projects.reading, true);
    await h.debug.generatePlan(); await h.debug.generateDirections(); await h.debug.selectDirection("direction-a");
    h.debug.completeTask();
    const saved = JSON.parse(h.storage.getItem("design-copilot-v3-history"))[0];
    h.debug.createProject(projects.commerce, true);
    await h.debug.generatePlan(); await h.debug.generateDirections(); await h.debug.selectDirection("direction-a");
    const pending = h.debug.previewRevision("title", "商城专用标题");
    clickAction(h, "load-history", { id: saved.id });
    await pending;
    clickAction(h, "retry-ai");
    assert.equal(h.debug.getState().project.projectName, projects.reading.projectName);
    assert.equal(h.debug.getState().candidate, null);
    assert.equal(h.debug.getState().status, "complete");
    assert.deepEqual(h.debug.getState().currentVersion.artifact, saved.state.currentVersion.artifact);
    assert.equal(h.debug.getState().runtime.isRunning, false);
  });

  test("undo and reload preserve monotonic version numbers and explicit parent identity", async () => {
    const h = makeHarness();
    h.debug.createProject(projects.reading, true);
    await h.debug.generatePlan(); await h.debug.generateDirections(); await h.debug.selectDirection("direction-a");
    const firstId = h.debug.getState().currentVersion.id;
    await h.debug.previewRevision("title", "第一个标题"); await h.debug.applyCandidate();
    await h.debug.undoAccepted();
    const restored = makeHarness({ storage: h.storage });
    await restored.debug.previewRevision("title", "第二个标题");
    assert.match(restored.dom["#canvas-content"].innerHTML, /应用后才会生成 V3/);
    await restored.debug.applyCandidate();
    const s = restored.debug.getState();
    assert.equal(JSON.stringify(s.acceptedVersions.map(v => v.number)), "[1,2,3]");
    assert.equal(new Set(s.acceptedVersions.map(v => v.id)).size, 3);
    assert.equal(s.currentVersion.parentVersionId, firstId);
    assert.equal(s.currentVersion.basedOnVersion, 1);
    assert.equal(s.decisions[0].versionId, s.currentVersion.id);
    assert.equal(s.review.checkedVersionId, s.currentVersion.id);
  });

  test("candidates based on another version or project cannot be applied", async () => {
    const h = makeHarness();
    h.debug.createProject(projects.reading, true);
    await h.debug.generatePlan(); await h.debug.generateDirections(); await h.debug.selectDirection("direction-a");
    await h.debug.previewRevision("title", "不可应用的标题");
    const original = h.debug.getState();
    for (const field of ["baseVersionId", "projectId"]) {
      const altered = structuredClone(original);
      altered.candidate[field] = "different-context";
      h.storage.setItem("design-copilot-v3-active", JSON.stringify(altered));
      const restored = makeHarness({ storage: h.storage });
      await restored.debug.applyCandidate();
      assert.deepEqual(restored.debug.getState().currentVersion, original.currentVersion);
      assert.equal(restored.debug.getState().candidate, null);
    }
  });

  test("legacy saved duplicate numbers acquire stable identities without losing artifacts", async () => {
    const h = makeHarness();
    h.debug.createProject(projects.reading, true);
    await h.debug.generatePlan(); await h.debug.generateDirections(); await h.debug.selectDirection("direction-a");
    await h.debug.previewRevision("title", "旧 V2"); await h.debug.applyCandidate();
    const legacy = structuredClone(h.debug.getState());
    const other = structuredClone(legacy.currentVersion);
    other.artifact.sharedContent.title = "另一个旧 V2";
    legacy.acceptedVersions.push(other);
    delete legacy.versionSequence;
    for (const v of [...legacy.acceptedVersions, ...legacy.undoStack, legacy.currentVersion]) delete v.id;
    h.storage.setItem("design-copilot-v3-active", JSON.stringify(legacy));
    const restored = makeHarness({ storage: h.storage });
    assert.equal(new Set(restored.debug.getState().acceptedVersions.map(v => v.id)).size, 3);
    assert.equal(restored.debug.getState().acceptedVersions[2].artifact.sharedContent.title, "另一个旧 V2");
    await restored.debug.previewRevision("title", "新 V3"); await restored.debug.applyCandidate();
    assert.equal(restored.debug.getState().currentVersion.number, 3);
  });

  test("intent edits invalidate checks and candidates, survive reload, and require fresh review before completion", async () => {
    const storage = makeStorage();
    const { debug } = makeHarness({ storage });
    debug.createProject(projects.reading, true);
    await debug.generatePlan();
    await debug.generateDirections();
    await debug.selectDirection("direction-b");
    const accepted = debug.getState().currentVersion;
    const reviewBefore = debug.getState().review;
    debug.updateIntent({ ...debug.getState().designIntent });
    assert.deepEqual(debug.getState().review, reviewBefore, "saving unchanged intent retains review");
    await debug.previewRevision("title", "新的标题");
    debug.updateIntent({ feeling: "更安静，减少视觉刺激" });
    assert.equal(debug.getState().review, null);
    assert.equal(debug.getState().candidate, null);
    assert.equal(debug.getState().designPlan, null);
    assert.deepEqual(debug.getState().currentVersion, accepted);
    debug.completeTask();
    assert.equal(debug.getState().status, "selected");
    assert.equal(storage.getItem("design-copilot-v3-history"), null);
    const restored = makeHarness({ storage });
    assert.match(restored.dom["#canvas-content"].innerHTML, /设计意图已更新，需要重新复查/);
    assert.equal(restored.debug.getState().reviewStale, true);
    await restored.debug.reviewCurrent();
    assert.equal(restored.debug.getState().reviewStale, false);
    restored.debug.completeTask();
    assert.equal(restored.debug.getState().status, "complete");
    restored.debug.updateIntent({ mustKeep: "保留全部正文" });
    assert.equal(restored.debug.getState().status, "selected");
    assert.equal(restored.debug.getState().review, null);
    assert.ok(JSON.parse(storage.getItem("design-copilot-v3-history"))[0].state.review, "completed history remains an immutable snapshot");
  });

  test("intent edit cancels an in-flight old review and regenerates planning before selection", async () => {
    const { debug } = makeHarness();
    debug.createProject(projects.reading, true);
    await debug.generatePlan();
    await debug.generateDirections();
    debug.updateIntent({ feeling: "宁静" });
    assert.equal(debug.getState().status, "intent");
    assert.equal(debug.getState().directions, null);
    await debug.generatePlan();
    await debug.generateDirections();
    await debug.selectDirection("direction-a");
    const pending = debug.reviewCurrent();
    debug.updateIntent({ feeling: "更鲜明" });
    await pending;
    assert.equal(debug.getState().review, null, "late review must not overwrite invalidation");
    assert.equal(debug.getState().runtime.isRunning, false);
    debug.stopTask();
    debug.updateIntent({ feeling: "安静" });
    assert.equal(debug.getState().status, "stopped");
    debug.resumeTask();
    assert.equal(debug.getState().status, "selected");
    assert.equal(debug.getState().review, null);
  });

  test("prototype task, cards and navigation are interactive simulations without changing the accepted version", async () => {
    const h = makeHarness();
    h.debug.createProject(projects.reading, true);
    await h.debug.generatePlan();
    await h.debug.generateDirections();
    await h.debug.selectDirection("direction-a");
    const before = h.debug.getState().currentVersion;
    clickAction(h, "toggle-experience");
    assert.match(h.dom["#canvas-content"].innerHTML, /data-action="experience-start"/);
    assert.match(h.dom["#canvas-content"].innerHTML, /data-action="experience-card"/);
    assert.match(h.dom["#canvas-content"].innerHTML, /data-action="experience-nav"/);
    clickAction(h, "experience-card", { index: "0" });
    assert.match(h.dom["#canvas-content"].innerHTML, /模拟体验/);
    assert.match(h.dom["#canvas-content"].innerHTML, /data-action="experience-home"/);
    clickAction(h, "experience-home");
    clickAction(h, "experience-nav", { index: "1" });
    assert.match(h.dom["#canvas-content"].innerHTML, /这是导航体验示例/);
    assert.match(h.dom["#canvas-content"].innerHTML, /class="active" type="button" data-action="experience-nav" data-index="1" aria-current="page"/);
    clickAction(h, "experience-nav", { index: "0" });
    assert.match(h.dom["#canvas-content"].innerHTML, /data-action="experience-start"/);
    assert.doesNotMatch(h.dom["#canvas-content"].innerHTML, /这是导航体验示例/);
    clickAction(h, "experience-start");
    assert.match(h.dom["#canvas-content"].innerHTML, /模拟步骤 1/);
    clickAction(h, "experience-next");
    assert.match(h.dom["#canvas-content"].innerHTML, /模拟步骤 2/);
    clickAction(h, "experience-previous");
    assert.match(h.dom["#canvas-content"].innerHTML, /模拟步骤 1/);
    assert.deepEqual(h.debug.getState().currentVersion, before);
  });

  test("starting another project clears transient prototype navigation", async () => {
    const h = makeHarness();
    h.debug.createProject(projects.reading, true);
    await h.debug.generatePlan();
    await h.debug.generateDirections();
    await h.debug.selectDirection("direction-a");
    clickAction(h, "toggle-experience");
    clickAction(h, "experience-nav", { index: "1" });
    h.debug.createProject(projects.commerce, true);
    await h.debug.generatePlan();
    await h.debug.generateDirections();
    await h.debug.selectDirection("direction-a");
    assert.match(h.dom["#canvas-content"].innerHTML, /体验首页任务/);
    assert.doesNotMatch(h.dom["#canvas-content"].innerHTML, /这是导航体验示例/);
  });

  test("unaccepted candidates do not change current version and title edits preserve navigation/body", async () => {
    const harness = makeHarness({ storage: makeStorage({ "design-copilot-v2-active": "legacy-v2-state" }) });
    const { debug } = harness;
    debug.createProject(projects.reading, true);
    debug.updateIntent({ feeling: "安静、可靠、没有惩罚感", referenceNotes: "以低认知负荷原则命名", mustKeep: "阅读位置、主行动和底部导航" });
    await debug.generatePlan();
    await debug.generateDirections();

    let state = debug.getState();
    assert.equal(state.status, "directions");
    assert.equal(state.runtime.provider, "local-demo");
    assert.equal(state.directions.directions.length, 2);
    assert.notDeepEqual(state.directions.directions[0].visual, state.directions.directions[1].visual);
    assert.equal(state.directions.sharedContent.title, "继续刚才的故事");

    await debug.selectDirection("direction-a");
    state = debug.getState();
    const acceptedBefore = structuredClone(state.currentVersion.artifact);
    assert.equal(state.currentVersion.number, 1);
    assert.equal(state.review.items.some((item) => item.status === "open"), true);

    await debug.previewRevision("title", "把标题改为“继续你的森林故事”");
    state = debug.getState();
    assert.equal(state.status, "candidate");
    assert.deepEqual(state.currentVersion.artifact, acceptedBefore, "candidate preview must not mutate accepted artifact");
    assert.equal(state.candidate.candidate.sharedContent.title, "继续你的森林故事");
    assert.deepEqual(state.candidate.candidate.sharedContent.navigation, acceptedBefore.sharedContent.navigation);
    assert.equal(state.candidate.candidate.sharedContent.subtitle, acceptedBefore.sharedContent.subtitle);
    assert.equal(state.candidate.changes.length, 1);
    assert.equal(state.candidate.changes[0].path, "sharedContent.title");

    debug.discardCandidate();
    state = debug.getState();
    assert.equal(state.currentVersion.number, 1);
    assert.deepEqual(state.currentVersion.artifact, acceptedBefore);
  });

  test("consecutive accepted revisions preserve earlier choices and completion reports open checks honestly", async () => {
    const storage = makeStorage({ "design-copilot-v2-history": "legacy-history" });
    const { debug } = makeHarness({ storage });
    debug.createProject(projects.reading, true);
    await debug.generatePlan();
    await debug.generateDirections();
    await debug.selectDirection("direction-a");

    await debug.previewRevision("title", "继续你的森林故事");
    await debug.applyCandidate();
    let state = debug.getState();
    assert.equal(state.currentVersion.number, 2);
    assert.equal(state.currentVersion.artifact.sharedContent.title, "继续你的森林故事");
    const navigationAfterTitle = structuredClone(state.currentVersion.artifact.sharedContent.navigation);

    await debug.previewRevision("primaryAction", "从第 4 页继续");
    await debug.applyCandidate();
    state = debug.getState();
    assert.equal(state.currentVersion.number, 3);
    assert.equal(state.currentVersion.artifact.sharedContent.title, "继续你的森林故事", "second revision must keep first accepted revision");
    assert.equal(state.currentVersion.artifact.sharedContent.primaryAction, "从第 4 页继续");
    assert.deepEqual(state.currentVersion.artifact.sharedContent.navigation, navigationAfterTitle);
    assert.equal(state.undoStack.length, 2);

    debug.completeTask();
    state = debug.getState();
    const openCount = state.review.items.filter((item) => item.status === "open").length;
    assert.equal(state.status, "complete");
    assert.ok(openCount > 0);
    assert.match(state.events[0].detail, new RegExp(`仍有 ${openCount} 项未解决`));
    assert.equal(storage.getItem("design-copilot-v2-history"), "legacy-history", "V2 storage must remain untouched");
    assert.ok(storage.getItem("design-copilot-v3-history"));
  });

  test("card candidate changes only the selected card and can be discarded or applied", async () => {
    const { debug } = makeHarness();
    debug.createProject(projects.reading, true);
    await debug.generatePlan(); await debug.generateDirections(); await debug.selectDirection("direction-a");
    const original = debug.getState().currentVersion.artifact;
    await debug.previewRevision("cardText", "把卡片标题改为“阅读记录”");
    let state = debug.getState();
    assert.deepEqual(state.currentVersion.artifact, original);
    assert.equal(state.candidate.candidate.sharedContent.supportingItems[0].label, "阅读记录");
    assert.deepEqual(state.candidate.candidate.sharedContent.supportingItems.slice(1), original.sharedContent.supportingItems.slice(1));
    assert.deepEqual(state.candidate.candidate.sharedContent.navigation, original.sharedContent.navigation);
    debug.discardCandidate();
    assert.deepEqual(debug.getState().currentVersion.artifact, original);
    await debug.previewRevision("cardText", "把卡片标题改为“阅读记录”"); await debug.applyCandidate();
    state = debug.getState();
    assert.equal(state.currentVersion.artifact.sharedContent.supportingItems[0].label, "阅读记录");
    assert.equal(state.currentVersion.artifact.sharedContent.title, original.sharedContent.title);
  });

  test("stop and resume preserve the V3 task without writing a late result", async () => {
    const { debug } = makeHarness();
    debug.createProject(projects.commerce, true);
    await debug.generatePlan();
    const before = debug.getState().designPlan;
    debug.stopTask();
    let state = debug.getState();
    assert.equal(state.status, "stopped");
    assert.deepEqual(state.designPlan, before);
    debug.resumeTask();
    state = debug.getState();
    assert.equal(state.status, "plan");
    assert.deepEqual(state.designPlan, before);
  });
});
