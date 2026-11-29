(() => {
  "use strict";

  const ACTIVE_KEY = "design-copilot-v3-active";
  const HISTORY_KEY = "design-copilot-v3-history";
  const LEGACY_KEYS = ["design-copilot-v2-active", "design-copilot-v2-history"];
  const VERSION = 3;
  const REVIEW_TYPES = {
    constraint: { label: "约束检查", tone: "constraint" },
    assumption: { label: "待验证假设", tone: "assumption" },
    aesthetic: { label: "审美建议", tone: "aesthetic" },
  };

  // Keep the original V2.1 starter cases and form structure. V3 adds intent,
  // comparison and revision decisions after project creation.
  const PRESETS = {
    adhd: {
      label: "ADHD 儿童低认知负荷阅读（Golden Path）",
      projectName: "Focus Reader",
      productDescription: "为 8–12 岁 ADHD 儿童设计一个低认知负荷阅读产品，帮助孩子开始阅读、在分心后恢复，并获得清晰的完成反馈。",
      targetUsers: "8–12 岁 ADHD 儿童，以及陪伴阅读的家长",
      platform: "iOS / iPadOS",
      goal: "降低开始阅读和中断恢复的认知成本，提高一次阅读任务的完成率",
      constraints: "",
      additionalContext: "",
    },
    commerce: {
      label: "移动电商首页（V1 Preset）",
      projectName: "Weekend Market",
      productDescription: "设计一个移动电商首页，帮助用户发现限时商品并快速进入购买路径。",
      targetUsers: "18–35 岁移动购物用户",
      platform: "iOS / Android",
      goal: "缩短从发现商品到进入结算的路径",
      constraints: "保留现有分类与购物车入口；首屏不超过两个促销焦点",
      additionalContext: "用户多在通勤和午休的碎片时间浏览",
    },
    productivity: {
      label: "效率工作台（V1 Preset）",
      projectName: "Daily Workbench",
      productDescription: "设计一个个人效率工作台，集中呈现今日重点、即将到期任务和项目入口。",
      targetUsers: "需要管理多个并行项目的知识工作者",
      platform: "Responsive Web",
      goal: "让用户在一分钟内判断今天最重要的工作",
      constraints: "兼容 1280px 桌面端；沿用现有任务数据模型",
      additionalContext: "用户每天早晨和午后各检查一次工作台",
    },
  };

  const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const deepClone = (value) => JSON.parse(JSON.stringify(value));
  const esc = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
  const cleanLines = (value) => String(value || "").split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
  const CHANGE_LABELS = {
    "sharedContent.title": "首页标题", "sharedContent.primaryAction": "主按钮文案", "sharedContent.supportingItems.0.label": "第一张卡片标题",
    "direction.visual.layout": "布局结构", "direction.visual.spacing": "间距节奏",
    "direction.visual.colorSystem": "色彩系统", "direction.visual.typeScale": "字体层级",
    "direction.visual.surface": "内容分区", "direction.visual.alignment": "对齐方式",
  };
  const VISUAL_LABELS = { "focus-stack": "纵向聚焦", "editorial-grid": "编辑式分区", airy: "宽松", compact: "紧凑", "warm-neutral": "暖中性色", "cool-contrast": "冷色对比", "earth-sage": "自然鼠尾草绿", "vivid-coral": "活力珊瑚色", calm: "克制", expressive: "鲜明", "soft-cards": "柔和卡片", "flat-sections": "平面分区", left: "左对齐", center: "居中" };
  const changeLabel = (path) => CHANGE_LABELS[path] || "设计属性";
  const changeValue = (path, value) => path.startsWith("direction.visual.") ? (VISUAL_LABELS[value] || value) : value;
  const formatTime = (value = new Date().toISOString()) => new Date(value).toLocaleString("zh-CN", { hour12: false });

  function classify(context) {
    const project = context?.project || {};
    const source = JSON.stringify(project);
    if (/ADHD|注意力|阅读|儿童|绘本|read/i.test(source)) return "reading";
    if (/电商|商城|商品|订单|库存|商家|commerce|order|inventory/i.test(source)) return "commerce";
    if (/效率|任务|项目|协作|日程|productivity|task|todo/i.test(source)) return "productivity";
    return "generic";
  }

  function profileFor(context) {
    const project = context?.project || {};
    const type = classify(context);
    const profiles = {
      reading: {
        brand: project.projectName || "Focus Reader",
        eyebrow: "CONTINUE · 8 MIN",
        title: "继续刚才的故事",
        subtitle: "已保存到第 4 页，准备好时再回来。",
        primaryAction: "继续第 4 页",
        secondaryAction: "选择其他故事",
        items: [{ label: "本周阅读", value: "42 分钟" }, { label: "已完成", value: "3 章" }, { label: "恢复位置", value: "第 4 页" }],
        nav: ["首页", "阅读", "我的"],
        task: "低压力地恢复并完成短时阅读",
      },
      commerce: {
        brand: project.projectName || "Seller Desk",
        eyebrow: "12 ORDERS · NEED ATTENTION",
        title: "先处理履约风险",
        subtitle: "库存冲突与地址异常已按紧急程度排序。",
        primaryAction: "查看异常订单",
        secondaryAction: "打开全部订单",
        items: [{ label: "高风险", value: "12 单" }, { label: "库存冲突", value: "9 SKU" }, { label: "待分配", value: "4 人" }],
        nav: ["概览", "订单", "账户"],
        task: "快速识别并处理最高风险的异常订单",
      },
      productivity: {
        brand: project.projectName || "Daymark",
        eyebrow: "TODAY · 3 PRIORITIES",
        title: "先完成最重要的一件事",
        subtitle: "保留当前上下文，把其余任务放到稍后。",
        primaryAction: "开始专注",
        secondaryAction: "查看今日计划",
        items: [{ label: "优先任务", value: "3 项" }, { label: "专注时间", value: "50 分钟" }, { label: "待安排", value: "6 项" }],
        nav: ["今天", "计划", "我的"],
        task: "快速进入当前最重要的任务",
      },
      generic: {
        brand: project.projectName || "Northstar",
        eyebrow: "READY FOR THE NEXT STEP",
        title: project.goal || "从最重要的任务开始",
        subtitle: project.productDescription || "保持上下文清楚，并提供一个明确的下一步。",
        primaryAction: "开始主要任务",
        secondaryAction: "查看全部内容",
        items: [{ label: "当前任务", value: "1 项" }, { label: "待处理", value: "4 项" }, { label: "本周进度", value: "68%" }],
        nav: ["首页", "任务", "我的"],
        task: project.goal || "完成核心任务",
      },
    };
    return profiles[type];
  }

  class LocalDemoProvider {
    async generateDesignPlan(context) {
      const profile = profileFor(context);
      const project = context.project || {};
      return {
        summary: `围绕“${profile.task}”整理一个移动 App 首页计划；先确认信息优先级，再比较两种视觉方向。`,
        insights: [
          { statement: `用户需要在进入首页后快速理解下一步：${profile.primaryAction}`, basis: "input", evidence: project.goal || "来自项目目标" },
          { statement: "用户更可能优先选择一个清楚的主行动，而不是同时比较多个入口", basis: "assumption", evidence: "尚无访谈或可用性测试，需要验证" },
          { statement: `必须保留的内容应在改版中持续可见：${context.designIntent?.mustKeep || "核心任务与导航"}`, basis: "input", evidence: "来自设计意图" },
        ],
        principles: [
          { title: "Primary task first", detail: "首屏先解释当前任务，再展示支持信息。" },
          { title: "Stable context", detail: "修改视觉方向时不改变共享内容、导航与任务。" },
          { title: "Visible tradeoffs", detail: "每个方向都说明收益和代价，不把偏好包装成事实。" },
        ],
        flow: ["打开首页", "理解当前状态", `选择“${profile.primaryAction}”`, "完成或返回", "查看结果"],
        screen: {
          name: "Mobile App Home",
          purpose: profile.task,
          primaryAction: profile.primaryAction,
          sections: ["品牌与状态", "核心任务", "支持信息", "底部导航"],
        },
        constraints: [project.constraints || "保持核心任务和导航不变", context.designIntent?.mustKeep || "保留已确认内容", "候选修改采用前不得覆盖当前版本"],
      };
    }

    async generateDirections(context) {
      const profile = profileFor(context);
      return {
        sharedContent: {
          brand: profile.brand,
          eyebrow: profile.eyebrow,
          title: profile.title,
          subtitle: profile.subtitle,
          primaryAction: profile.primaryAction,
          secondaryAction: profile.secondaryAction,
          supportingItems: profile.items,
          navigation: profile.nav,
        },
        directions: [
          {
            id: "direction-a",
            name: "清晰与留白",
            principle: "用留白和清楚的单一主行动降低第一次判断成本。",
            suitableFor: "目标强调快速理解、低认知负荷与稳定感时。",
            changed: ["纵向聚焦布局", "克制的字号层级", "更宽松的间距", "暖中性色与柔和卡片"],
            tradeoff: "支持信息更晚出现，单位屏幕内的信息量较少。",
            visual: { layout: "focus-stack", typeScale: "calm", spacing: "airy", colorSystem: "warm-neutral", surface: "soft-cards", alignment: "left" },
          },
          {
            id: "direction-b",
            name: "鲜明与节奏",
            principle: "用更强标题、紧凑节奏和分区对比建立行动动势。",
            suitableFor: "目标强调效率、主动感和更高信息扫描速度时。",
            changed: ["编辑式网格布局", "更强的标题层级", "紧凑的信息节奏", "冷色高对比与扁平分区"],
            tradeoff: "视觉张力更高，对低刺激或极简目标不一定合适。",
            visual: { layout: "editorial-grid", typeScale: "expressive", spacing: "compact", colorSystem: "cool-contrast", surface: "flat-sections", alignment: "center" },
          },
        ],
      };
    }

    async previewDirectionRevision(context, artifact, userInstruction, target) {
      const candidate = deepClone(artifact);
      const instruction = String(userInstruction || "").trim();
      const quoted = instruction.match(/[“"]([^”"]+)[”"]/u)?.[1];
      const concise = quoted || instruction.replace(/^(把|将|请)?(首页)?(主)?(标题|按钮|文案)(改为|调整为|变成)?[:：\s]*/u, "").trim();
      const changes = [];
      const addChange = (path, before, after) => changes.push({ path, before: String(before), after: String(after) });
      if (target === "title") {
        const before = candidate.sharedContent.title;
        candidate.sharedContent.title = concise || `${before}，从现在开始`;
        addChange("sharedContent.title", before, candidate.sharedContent.title);
      } else if (target === "primaryAction") {
        const before = candidate.sharedContent.primaryAction;
        candidate.sharedContent.primaryAction = concise || `立即${before}`;
        addChange("sharedContent.primaryAction", before, candidate.sharedContent.primaryAction);
      } else if (target === "cardText") {
        const before = candidate.sharedContent.supportingItems[0].label;
        candidate.sharedContent.supportingItems[0].label = concise || before;
        addChange("sharedContent.supportingItems.0.label", before, candidate.sharedContent.supportingItems[0].label);
      } else if (target === "layout") {
        const before = candidate.direction.visual.layout;
        candidate.direction.visual.layout = before === "focus-stack" ? "editorial-grid" : "focus-stack";
        addChange("direction.visual.layout", before, candidate.direction.visual.layout);
      } else if (target === "spacing") {
        const before = candidate.direction.visual.spacing;
        candidate.direction.visual.spacing = before === "airy" ? "compact" : "airy";
        addChange("direction.visual.spacing", before, candidate.direction.visual.spacing);
      } else if (target === "color") {
        const before = candidate.direction.visual.colorSystem;
        candidate.direction.visual.colorSystem = before === "warm-neutral" ? "cool-contrast" : "warm-neutral";
        addChange("direction.visual.colorSystem", before, candidate.direction.visual.colorSystem);
      }
      return {
        target,
        scope: changes.map((item) => item.path),
        changes,
        candidate,
        rationale: instruction || "按当前设计意图生成一个受控候选。",
        benefit: target === "title" ? "标题更贴近本轮表达目标，同时保留导航、正文和行动。" : "只调整指定视觉属性，便于判断单一变量的效果。",
        tradeoff: target === "title" ? "更具体的标题可能减少开放解释空间。" : "局部调整可能削弱原方向内部的一致性，需要复查。",
      };
    }

    async reviewDirection(context, artifact) {
      const constraints = context.project?.constraints || "当前约束";
      return {
        summary: "请核对具体约束，并通过用户测试验证使用体验；审美取舍由用户决定。",
        items: [
          {
            id: "constraint-content", type: "constraint", status: "open", title: "逐项核对项目约束",
            observation: `当前数据包含 ${artifact?.sharedContent?.navigation?.length || 0} 项导航；尚未逐项验证全部约束。`, basis: `项目约束：${constraints}`, benefit: "避免把未测量的触控尺寸、对比度或内容约束误判为通过。", tradeoff: "需要在真实设备和目标场景中检查。", recommendation: "逐条对照约束，并在目标设备上测量触控区域及文字对比度。",
          },
          {
            id: "assumption-entry", type: "assumption", status: "open", title: "主行动是否足够易懂",
            observation: `当前主行动为“${artifact?.sharedContent?.primaryAction || "—"}”。`, basis: "没有真实用户任务测试或点击数据。", benefit: "验证后可确认首页是否帮助用户更快开始。", tradeoff: "未经验证直接修改可能只是在优化团队偏好。", recommendation: "用 3–5 名目标用户做首次点击测试。",
          },
          {
            id: "aesthetic-tone", type: "aesthetic", status: "open", title: "视觉张力与稳定感的取舍",
            observation: `当前采用 ${artifact?.direction?.name || "所选方向"}。`, basis: `设计意图：${context.designIntent?.feeling || "尚未填写"}`, benefit: "强化与本轮情绪目标一致的第一印象。", tradeoff: "更鲜明的表达可能降低中性与通用性。", recommendation: "如果稳定感优先，保留克制层级；如果行动感优先，提高对比。",
          },
        ],
      };
    }
  }

  class LLMProvider {
    constructor(endpoint = "/api/agent") { this.endpoint = endpoint; }

    async request(operation, payload, { signal } = {}) {
      let response;
      try {
        response = await fetch(this.endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operation, payload }), signal });
      } catch (error) {
        if (error?.name === "AbortError") throw error;
        const providerError = new Error("无法连接 AI API proxy。");
        providerError.code = "AI_NETWORK_ERROR";
        providerError.retryable = true;
        throw providerError;
      }
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.ok) {
        const providerError = new Error(body?.error?.message || `AI API 返回 HTTP ${response.status}`);
        providerError.code = body?.error?.code || "AI_API_ERROR";
        providerError.retryable = body?.error?.retryable !== false;
        providerError.details = body?.error?.details || [];
        throw providerError;
      }
      return { data: body.data, meta: body.meta || { provider: "llm" } };
    }

    generateDesignPlan(context, options = {}) { return this.request("generateDesignPlan", { context }, options); }
    generateDirections(context, plan, options = {}) { return this.request("generateDirections", { context, plan }, options); }
    previewDirectionRevision(context, artifact, userInstruction, target, options = {}) { return this.request("previewDirectionRevision", { context, artifact, userInstruction, target }, options); }
    reviewDirection(context, artifact, plan, options = {}) { return this.request("reviewDirection", { context, artifact, plan }, options); }
  }

  class ProviderGateway {
    constructor(primary, fallback) { this.primary = primary; this.fallback = fallback; }

    async call(method, args, { signal, forceLocal = false, forceLLM = false } = {}) {
      if (forceLocal) return { data: await this.fallback[method](...args), provider: "local-demo", fallback: false, warning: null, meta: { provider: "local-demo", model: "deterministic-demo", demo: true } };
      try {
        const result = await this.primary[method](...args, { signal });
        return { data: result.data, provider: "llm", fallback: false, warning: null, meta: result.meta || {} };
      } catch (error) {
        if (error?.name === "AbortError") throw error;
        if (forceLLM) throw error;
        return {
          data: await this.fallback[method](...args), provider: "local-demo", fallback: true,
          warning: { code: error.code || "AI_REQUEST_FAILED", message: `${error.message || "真实模型请求失败"} 已使用明确标注的本地演示数据。`, retryable: error.retryable !== false },
          meta: { provider: "local-demo", model: "deterministic-demo", demo: true },
        };
      }
    }
  }

  const localProvider = new LocalDemoProvider();
  const gateway = new ProviderGateway(new LLMProvider(), localProvider);

  const dom = {
    context: document.querySelector("#context-content"), canvas: document.querySelector("#canvas-content"), agent: document.querySelector("#agent-content"),
    title: document.querySelector("#canvas-title"), eyebrow: document.querySelector("#canvas-eyebrow"), meta: document.querySelector("#canvas-meta"),
    projectStatus: document.querySelector("#project-status"), providerBadge: document.querySelector(".provider-badge"), footerState: document.querySelector(".agent-state-text"),
    footerNext: document.querySelector("#next-step-copy"), footerPrimary: document.querySelector(".footer-primary"), stopButton: document.querySelector(".terminate-task"),
    exportButton: document.querySelector(".export-button"), historyDialog: document.querySelector("#history-dialog"), historyList: document.querySelector("#history-list"),
    confirmDialog: document.querySelector("#confirm-dialog"), toast: document.querySelector(".mvp-toast"),
  };

  function initialState() {
    return {
      version: VERSION, versionSequence: 0, project: null, designIntent: { feeling: "", referenceNotes: "", mustKeep: "" }, designPlan: null, directions: null,
      selectedDirectionId: null, currentVersion: null, candidate: null, acceptedVersions: [], undoStack: [], review: null, decisions: [], events: [],
      status: "create", previousStatus: null, selectedPreset: "adhd", demoMode: false, legacyDataDetected: LEGACY_KEYS.some((key) => Boolean(localStorage.getItem(key))),
      runtime: { provider: "idle", providerMeta: {}, providerWarning: null, error: null, isRunning: false, action: "等待输入", lastOperation: null },
    };
  }

  function loadState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(ACTIVE_KEY) || "null");
      if (!parsed || parsed.version !== VERSION) return initialState();
      parsed.runtime = { provider: "idle", providerMeta: {}, providerWarning: null, error: null, isRunning: false, action: "已从本机恢复", lastOperation: null, ...parsed.runtime, isRunning: false };
      parsed.legacyDataDetected = parsed.legacyDataDetected || LEGACY_KEYS.some((key) => Boolean(localStorage.getItem(key)));
      return normalizeVersions(parsed);
    } catch { return initialState(); }
  }

  function normalizeVersions(task) {
    // Existing saved versions keep their content and display numbers.
    const identities = new Map();
    const versions = [...(task.acceptedVersions || []), ...(task.undoStack || []), task.currentVersion].filter(Boolean);
    for (const version of versions) {
      const key = JSON.stringify([version.number, version.acceptedAt, version.artifact]);
      version.id = identities.get(key) || version.id || uid();
      identities.set(key, version.id);
    }
    task.versionSequence = Math.max(task.versionSequence || 0, ...versions.map((v) => v.number), 0);
    if (task.candidate && !task.candidate.baseVersionId) {
      // Legacy candidates have no reliable base identity; regenerate instead of guessing.
      task.candidate = null;
      if (task.status === "candidate") task.status = "selected";
      if (task.previousStatus === "candidate") task.previousStatus = "selected";
    }
    return task;
  }

  let state = loadState();
  let runToken = 0;
  let controller = null;
  let retryTask = null;
  let prototypeExperience = false;
  let prototypeTaskStarted = false;
  let prototypeTaskStep = 0;
  let prototypeDetail = null;
  let referenceAnalysis = state.referenceVisual?.analysis || null;
  let referenceFile = null;
  let referenceSelections = new Set(state.referenceVisual?.selections || []);
  let referenceBusy = false;
  let referenceRunId = 0;
  let referenceController = null;
  let lastPromise = Promise.resolve();

  function cancelPending() {
    referenceRunId += 1;
    referenceController?.abort();
    referenceController = null;
    referenceBusy = false;
    controller?.abort();
    controller = null;
    runToken += 1;
    retryTask = null;
    state.runtime.isRunning = false;
    state.runtime.error = null;
    state.runtime.providerWarning = null;
  }

  function replaceTask(next) {
    cancelPending();
    referenceFile = null;
    referenceBusy = false;
    prototypeExperience = false;
    prototypeTaskStarted = false;
    prototypeTaskStep = 0;
    prototypeDetail = null;
    state = normalizeVersions(next);
    referenceAnalysis = state.referenceVisual?.analysis || null;
    referenceSelections = new Set(state.referenceVisual?.selections || []);
    state.runtime = { ...state.runtime, isRunning: false, error: null, providerWarning: null };
  }

  function nextVersionNumber() {
    return Math.max(state.versionSequence || 0, state.currentVersion?.number || 0, ...state.acceptedVersions.map((v) => v.number), 0) + 1;
  }

  function persist() { localStorage.setItem(ACTIVE_KEY, JSON.stringify(state)); }
  function getCompletedHistory() { try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]"); } catch { return []; } }
  function setCompletedHistory(items) { localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, 5))); }
  function addEvent(type, detail) { state.events.unshift({ id: uid(), type, detail, at: new Date().toISOString() }); state.events = state.events.slice(0, 40); }
  function addDecision(type, detail, reason = "") { state.decisions.unshift({ id: uid(), type, detail, reason, version: state.currentVersion?.number || null, versionId: state.currentVersion?.id || null, at: new Date().toISOString() }); state.decisions = state.decisions.slice(0, 40); addEvent(type, detail); }
  function buildContext() { return { project: deepClone(state.project), designIntent: deepClone(state.designIntent), currentVersion: state.currentVersion ? deepClone(state.currentVersion) : null, decisions: deepClone(state.decisions), scope: "single-mobile-home" }; }

  function showToast(message, tone = "") {
    dom.toast.textContent = message;
    dom.toast.className = `mvp-toast is-visible ${tone ? `is-${tone}` : ""}`;
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => { dom.toast.className = "mvp-toast"; }, 2800);
  }

  function runProvider(method, args, { action, commit, forceLLM = false } = {}) {
    controller?.abort();
    controller = new AbortController();
    const token = ++runToken;
    const projectId = state.project?.id;
    const baseVersionId = state.currentVersion?.id || null;
    const intent = JSON.stringify(state.designIntent);
    const belongsToCurrentTask = () => token === runToken
      && state.project?.id === projectId
      && (state.currentVersion?.id || null) === baseVersionId
      && JSON.stringify(state.designIntent) === intent
      && !["stopped", "complete"].includes(state.status);
    retryTask = () => belongsToCurrentTask()
      ? runProvider(method, args, { action, commit, forceLLM: true }) : Promise.resolve(null);
    state.runtime.isRunning = true;
    state.runtime.action = action;
    state.runtime.lastOperation = method;
    state.runtime.error = null;
    persist();
    render();
    lastPromise = gateway.call(method, args, { signal: controller.signal, forceLocal: state.demoMode, forceLLM })
      .then((result) => {
        if (!belongsToCurrentTask()) return null;
        commit(deepClone(result.data));
        state.runtime.provider = result.provider;
        state.runtime.providerMeta = result.meta || {};
        state.runtime.providerWarning = result.warning;
        state.runtime.isRunning = false;
        state.runtime.action = "等待用户决策";
        persist();
        render();
        if (result.fallback) showToast("真实模型不可用，已使用明确标注的演示数据", "error");
        return result;
      })
      .catch((error) => {
        if (!belongsToCurrentTask() || error?.name === "AbortError") return null;
        state.runtime.isRunning = false;
        state.runtime.action = "AI request failed";
        state.runtime.error = { code: error.code || "AI_REQUEST_FAILED", message: error.message || "AI 请求失败。", retryable: error.retryable !== false };
        persist();
        render();
        return null;
      });
    return lastPromise;
  }

  function createProject(project, demoMode = false, selectedPreset = "adhd") {
    const fresh = initialState();
    fresh.project = { id: uid(), ...project, platform: project.platform || "Mobile App" };
    fresh.designIntent = {
      feeling: project.feeling || "清楚、可信，让用户愿意立即开始",
      referenceNotes: project.referenceNotes || "使用设计原则描述方向；不冒充具体设计师或来源",
      mustKeep: project.mustKeep || "核心任务、主要行动与三项底部导航",
    };
    fresh.selectedPreset = selectedPreset;
    fresh.demoMode = Boolean(demoMode);
    fresh.status = "intent";
    fresh.legacyDataDetected = state.legacyDataDetected;
    replaceTask(fresh);
    addEvent("project-created", `已创建项目：${state.project.projectName}`);
    persist();
    render();
  }

  function updateIntent(intent) {
    const next = { ...state.designIntent, ...intent };
    if (JSON.stringify(next) === JSON.stringify(state.designIntent)) return;
    const wasStopped = state.status === "stopped";
    cancelPending();
    state.designIntent = next;
    state.review = null;
    state.reviewStale = Boolean(state.currentVersion);
    state.candidate = null;
    // Plans derived from an older intent must not supply conflicting review criteria.
    state.designPlan = null;
    state.directions = null;
    const nextStatus = state.currentVersion ? "selected" : "intent";
    if (wasStopped) state.previousStatus = nextStatus;
    else state.status = nextStatus;
    state.runtime.action = "设计意图已更新";
    persist();
  }

  function generatePlan() {
    syncIntentFromDom();
    return runProvider("generateDesignPlan", [buildContext()], {
      action: "整理设计计划与待验证假设",
      commit(data) { state.designPlan = data; state.status = "plan"; addEvent("plan-generated", "设计计划已生成，可展开编辑"); },
    });
  }

  function generateDirections() {
    syncPlanFromDom();
    return runProvider("generateDirections", [buildContext(), deepClone(state.designPlan)], {
      action: "生成两个同内容的首页方向",
      commit(data) { state.directions = data; state.status = "directions"; state.selectedDirectionId = null; addEvent("directions-generated", "两个首页方向已生成，等待比较"); },
    });
  }

  function selectDirection(directionId) {
    const direction = state.directions?.directions?.find((item) => item.id === directionId);
    if (!direction) return Promise.resolve(null);
    const artifact = { sharedContent: deepClone(state.directions.sharedContent), direction: deepClone(direction) };
    state.selectedDirectionId = directionId;
    cancelPending();
    const number = nextVersionNumber();
    state.versionSequence = number;
    state.currentVersion = { id: uid(), parentVersionId: null, number, label: "Accepted direction", artifact, source: directionId, acceptedAt: new Date().toISOString() };
    state.acceptedVersions = [deepClone(state.currentVersion)];
    state.undoStack = [];
    state.candidate = null;
    state.review = null;
    state.status = "selected";
    addDecision("direction-accepted", `采用方向：${direction.name}`, direction.tradeoff);
    persist();
    render();
    return reviewCurrent();
  }

  function previewRevision(target, instruction) {
    if (!state.currentVersion) return Promise.resolve(null);
    const baseArtifact = deepClone(state.currentVersion.artifact);
    return runProvider("previewDirectionRevision", [buildContext(), baseArtifact, instruction, target], {
      action: "生成未应用的局部修改候选",
      commit(data) {
        state.candidate = { ...data, id: uid(), baseVersion: state.currentVersion.number, baseVersionId: state.currentVersion.id, projectId: state.project.id, createdAt: new Date().toISOString() };
        state.status = "candidate";
        addEvent("candidate-created", `已预览 ${data.scope.map(changeLabel).join("、")}，当前版本未改变`);
      },
    });
  }

  function applyCandidate() {
    if (!state.candidate || !state.currentVersion) return Promise.resolve(null);
    if (state.candidate.baseVersionId !== state.currentVersion.id || state.candidate.projectId !== state.project.id) {
      discardCandidate();
      showToast("当前作品已改变，请重新生成修改预览", "error");
      return Promise.resolve(null);
    }
    cancelPending();
    state.undoStack.push(deepClone(state.currentVersion));
    const number = nextVersionNumber();
    state.versionSequence = number;
    const next = {
      id: uid(),
      parentVersionId: state.currentVersion.id,
      number,
      label: `Accepted revision ${number}`,
      artifact: deepClone(state.candidate.candidate),
      source: "candidate",
      basedOnVersion: state.currentVersion.number,
      acceptedAt: new Date().toISOString(),
    };
    const changeSummary = state.candidate.changes.map((item) => `${changeLabel(item.path)}: ${changeValue(item.path, item.before)} → ${changeValue(item.path, item.after)}`).join("；");
    state.currentVersion = next;
    state.acceptedVersions.push(deepClone(next));
    state.candidate = null;
    state.review = null;
    state.status = "selected";
    addDecision("candidate-applied", `应用修改并生成 V${next.number}`, changeSummary);
    persist();
    render();
    return reviewCurrent();
  }

  function discardCandidate() {
    if (!state.candidate) return;
    cancelPending();
    addDecision("candidate-discarded", `放弃候选：${state.candidate.scope.map(changeLabel).join("、")}`);
    state.candidate = null;
    state.status = "selected";
    persist();
    render();
  }

  function undoAccepted() {
    const previous = state.undoStack.pop();
    if (!previous) return Promise.resolve(null);
    cancelPending();
    const from = state.currentVersion?.number;
    state.currentVersion = previous;
    state.candidate = null;
    state.review = null;
    state.status = "selected";
    addDecision("version-undone", `撤销 V${from}，恢复到 V${previous.number}`);
    persist();
    render();
    return reviewCurrent();
  }

  function reviewCurrent() {
    if (!state.currentVersion) return Promise.resolve(null);
    const artifact = deepClone(state.currentVersion.artifact);
    const version = state.currentVersion.number;
    const versionId = state.currentVersion.id;
    return runProvider("reviewDirection", [buildContext(), artifact, deepClone(state.designPlan)], {
      action: "对照目标复查当前已接受版本",
      commit(data) {
        const content = artifact.sharedContent || {};
        const required = [["首页标题", content.title], ["主要行动", content.primaryAction], ["导航", Array.isArray(content.navigation) && content.navigation.length > 0 ? "present" : ""]];
        const missing = required.filter(([, value]) => !String(value || "").trim()).map(([label]) => label);
        const rules = [
          { id: "rule-essential-content", type: "constraint", status: missing.length ? "open" : "pass", title: "核心内容完整性", observation: missing.length ? `缺少：${missing.join("、")}` : "标题、主要行动与导航字段均非空。", basis: "对当前结构化内容做字段检查；不判断文案质量。", benefit: "避免展示缺少核心入口的首页。", tradeoff: "字段存在不代表用户能够理解。", recommendation: "补全缺失内容，并让目标用户尝试完成主要任务。" },
          { id: "rule-manual-accessibility", type: "constraint", status: "open", title: "可访问性仍需实测", observation: "尚未测量渲染后的文字对比度、触控区域和键盘焦点。", basis: "WCAG 2.2 相关准则；具体例外和适用范围需逐项判断。", benefit: "避免把模型推测当作无障碍合规结论。", tradeoff: "需要在目标设备与真实页面上验证。", recommendation: "测量文字对比度和目标尺寸，检查键盘焦点及遮挡，并记录结果。" },
        ];
        state.review = { ...data, summary: "自动字段检查已完成；可访问性及用户体验仍需实测。 " + data.summary.replace(/全部通过|全都通过|all (?:checks )?pass(?:ed)?/gi, "模型认为部分检查通过"), items: [...data.items.filter((item) => !rules.some((rule) => rule.id === item.id)), ...rules], checkedVersion: version, checkedVersionId: versionId, checkedAt: new Date().toISOString() };
        state.reviewStale = false;
        state.status = "selected";
        const open = state.review.items.filter((item) => item.status === "open").length;
        addEvent("review-completed", `V${version} 复查完成：${open} 项未解决`);
      },
    });
  }

  function recordKeepReason(reason) {
    const text = String(reason || "").trim();
    if (!text) return;
    addDecision("keep-current", "保留当前设计并记录理由", text);
    persist();
    render();
    showToast("已记录保留理由", "success");
  }

  function completeTask() {
    if (!state.currentVersion || state.runtime.isRunning) return;
    if (!state.review || state.reviewStale || state.review.checkedVersion !== state.currentVersion.number || (state.review.checkedVersionId && state.review.checkedVersionId !== state.currentVersion.id)) {
      showToast("请先按最新设计意图复查当前版本", "error");
      return;
    }
    const openCount = (state.review?.items || []).filter((item) => item.status === "open").length;
    cancelPending();
    state.status = "complete";
    addDecision("task-completed", `用户确定 V${state.currentVersion.number}；仍有 ${openCount} 项未解决`);
    persist();
    const items = getCompletedHistory().filter((entry) => entry.projectId !== state.project.id);
    items.unshift({ id: uid(), projectId: state.project.id, name: state.project.projectName, completedAt: new Date().toISOString(), openCount, state: deepClone(state) });
    setCompletedHistory(items);
    render();
  }

  function stopTask() {
    if (!state.project || state.status === "complete" || state.status === "stopped") return;
    cancelPending();
    state.previousStatus = state.status;
    state.status = "stopped";
    state.runtime.isRunning = false;
    state.runtime.action = "任务已停止";
    addEvent("task-stopped", "用户停止任务，当前数据已保留");
    persist();
    render();
  }

  function resumeTask() {
    if (state.status !== "stopped") return;
    state.status = state.previousStatus || (state.currentVersion ? "selected" : "intent");
    state.previousStatus = null;
    state.runtime.action = "任务已恢复";
    addEvent("task-resumed", "任务从本机状态恢复");
    persist();
    render();
  }

  function openHistory() {
    renderHistoryList();
    dom.historyDialog.showModal?.();
    if (!dom.historyDialog.open) dom.historyDialog.setAttribute("open", "");
  }

  function loadHistoryEntry(id) {
    const entry = getCompletedHistory().find((item) => item.id === id);
    if (!entry?.state) return;
    replaceTask(deepClone(entry.state));
    state.runtime = { ...state.runtime, isRunning: false, action: "已载入历史版本" };
    persist();
    dom.historyDialog.close?.();
    render();
  }

  function syncIntentFromDom() {
    const form = document.querySelector("#intent-form");
    if (!form) return;
    updateIntent({ feeling: form.elements.feeling.value.trim(), referenceNotes: form.elements.referenceNotes.value.trim(), mustKeep: form.elements.mustKeep.value.trim() });
  }

  function syncPlanFromDom() {
    const form = document.querySelector("#plan-form");
    if (!form || !state.designPlan) return;
    const next = deepClone(state.designPlan);
    next.summary = form.elements.summary.value.trim();
    next.insights = next.insights.map((item, index) => ({ statement: form.elements[`insight-${index}`].value.trim(), basis: form.elements[`basis-${index}`].value, evidence: form.elements[`evidence-${index}`].value.trim() }));
    next.principles = next.principles.map((item, index) => ({ title: form.elements[`principle-title-${index}`].value.trim(), detail: form.elements[`principle-detail-${index}`].value.trim() }));
    next.flow = cleanLines(form.elements.flow.value);
    next.screen = { name: form.elements.screenName.value.trim(), purpose: form.elements.screenPurpose.value.trim(), primaryAction: form.elements.screenAction.value.trim(), sections: cleanLines(form.elements.screenSections.value) };
    next.constraints = cleanLines(form.elements.planConstraints.value);
    state.designPlan = next;
    persist();
  }

  function stageForStatus(status) {
    if (["create", "intent"].includes(status)) return "understand";
    if (status === "plan") return "plan";
    if (["directions", "selected", "candidate"].includes(status)) return "generate";
    if (status === "complete") return "review";
    return stageForStatus(state.previousStatus || "understand");
  }

  function renderStages() {
    const order = ["understand", "plan", "generate", "review"];
    const activeIndex = order.indexOf(stageForStatus(state.status));
    document.querySelectorAll(".step").forEach((step) => {
      const index = order.indexOf(step.dataset.stage);
      step.classList.toggle("active", index === activeIndex);
      step.classList.toggle("completed", index < activeIndex);
    });
  }

  function renderContext() {
    dom.projectStatus.textContent = state.project ? (state.status === "complete" ? "已确定版本" : "进行中") : "未开始";
    if (!state.project) {
      dom.context.innerHTML = `
        <div class="empty-panel"><span class="empty-index">01</span><h3>Project context</h3><p>项目创建后，这里会持续保存 Brief、Requirements、Users、Constraints 与 History。</p></div>
        <div class="context-principle"><b>Functional MVP</b><p>完整流程优先。V3 新增的设计意图、方向选择、候选修改和复查都会写入真实 Task State。</p></div>
        ${state.legacyDataDetected ? '<b class="legacy-note">检测到 V2 本地数据，已保持原样</b>' : ""}`;
      return;
    }
    const version = state.currentVersion?.number;
    dom.context.innerHTML = `
      <section class="context-project"><p class="eyebrow">ACTIVE PROJECT</p><h3>${esc(state.project.projectName)}</h3><p>${esc(state.project.productDescription || "产品描述待补充")}</p></section>
      <section class="context-facts"><dl><div><dt>Users</dt><dd>${esc(state.project.targetUsers || "待补充")}</dd></div><div><dt>Platform</dt><dd>${esc(state.project.platform || "待补充")}</dd></div><div><dt>Goal</dt><dd>${esc(state.project.goal || "待补充")}</dd></div><div><dt>Constraints</dt><dd>${esc(state.project.constraints || "待补充")}</dd></div></dl></section>
      <form id="intent-form" class="intent-form"><div class="context-block-title"><span>02</span><h3>设计意图</h3><em>可直接编辑</em></div><label>希望传达的感觉<textarea name="feeling" rows="3">${esc(state.designIntent.feeling)}</textarea></label><label>参考说明<textarea name="referenceNotes" rows="3">${esc(state.designIntent.referenceNotes)}</textarea></label><label>必须保留<textarea name="mustKeep" rows="3">${esc(state.designIntent.mustKeep)}</textarea></label><button class="text-action" type="button" data-action="save-intent">保存设计意图</button></form>
      <section class="context-version"><div class="context-block-title"><span>03</span><h3>当前版本</h3></div><p>${version ? `V${version} · ${esc(state.currentVersion.artifact.direction.name)}` : "尚未选择方向"}</p>${state.undoStack.length ? '<button class="text-action" type="button" data-action="undo">撤销上一轮采用</button>' : ""}</section>
      <details class="event-history"><summary>执行记录 <span>${state.events.length}</span></summary>${state.events.slice(0, 8).map((event) => `<article><i></i><div><b>${esc(event.detail)}</b><time>${esc(formatTime(event.at))}</time></div></article>`).join("") || "<p>尚无记录</p>"}</details>`;
    dom.context.insertAdjacentHTML("beforeend", `<section class="intent-form"><h3>参考图片</h3><p>选择图片后会发送给所配置的图片识别模型；仅识别视觉特征。</p><input id="reference-file" type="file" accept="image/png,image/jpeg,image/webp" aria-label="选择参考图片" /><button class="outline" type="button" data-action="analyze-reference" ${referenceBusy ? "disabled" : ""}>${referenceBusy ? "分析中…" : "分析参考图"}</button><div role="status" id="reference-status"></div>${referenceAnalysis ? `<form id="reference-form"><p>勾选要保留的特征，未勾选的不用于设计。</p>${[...referenceAnalysis.colors.map((x) => ["色彩", x]), ...referenceAnalysis.typography.map((x) => ["字体", x]), ...referenceAnalysis.layout.map((x) => ["布局", x])].map(([kind, value]) => `<label><input type="checkbox" name="feature" value="${esc(`${kind}：${value}`)}" ${referenceSelections.has(`${kind}：${value}`) ? "checked" : ""} /> ${esc(kind)}：${esc(value)}</label>`).join("")}<p>${esc(referenceAnalysis.limitations.join("；"))}</p><button class="outline" type="submit">采用所选特征</button></form>` : ""}</section>`);
    const referenceStatus = document.querySelector("#reference-status");
    if (referenceStatus && referenceFile) referenceStatus.textContent = `已选择：${referenceFile.name}（仅在当前页面保留）`;
  }

  function renderCreate() {
    const preset = PRESETS[state.selectedPreset] || PRESETS.adhd;
    const values = state.project || preset;
    dom.eyebrow.textContent = "CREATE PROJECT";
    dom.title.textContent = "从真实需求开始";
    dom.meta.innerHTML = '<span class="meta-chip">Inputs may be incomplete</span><span class="scope-badge">V3 Phase 1 add-on</span>';
    dom.canvas.innerHTML = `
      <form id="project-form" class="project-form">
        <label class="field field-wide"><span>Preset <small>仅保留 V1 已有案例</small></span><select name="preset" id="preset-select">${Object.entries(PRESETS).map(([key, item]) => `<option value="${key}" ${key === state.selectedPreset ? "selected" : ""}>${esc(item.label)}</option>`).join("")}</select></label>
        <label class="field"><span>Project Name</span><input name="projectName" value="${esc(values.projectName)}" maxlength="80" /></label>
        <label class="field"><span>Platform</span><input name="platform" value="${esc(values.platform)}" maxlength="80" /></label>
        <label class="field field-wide"><span>Product Description</span><textarea name="productDescription" rows="3" maxlength="500">${esc(values.productDescription)}</textarea></label>
        <label class="field field-wide"><span>Target Users</span><textarea name="targetUsers" rows="2" maxlength="300">${esc(values.targetUsers)}</textarea></label>
        <label class="field field-wide"><span>Goal</span><textarea name="goal" rows="2" maxlength="300">${esc(values.goal)}</textarea></label>
        <label class="field"><span>Constraints <small>可留空</small></span><textarea name="constraints" rows="4" maxlength="500">${esc(values.constraints)}</textarea></label>
        <label class="field"><span>Additional Context <small>可留空</small></span><textarea name="additionalContext" rows="4" maxlength="500">${esc(values.additionalContext)}</textarea></label>
        <div class="form-note field-wide"><i>Agent first confirms intent</i><p>提交后保留原工作台结构，并在 Project Context 中增加设计意图。</p><label class="provider-inline"><span>Provider</span><select name="providerMode"><option value="llm">真实 AI</option><option value="demo">本地演示</option></select></label></div>
        <button class="primary form-submit field-wide" type="submit">Start with Agent <span>→</span></button>
      </form>`;
  }

  function applyPreset(presetKey) {
    const preset = PRESETS[presetKey];
    const form = document.querySelector("#project-form");
    if (!preset || !form) return;
    state.selectedPreset = presetKey;
    for (const field of ["projectName", "productDescription", "targetUsers", "platform", "goal", "constraints", "additionalContext"]) {
      form.elements[field].value = preset[field];
    }
  }

  function renderIntent() {
    dom.eyebrow.textContent = "DESIGN INTENT";
    dom.title.textContent = "确认这次设计要表达什么";
    dom.meta.innerHTML = providerChip();
    dom.canvas.innerHTML = `
      <section class="intent-summary"><div><p class="eyebrow">WHY THIS STEP</p><h2>模型先理解你的取舍标准，再提出方向。</h2><p>左侧的感觉、参考说明和必须保留内容都可以直接编辑。确认后会生成一个可展开、可修改的设计计划，不再逐项批准四份 AI 文档。</p></div><dl><div><dt>感觉</dt><dd>${esc(state.designIntent.feeling)}</dd></div><div><dt>参考说明</dt><dd>${esc(state.designIntent.referenceNotes)}</dd></div><div><dt>必须保留</dt><dd>${esc(state.designIntent.mustKeep)}</dd></div></dl></section>
      <section class="intent-check"><span>✓</span><div><b>范围已锁定：一个移动 App 首页</b><p>本阶段不会扩展到网页、海报、品牌系统或设计师风格库。</p></div></section>`;
  }

  function renderPlan() {
    const plan = state.designPlan;
    dom.eyebrow.textContent = "EDITABLE DESIGN PLAN";
    dom.title.textContent = "合并洞察、原则、流程与页面结构";
    dom.meta.innerHTML = providerChip();
    dom.canvas.innerHTML = `
      ${demoBanner()}
      <form id="plan-form" class="design-plan-form">
        <label class="plan-summary"><span>计划摘要</span><textarea name="summary" rows="3">${esc(plan.summary)}</textarea></label>
        <details open><summary><span>01</span>用户洞察 <em>无研究证据的内容必须标记为假设</em></summary><div class="plan-insights">${plan.insights.map((item, index) => `<article data-basis="${esc(item.basis)}"><select name="basis-${index}"><option value="input" ${item.basis === "input" ? "selected" : ""}>输入事实</option><option value="assumption" ${item.basis === "assumption" ? "selected" : ""}>待验证假设</option></select><textarea name="insight-${index}" rows="2">${esc(item.statement)}</textarea><input name="evidence-${index}" value="${esc(item.evidence)}" aria-label="依据" /></article>`).join("")}</div></details>
        <details open><summary><span>02</span>体验原则 <em>可直接修改</em></summary><div class="plan-principles">${plan.principles.map((item, index) => `<article><input name="principle-title-${index}" value="${esc(item.title)}" /><textarea name="principle-detail-${index}" rows="2">${esc(item.detail)}</textarea></article>`).join("")}</div></details>
        <details><summary><span>03</span>主流程 <em>${plan.flow.length} 步</em></summary><textarea name="flow" rows="6">${esc(plan.flow.join("\n"))}</textarea></details>
        <details><summary><span>04</span>首页结构 <em>单屏范围</em></summary><div class="plan-screen-grid"><label>页面名称<input name="screenName" value="${esc(plan.screen.name)}" /></label><label>主要行动<input name="screenAction" value="${esc(plan.screen.primaryAction)}" /></label><label class="wide">页面目的<textarea name="screenPurpose" rows="2">${esc(plan.screen.purpose)}</textarea></label><label class="wide">页面分区<textarea name="screenSections" rows="4">${esc(plan.screen.sections.join("\n"))}</textarea></label></div></details>
        <details><summary><span>05</span>约束 <em>用于后续复查</em></summary><textarea name="planConstraints" rows="5">${esc(plan.constraints.join("\n"))}</textarea></details>
        <button class="outline plan-save" type="submit">保存计划修改</button>
      </form>`;
  }

  function renderDirections() {
    dom.eyebrow.textContent = "COMPARE DIRECTIONS";
    dom.title.textContent = "相同内容，两种首页方向";
    dom.meta.innerHTML = providerChip();
    dom.canvas.innerHTML = `${demoBanner()}<section class="direction-compare">${state.directions.directions.map((direction) => {
      const artifact = { sharedContent: state.directions.sharedContent, direction };
      return `<article class="direction-card"><header><div><span>${direction.id === "direction-a" ? "A" : "B"}</span><p class="eyebrow">${esc(direction.principle)}</p><h2>${esc(direction.name)}</h2></div><button class="primary" type="button" data-action="select-direction" data-id="${esc(direction.id)}">采用此方向</button></header>${renderHomePhone(artifact, true)}<section class="direction-notes"><p><b>设计依据</b>${esc(direction.principle)}</p><p><b>适合目标</b>${esc(direction.suitableFor)}</p><div><b>如何实践</b><ul>${direction.changed.map((item) => `<li>${esc(item)}</li>`).join("")}${directionGuidance(direction.visual).map((item) => `<li>${esc(item)}</li>`).join("")}</ul></div><p class="tradeoff"><b>代价与验证</b>${esc(direction.tradeoff)}；通过目标用户任务测试验证，不把视觉偏好当作研究结论。</p></section></article>`;
    }).join("")}</section>`;
  }

  function directionGuidance(visual) {
    return [
      visual.layout === "editorial-grid" ? "布局：将支持信息分区排列，保留一个最主要的行动入口。" : "布局：按任务顺序纵向排列，让主行动先被看到。",
      visual.typeScale === "expressive" ? "字体：突出标题层级，同时确保正文在目标设备上可读。" : "字体：保持克制层级，用字重和间距区分标题与正文。",
      visual.spacing === "compact" ? "间距：压缩次要区域的间距，避免让相邻操作过于拥挤。" : "间距：为主要任务留出呼吸空间，避免增加无关装饰。",
      `色彩：${({ "cool-contrast": "冷色对比", "warm-neutral": "暖中性色", "earth-sage": "自然鼠尾草绿", "vivid-coral": "活力珊瑚色" })[visual.colorSystem] || "所选配色"}；文字对比度仍需实际测量。`,
    ];
  }

  function renderSelected() {
    dom.eyebrow.textContent = "ACCEPTED HOME DIRECTION";
    dom.title.textContent = `当前已接受版本 V${state.currentVersion.number}`;
    dom.meta.innerHTML = `${providerChip()}<span class="version-chip">${esc(state.currentVersion.artifact.direction.name)}</span>`;
    const artifact = state.currentVersion.artifact;
    dom.canvas.innerHTML = `${demoBanner()}<section class="accepted-layout"><div class="accepted-phone"><button class="outline" type="button" data-action="toggle-experience">${prototypeExperience ? "返回编辑模式" : "体验首页任务"}</button>${prototypeExperience ? renderPrototypeExperience(artifact) : renderHomePhone(artifact, false, true)}<p class="selection-hint">${prototypeExperience ? "体验模式：可尝试主任务、卡片和导航；均为模拟，不会修改作品或真实数据。" : "点击手机里的标题、主按钮或第一张卡片，选择要修改的部分。"}</p></div><div class="revision-composer"><p class="eyebrow">LOCAL REVISION</p><h2>先生成候选，再决定是否应用</h2><p>候选不会覆盖 V${state.currentVersion.number}。选择一个具体目标，系统会限制实际变化范围。</p><form id="revision-form" data-project-id="${esc(state.project.id)}"><label>修改部分<select name="target"><option value="title">首页标题</option><option value="primaryAction">主按钮文案</option><option value="cardText">第一张卡片标题</option><option value="layout">布局结构</option><option value="spacing">间距节奏</option><option value="color">色彩系统</option></select></label><p class="selection-hint" id="selection-feedback" aria-live="polite">当前选择：首页标题</p><label>修改要求<textarea name="instruction" rows="4" required placeholder="例如：把标题改为“继续你的森林故事”"></textarea></label><button class="primary" type="submit">预览修改</button></form>${state.undoStack.length ? '<button class="text-action" type="button" data-action="undo">撤销上一轮已采用修改</button>' : ""}<button class="text-action" type="button" data-action="review-current">重新对照目标复查</button></div></section>${renderReviewStrip()}`;
  }

  function renderPrototypeExperience(artifact) {
    const content = artifact.sharedContent;
    const phone = renderHomePhone(artifact, false, false, true);
    if (!prototypeTaskStarted && !prototypeDetail) return phone;
    const steps = state.designPlan?.flow?.filter(Boolean) || [];
    const isLastStep = prototypeTaskStep >= steps.length - 1;
    const detail = prototypeTaskStarted
      ? { title: content.primaryAction, description: steps[prototypeTaskStep] || "这是模拟任务入口；不会提交真实数据或执行实际业务操作。" }
      : prototypeDetail.type === "card"
        ? { title: content.supportingItems[prototypeDetail.index]?.label, description: content.supportingItems[prototypeDetail.index]?.value }
        : { title: content.navigation[prototypeDetail.index], description: "这是导航体验示例，具体页面与数据需要在后续产品设计中定义。" };
    const progress = prototypeTaskStarted && steps.length ? `<p>模拟步骤 ${prototypeTaskStep + 1} / ${steps.length} · 不提交真实数据</p>` : "";
    const next = prototypeTaskStarted && steps.length ? `<button type="button" data-action="${isLastStep ? "experience-home" : "experience-next"}">${isLastStep ? "结束体验并返回首页" : "下一步"}</button>` : `<button type="button" data-action="experience-home">返回首页</button>`;
    const back = prototypeTaskStarted && prototypeTaskStep > 0 ? '<button type="button" data-action="experience-previous">上一步</button>' : "";
    const panel = `<section class="phone-home"><article class="continue-card experience-step" aria-live="polite"><span>模拟体验</span><h3>${esc(detail.title)}</h3><p>${esc(detail.description)}</p>${progress}${next}${back}${!isLastStep && prototypeTaskStarted ? '<button type="button" data-action="experience-home">退出体验</button>' : ""}</article></section>`;
    return phone.replace(/<div class="prototype-screen">[\s\S]*?<\/div><nav aria-label="Prototype screen switcher">/, `<div class="prototype-screen">${panel}</div><nav aria-label="Prototype screen switcher">`);
  }

  function renderCandidate() {
    const before = state.currentVersion.artifact;
    const after = state.candidate.candidate;
    dom.eyebrow.textContent = "CHANGE PREVIEW";
    dom.title.textContent = "候选尚未应用";
    dom.meta.innerHTML = `<span class="candidate-chip">Base V${state.candidate.baseVersion}</span>${providerChip()}`;
    dom.canvas.innerHTML = `${demoBanner()}<section class="candidate-compare"><article><header><span>BEFORE</span><b>当前已接受 V${state.currentVersion.number}</b></header>${renderHomePhone(before, true)}</article><div class="change-rail"><span>→</span><p class="eyebrow">CHANGE SCOPE</p>${state.candidate.changes.map((item) => `<dl><dt>${esc(changeLabel(item.path))}</dt><dd><del>${esc(changeValue(item.path, item.before))}</del><ins>${esc(changeValue(item.path, item.after))}</ins></dd></dl>`).join("")}<p>${esc(state.candidate.rationale)}</p></div><article class="candidate-after"><header><span>AFTER</span><b>未应用候选</b></header>${renderHomePhone(after, true)}</article></section><section class="candidate-actions"><div><b>未接受的候选不会改变当前版本</b><p>当前仍是 V${state.currentVersion.number}。应用后才会生成 V${nextVersionNumber()}。</p></div><button class="outline" type="button" data-action="discard-candidate">放弃候选</button><button class="primary" type="button" data-action="apply-candidate">应用修改</button></section>`;
  }

  function renderStopped() {
    dom.eyebrow.textContent = "TASK STOPPED";
    dom.title.textContent = "任务已暂停，数据仍保留";
    dom.meta.innerHTML = providerChip();
    dom.canvas.innerHTML = `<section class="stopped-state"><span>Ⅱ</span><h2>没有新的模型结果写入状态</h2><p>当前项目、已接受版本、候选和历史仍保存在此浏览器中。</p><button class="primary" type="button" data-action="resume">继续任务</button></section>`;
  }

  function renderComplete() {
    const items = state.review?.items || [];
    const open = items.filter((item) => item.status === "open");
    const counts = Object.keys(REVIEW_TYPES).map((type) => ({ type, open: open.filter((item) => item.type === type).length }));
    dom.eyebrow.textContent = "VERSION CONFIRMED";
    dom.title.textContent = `用户已确定 V${state.currentVersion.number}`;
    dom.meta.innerHTML = providerChip();
    dom.canvas.innerHTML = `<section class="complete-hero ${open.length ? "has-open" : "all-clear"}"><span>${open.length ? "!" : "✓"}</span><p class="eyebrow">HUMAN DECISION RECORDED</p><h2>${open.length ? `版本已确定，仍有 ${open.length} 项未解决` : "版本已确定，当前检查无未解决项"}</h2><p>${open.length ? "结束任务不代表 AI 检查全部通过。未解决项、保留理由和版本历史都已保存。" : "当前检查没有未解决项；这仍不等于真实用户验证已经完成。"}</p><div><button class="outline" type="button" data-action="open-history">查看历史</button><button class="primary" type="button" data-action="export">导出 JSON</button></div></section><section class="completion-grid">${counts.map((item) => `<article><span>${esc(REVIEW_TYPES[item.type].label)}</span><b>${item.open ? `${item.open} 项未解决` : "无未解决项"}</b></article>`).join("")}<article><span>接受版本</span><b>V${state.currentVersion.number}</b></article></section>${renderReviewStrip()}`;
  }

  function renderHomePhone(artifact, compact, selectable = false, experience = false) {
    const content = artifact.sharedContent;
    const visual = artifact.direction.visual;
    const activeNavigation = experience && prototypeDetail?.type === "nav" ? prototypeDetail.index : 0;
    const classes = [visual.layout, `type-${visual.typeScale}`, `spacing-${visual.spacing}`, `color-${visual.colorSystem}`, `surface-${visual.surface}`, `align-${visual.alignment}`].join(" ");
    return `<div class="prototype-phone v3-original-phone ${compact ? "is-compact" : ""} ${classes}" style="--target:48px" aria-label="${esc(artifact.direction.name)} 首页预览"><div class="prototype-device-bar"><span>9:41</span><i></i><b>•••</b></div><div class="prototype-screen"><section class="phone-home"><header><div><small>${esc(content.eyebrow)}</small><h2>${esc(content.brand)}</h2></div><img src="assets/phone/avatar.png" alt="" /></header><article class="continue-card"><span>${esc(content.eyebrow)}</span><h3>${selectable ? `<button class="selectable-title" type="button" data-action="select-part" data-target="title" aria-label="选择首页标题">${esc(content.title)}</button>` : esc(content.title)}</h3><p>${esc(content.subtitle)}</p><button type="button" ${selectable ? 'data-action="select-part" data-target="primaryAction" aria-label="选择主按钮文案"' : experience ? 'data-action="experience-start"' : ""}>${esc(content.primaryAction)}</button></article><div class="choice-head"><h3>${esc(content.secondaryAction)}</h3><span>${esc(content.brand)}</span></div><div class="book-row">${content.supportingItems.map((item, index) => `<button type="button" ${selectable && index === 0 ? 'data-action="select-part" data-target="cardText" aria-label="选择第一张卡片标题"' : experience ? `data-action="experience-card" data-index="${index}"` : ""}><span class="rec-visual tone-${["sage", "sand", "blue"][index % 3]}">${esc(item.label.slice(0, 1) || String(index + 1))}</span><span>${esc(item.label)}</span><small>${esc(item.value)}</small></button>`).join("")}</div></section></div><nav aria-label="Prototype screen switcher">${content.navigation.map((item, index) => `<button class="${index === activeNavigation ? "active" : ""}" type="button" ${experience ? `data-action="experience-nav" data-index="${index}"${index === activeNavigation ? ' aria-current="page"' : ""}` : ""}><i></i><span>${esc(item)}</span></button>`).join("")}</nav></div>`;
  }

  function renderReviewStrip() {
    if (!state.review) return `<section class="review-strip empty"><div><p class="eyebrow">TARGET REVIEW</p><h3>${state.reviewStale ? "设计意图已更新，需要重新复查" : "尚未完成当前版本复查"}</h3></div><button class="outline" type="button" data-action="review-current">开始复查</button></section>`;
    const open = state.review.items.filter((item) => item.status === "open").length;
    return `<section class="review-strip ${open ? "has-open" : "all-clear"}"><div><p class="eyebrow">TARGET REVIEW · V${state.review.checkedVersion}</p><h3>${esc(state.review.summary)}</h3></div><b>${open ? `${open} OPEN` : "NO OPEN ITEMS"}</b></section>`;
  }

  function demoBanner() {
    const demo = state.demoMode || state.runtime.provider === "local-demo";
    return demo ? '<div class="demo-banner"><b>DEMO DATA</b><span>以下为演示内容，用于体验操作流程，不代表真实模型或研究结果。</span></div>' : "";
  }

  function providerChip() {
    const meta = state.runtime.providerMeta || {};
    if (state.demoMode || state.runtime.provider === "local-demo") return '<span class="provider-chip demo">本地演示（示例数据）</span>';
    if (state.runtime.provider === "llm") return `<span class="provider-chip live">LLM · ${esc(meta.model || "configured model")}</span>`;
    return '<span class="provider-chip">尚未生成</span>';
  }

  function renderAgent() {
    const providerText = state.demoMode || state.runtime.provider === "local-demo" ? "DEMO MODE" : state.runtime.provider === "llm" ? `LLM · ${state.runtime.providerMeta?.model || "MODEL"}` : "LLM PROVIDER";
    dom.providerBadge.textContent = providerText;
    const warning = state.runtime.providerWarning ? `<section class="provider-alert"><p class="agent-label">PROVIDER FALLBACK</p><b>${esc(state.runtime.providerWarning.code)}</b><p>${esc(state.runtime.providerWarning.message)}</p><button type="button" data-action="retry-ai">重试真实 AI</button></section>` : "";
    const error = state.runtime.error ? `<section class="provider-alert error"><p class="agent-label">REQUEST FAILED</p><b>${esc(state.runtime.error.code)}</b><p>${esc(state.runtime.error.message)}</p><button type="button" data-action="retry-ai">重试</button></section>` : "";
    let primary = "";
    if (!state.project) primary = `
      <section class="agent-block"><p class="agent-label">CURRENT GOAL</p><div>理解真实设计需求</div></section>
      <section class="agent-block muted"><p class="agent-label">CURRENT ACTION</p><div>等待项目输入</div></section>
      <section class="agent-plan"><p class="agent-label">PLAN</p>${["Design Intent", "Design Plan", "Direction A / B", "Revision Preview", "Target Review"].map((title, index) => `<div class="agent-step pending"><i>${index + 1}</i><span>${title}</span><b>pending</b></div>`).join("")}</section>
      <section class="agent-block"><p class="agent-label">OBSERVATION</p><div>Agent 不会覆盖已接受版本；候选修改先预览再应用。</div></section>
      <section class="agent-block decision"><p class="agent-label">NEEDS YOUR DECISION</p><div>填写项目信息并启动 Agent</div></section>
      <section class="agent-block next"><p class="agent-label">NEXT STEP</p><div>Start with Agent</div></section>`;
    else if (state.status === "directions") primary = `<section class="agent-block decision"><p class="agent-label">NEEDS YOUR DECISION</p><div>比较作品本身，不比较文案：两种方向共享完全相同的内容和任务。</div></section>${state.directions.directions.map((item) => `<article class="agent-direction"><b>${esc(item.name)}</b><p>${esc(item.suitableFor)}</p><dl><dt>收益</dt><dd>${esc(item.principle)}</dd><dt>代价</dt><dd>${esc(item.tradeoff)}</dd></dl></article>`).join("")}`;
    else if (state.status === "candidate") primary = `<section class="agent-block decision"><p class="agent-label">CANDIDATE PREVIEW</p><div>${esc(state.candidate.benefit)}</div></section><section class="tradeoff-card"><b>代价</b><p>${esc(state.candidate.tradeoff)}</p><small>变化范围：${esc(state.candidate.scope.map(changeLabel).join("、"))}</small></section>`;
    else if (state.currentVersion) primary = renderAgentReview();
    else primary = `<section class="agent-block decision"><p class="agent-label">NEXT DECISION</p><div>${state.status === "intent" ? "确认左侧设计意图" : "编辑计划后生成两个方向"}</div></section>`;
    dom.agent.innerHTML = `${warning}${error}${primary}<details class="execution-log"><summary>执行日志 <span>${state.events.length}</span></summary>${state.events.slice(0, 7).map((item) => `<article><b>${esc(item.detail)}</b><time>${esc(formatTime(item.at))}</time></article>`).join("") || "<p>尚无执行记录</p>"}</details>`;
  }

  function renderAgentReview() {
    if (!state.review) return `<section class="agent-block"><p class="agent-label">TARGET REVIEW</p><div>${state.reviewStale ? "设计意图已更新，旧评审已失效。当前作品保持不变，请按新目标重新复查。" : "当前版本尚未复查。AI 建议不会自动变成已验证问题。"}</div></section>`;
    const groups = Object.keys(REVIEW_TYPES).map((type) => {
      const items = state.review.items.filter((item) => item.type === type);
      if (!items.length) return "";
      return `<section class="review-group ${type}"><header><span>${esc(REVIEW_TYPES[type].label)}</span><b>${items.filter((item) => item.status === "open").length} open</b></header>${items.map((item) => `<article class="${esc(item.status)}"><div><b>${esc(item.title)}</b><span>${esc(item.status)}</span></div><p>${esc(item.observation)}</p><dl><dt>依据</dt><dd>${esc(item.basis)}</dd><dt>收益</dt><dd>${esc(item.benefit)}</dd><dt>代价</dt><dd>${esc(item.tradeoff)}</dd></dl></article>`).join("")}</section>`;
    }).join("");
    return `${groups}<section class="review-group"><header>当前预览尺寸检查</header><article><p>测量当前预览中的可点选元素。预览可能被缩放，不能据此宣称最终 App 符合无障碍标准。</p><button class="outline" type="button" data-action="measure-preview">测量当前预览</button><p id="preview-measurement" role="status"></p></article></section><form id="keep-form" class="keep-form"><label>保留当前设计的理由<textarea name="reason" rows="3" placeholder="例如：当前阶段优先保持稳定感，审美建议暂不采用"></textarea></label><button class="outline" type="submit">记录保留理由</button></form>`;
  }

  function renderRuntime() {
    if (state.runtime.isRunning) dom.canvas.insertAdjacentHTML("beforeend", `<section class="runtime-state is-loading"><i></i><div><b>${esc(state.runtime.action)}</b><p>正在检查结果是否完整，以及修改是否超出指定范围。</p></div></section>`);
    if (state.runtime.error) dom.canvas.insertAdjacentHTML("beforeend", `<section class="runtime-state is-error"><div><b>${esc(state.runtime.error.code)}</b><p>${esc(state.runtime.error.message)} 当前版本未改变。</p></div><button class="outline" type="button" data-action="retry-ai">重试</button></section>`);
  }

  function renderFooter() {
    const running = state.runtime.isRunning;
    const config = {
      create: ["等待创建项目", "填写需求后开始", "开始设计", false],
      intent: ["等待确认设计意图", "编辑左侧意图后继续", "确认意图并生成计划", false],
      plan: ["设计计划可编辑", "一次确认后进入方向比较", "比较两个方向", false],
      directions: ["等待方向选择", "选择发生在作品上", "请选择一个方向", true],
      selected: ["当前版本已接受", state.review ? "可以修改、撤销或确定版本" : state.reviewStale ? "设计意图已更新，需要重新复查" : "等待目标复查", state.review ? "确定此版本" : "对照目标复查", false],
      candidate: ["候选尚未应用", "应用或放弃后再继续", "应用修改", false],
      stopped: ["任务已停止", "状态已保留", "继续任务", false],
      complete: ["用户已确定版本", "检查状态与历史已保存", "任务已结束", true],
    }[state.status] || ["Design Copilot", "", "继续", false];
    dom.footerState.textContent = running ? state.runtime.action : config[0];
    dom.footerNext.textContent = config[1];
    dom.footerPrimary.textContent = running ? "正在处理…" : config[2];
    dom.footerPrimary.disabled = running || config[3];
    dom.stopButton.disabled = !state.project || ["create", "stopped", "complete"].includes(state.status);
    dom.exportButton.disabled = !state.project;
    document.body.classList.toggle("agent-running", running);
  }

  function renderCanvas() {
    if (state.status === "create") renderCreate();
    else if (state.status === "intent") renderIntent();
    else if (state.status === "plan") renderPlan();
    else if (state.status === "directions") renderDirections();
    else if (state.status === "selected") renderSelected();
    else if (state.status === "candidate") renderCandidate();
    else if (state.status === "stopped") renderStopped();
    else if (state.status === "complete") renderComplete();
    renderRuntime();
  }

  function render() {
    const form = document.querySelector("#revision-form");
    const draft = form?.elements?.target && form?.elements?.instruction ? { projectId: form.dataset.projectId, target: form.elements.target.value, instruction: form.elements.instruction.value } : null;
    renderStages(); renderContext(); renderCanvas(); renderAgent(); renderFooter();
    const next = document.querySelector("#revision-form");
    if (draft && state.status === "selected" && draft.projectId === state.project?.id && next?.elements?.target && next?.elements?.instruction) {
      next.elements.target.value = draft.target; next.elements.instruction.value = draft.instruction;
      const feedback = document.querySelector("#selection-feedback");
      if (feedback) feedback.textContent = `当前选择：${next.elements.target.selectedOptions?.[0]?.textContent || "修改部分"}`;
    }
  }

  function renderHistoryList() {
    const items = getCompletedHistory();
    dom.historyList.innerHTML = items.length ? items.map((entry) => `<article class="history-entry"><div><span>V3 · ${entry.openCount ? `${entry.openCount} OPEN` : "CHECKED"}</span><h3>${esc(entry.name)}</h3><p>${esc(entry.state?.currentVersion?.artifact?.direction?.name || "Accepted direction")}</p><time>${esc(formatTime(entry.completedAt))}</time></div><button class="outline" type="button" data-action="load-history" data-id="${esc(entry.id)}">打开</button></article>`).join("") : `<div class="history-empty"><span>00</span><h3>尚无 V3 已完成项目</h3><p>原有版本的历史记录独立保存，不会被覆盖。</p></div>`;
  }

  function exportProject() {
    const payload = { exportedAt: new Date().toISOString(), product: "Design Copilot V3 Phase 1", state };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${String(state.project?.projectName || "design-copilot").toLowerCase().replace(/[^a-z0-9]+/gi, "-")}-v3.json`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  document.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.target;
    if (form.id === "project-form") {
      const values = Object.fromEntries(new FormData(form));
      createProject({ projectName: values.projectName.trim(), productDescription: values.productDescription.trim(), targetUsers: values.targetUsers.trim(), platform: values.platform.trim(), goal: values.goal.trim(), constraints: values.constraints.trim(), additionalContext: values.additionalContext.trim() }, values.providerMode === "demo", values.preset || "adhd");
    }
    if (form.id === "plan-form") { syncPlanFromDom(); render(); showToast("设计计划已保存", "success"); }
    if (form.id === "revision-form") { const values = Object.fromEntries(new FormData(form)); previewRevision(values.target, values.instruction); }
    if (form.id === "keep-form") recordKeepReason(new FormData(form).get("reason"));
    if (form.id === "reference-form") {
      if (state.candidate) { showToast("请先应用或放弃当前候选，再采用参考特征。", "error"); return; }
      const selected = new FormData(form).getAll("feature").map(String);
      if (!selected.length) { showToast("请先勾选要采用的特征", "error"); return; }
      const priorNotes = state.designIntent.referenceNotes.trim();
      updateIntent({ referenceNotes: [priorNotes, `参考图所选特征：${selected.join("；")}`].filter(Boolean).join("\n") });
      addEvent("reference-selected", "已采用用户选择的参考图特征"); persist(); render(); showToast("已加入设计意图", "success");
    }
  });

  document.addEventListener("input", (event) => {
    if (event.target.closest?.("#intent-form")) {
      const form = event.target.form;
      const previousStatus = state.status;
      const needsRefresh = Boolean(state.review || state.candidate || state.designPlan || state.directions || state.runtime.isRunning || state.status === "complete");
      updateIntent({ feeling: form.elements.feeling.value, referenceNotes: form.elements.referenceNotes.value, mustKeep: form.elements.mustKeep.value });
      if (needsRefresh || state.status !== previousStatus) {
        const revision = document.querySelector("#revision-form");
        const draft = revision?.elements?.target && revision?.elements?.instruction ? { target: revision.elements.target.value, instruction: revision.elements.instruction.value } : null;
        renderStages(); renderCanvas(); renderAgent(); renderFooter();
        const next = document.querySelector("#revision-form");
        if (draft && next?.elements?.target && next?.elements?.instruction) { next.elements.target.value = draft.target; next.elements.instruction.value = draft.instruction; }
      }
      dom.projectStatus.textContent = "进行中";
    }
  });

  document.addEventListener("change", (event) => {
    if (event.target.matches("#preset-select")) applyPreset(event.target.value);
    if (event.target.matches("#reference-file")) {
      referenceRunId += 1; referenceController?.abort(); referenceController = null; referenceBusy = false;
      referenceFile = event.target.files?.[0] || null; referenceAnalysis = null; referenceSelections.clear();
      state.referenceVisual = null; persist();
      document.querySelector("#reference-form")?.remove();
      const status = document.querySelector("#reference-status");
      if (status) status.textContent = referenceFile ? `已选择：${referenceFile.name}（仅在当前页面保留）` : "未选择图片";
      const analyzeButton = document.querySelector('[data-action="analyze-reference"]');
      if (analyzeButton) { analyzeButton.disabled = false; analyzeButton.textContent = "分析参考图"; }
    }
    if (event.target.matches('#reference-form input[name="feature"]')) {
      if (event.target.checked) referenceSelections.add(event.target.value); else referenceSelections.delete(event.target.value);
      state.referenceVisual = { analysis: referenceAnalysis, selections: [...referenceSelections] }; persist();
    }
    if (event.target.matches('#revision-form select[name="target"]')) {
      const feedback = document.querySelector("#selection-feedback");
      if (feedback) feedback.textContent = `当前选择：${event.target.selectedOptions[0]?.textContent || "修改部分"}`;
    }
  });

  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-action]");
    if (!button) return;
    const action = button.dataset.action;
    if (action === "analyze-reference") {
      const file = referenceFile;
      const output = document.querySelector("#reference-status");
      if (!file || !["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 600000) { if (output) output.textContent = "请选择不超过 600 KB 的 PNG、JPEG 或 WebP 图片。"; return; }
      const projectId = state.project?.id;
      const requestId = ++referenceRunId;
      referenceController?.abort();
      referenceController = new AbortController();
      const signal = referenceController.signal;
      const stillCurrent = () => requestId === referenceRunId && state.project?.id === projectId && !signal.aborted;
      referenceBusy = true; button.disabled = true; button.textContent = "分析中…"; output.textContent = "正在发送图片分析，请稍候。";
      const reader = new FileReader();
      reader.onerror = () => { if (!stillCurrent()) return; referenceBusy = false; const currentButton = document.querySelector('[data-action="analyze-reference"]'); const currentOutput = document.querySelector("#reference-status"); if (currentButton) { currentButton.disabled = false; currentButton.textContent = "分析参考图"; } if (currentOutput) currentOutput.textContent = "图片读取失败，请重试。"; };
      reader.onload = async () => {
        try {
          if (!stillCurrent()) return;
          const response = await fetch("/api/agent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operation: "analyzeReferenceImage", payload: { imageData: reader.result } }), signal });
          const body = await response.json();
          if (!response.ok || !body.ok) throw new Error(body.error?.message || "图片分析失败。");
          if (!stillCurrent()) return;
          referenceAnalysis = body.data; referenceSelections = new Set(); state.referenceVisual = { analysis: body.data, selections: [] }; referenceBusy = false; persist(); render();
        } catch (error) { if (!stillCurrent()) return; referenceBusy = false; const currentButton = document.querySelector('[data-action="analyze-reference"]'); const currentOutput = document.querySelector("#reference-status"); if (currentButton) { currentButton.disabled = false; currentButton.textContent = "分析参考图"; } if (currentOutput) currentOutput.textContent = error.message || "图片分析失败，请重试。"; }
      };
      reader.readAsDataURL(file);
    }
    if (action === "measure-preview") {
      const phone = document.querySelector(".accepted-phone .prototype-phone");
      const output = document.querySelector("#preview-measurement");
      if (!phone || !output) return;
      const controls = [...phone.querySelectorAll('button[data-action^="experience-"]:not(:disabled)')];
      if (!controls.length) { output.textContent = "请先进入体验模式，再测量实际可操作的模拟控件；键盘焦点、空状态和错误状态仍需人工检查。"; return; }
      const small = controls.filter((control) => { const box = control.getBoundingClientRect(); return box.width < 24 || box.height < 24; });
      const luminance = (rgb) => { const values = rgb.map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * values[0] + 0.7152 * values[1] + 0.0722 * values[2]; };
      const parseOpaque = (value) => { const match = value.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/); return match && (match[4] === undefined || Number(match[4]) === 1) ? match.slice(1, 4).map(Number) : null; };
      const actionControl = phone.querySelector('.continue-card > button:not(.selectable-title)');
      let contrast = "主按钮文字对比度无法自动测量（存在透明、渐变或无按钮），需人工检查";
      if (actionControl) { const style = getComputedStyle(actionControl); const fg = parseOpaque(style.color); const bg = style.backgroundImage === "none" ? parseOpaque(style.backgroundColor) : null; if (fg && bg && Number(style.opacity) === 1) { const a = luminance(fg), b = luminance(bg); const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); contrast = `主按钮文字与其纯色背景对比度约 ${ratio.toFixed(2)}:1${ratio >= 4.5 ? "（达到普通文字 4.5:1 参考值）" : "（低于普通文字 4.5:1 参考值，需检查）"}`; } }
      output.textContent = `当前预览测得 ${controls.length} 个可操作控件，其中 ${small.length} 个宽或高小于 24 CSS 像素。${contrast}。不判断目标间距例外；其他文字、键盘焦点、空状态、错误状态、响应式布局和最终设备仍需单独验证。`;
    }
    if (["toggle-experience", "experience-start", "experience-home", "experience-card", "experience-nav", "experience-next", "experience-previous"].includes(action)) {
      const previousForm = document.querySelector("#revision-form");
      const draft = previousForm ? { target: previousForm.elements.target.value, instruction: previousForm.elements.instruction.value } : null;
      if (action === "toggle-experience") { prototypeExperience = !prototypeExperience; prototypeTaskStarted = false; prototypeDetail = null; }
      if (action === "experience-start") { prototypeTaskStarted = true; prototypeTaskStep = 0; prototypeDetail = null; }
      if (action === "experience-next") prototypeTaskStep = Math.min(prototypeTaskStep + 1, Math.max(0, (state.designPlan?.flow?.length || 1) - 1));
      if (action === "experience-previous") prototypeTaskStep = Math.max(0, prototypeTaskStep - 1);
      if (action === "experience-home") { prototypeTaskStarted = false; prototypeDetail = null; }
      if (action === "experience-card" || action === "experience-nav") {
        const index = Number(button.dataset.index);
        const items = action === "experience-card" ? state.currentVersion.artifact.sharedContent.supportingItems : state.currentVersion.artifact.sharedContent.navigation;
        if (!Number.isInteger(index) || index < 0 || index >= items.length) return;
        prototypeTaskStarted = false;
        prototypeDetail = action === "experience-nav" && index === 0 ? null : { type: action === "experience-card" ? "card" : "nav", index };
      }
      render();
      const nextForm = document.querySelector("#revision-form");
      if (draft && nextForm) { nextForm.elements.target.value = draft.target; nextForm.elements.instruction.value = draft.instruction; const feedback = document.querySelector("#selection-feedback"); if (feedback) feedback.textContent = `当前选择：${nextForm.elements.target.selectedOptions[0]?.textContent || "修改部分"}`; }
      const focusSelector = action === "toggle-experience" ? '[data-action="toggle-experience"]'
        : action === "experience-home" ? '[data-action="experience-start"]'
        : action === "experience-nav" && Number(button.dataset.index) === 0 ? '[data-action="experience-nav"][data-index="0"]'
        : ["experience-start", "experience-next", "experience-previous"].includes(action) ? '[data-action="experience-next"], [data-action="experience-home"]'
        : '[data-action="experience-home"]';
      document.querySelector(focusSelector)?.focus();
    }
    if (action === "select-part") {
      const form = document.querySelector("#revision-form");
      if (form && ["title", "primaryAction", "cardText"].includes(button.dataset.target)) {
        form.elements.target.value = button.dataset.target;
        document.querySelector("#selection-feedback").textContent = `当前选择：${({title: "首页标题", primaryAction: "主按钮文案", cardText: "第一张卡片标题"})[button.dataset.target]}`;
        form.elements.instruction.focus();
      }
    }
    if (action === "footer-primary") {
      if (state.status === "create") document.querySelector("#project-form")?.requestSubmit();
      if (state.status === "intent") generatePlan();
      if (state.status === "plan") generateDirections();
      if (state.status === "selected") state.review ? completeTask() : reviewCurrent();
      if (state.status === "candidate") applyCandidate();
      if (state.status === "stopped") resumeTask();
    }
    if (action === "save-intent") { syncIntentFromDom(); render(); showToast("设计意图已保存", "success"); }
    if (action === "select-direction") selectDirection(button.dataset.id);
    if (action === "apply-candidate") applyCandidate();
    if (action === "discard-candidate") discardCandidate();
    if (action === "undo") undoAccepted();
    if (action === "review-current") reviewCurrent();
    if (action === "stop") stopTask();
    if (action === "resume") resumeTask();
    if (action === "retry-ai") retryTask?.();
    if (action === "open-history") openHistory();
    if (action === "load-history") loadHistoryEntry(button.dataset.id);
    if (action === "close-dialog") button.closest("dialog")?.close?.();
    if (action === "export") exportProject();
    if (action === "new-project") {
      if (state.project && state.status !== "complete") dom.confirmDialog.showModal?.();
      else { replaceTask(initialState()); persist(); render(); }
    }
    if (action === "confirm-new") { replaceTask(initialState()); persist(); dom.confirmDialog.close?.(); render(); }
    if (action === "share") {
      const shareData = { title: "Design Copilot V3", text: state.project ? `${state.project.projectName} · V${state.currentVersion?.number || "—"}` : "Design Copilot V3", url: location.href };
      if (navigator.share) navigator.share(shareData).catch(() => {});
      else navigator.clipboard?.writeText(location.href).then(() => showToast("链接已复制", "success"));
    }
  });

  dom.historyDialog?.addEventListener("click", (event) => { if (event.target === dom.historyDialog) dom.historyDialog.close(); });
  dom.confirmDialog?.addEventListener("click", (event) => { if (event.target === dom.confirmDialog) dom.confirmDialog.close(); });

  window.DesignCopilotV3Debug = {
    getState: () => deepClone(state), createProject, updateIntent, generatePlan, generateDirections, selectDirection, previewRevision, applyCandidate,
    discardCandidate, undoAccepted, reviewCurrent, completeTask, stopTask, resumeTask, wait: () => lastPromise,
    clearV3Data: () => { localStorage.removeItem(ACTIVE_KEY); localStorage.removeItem(HISTORY_KEY); replaceTask(initialState()); render(); },
    storageKeys: { active: ACTIVE_KEY, history: HISTORY_KEY, legacy: LEGACY_KEYS },
  };

  render();
})();
