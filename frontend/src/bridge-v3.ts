// Runs in the existing engine lexical scope. All writes use its ProjectStore.
export const v3Commands = String.raw`
window.sanitizeStateV3 = rules.migrate;
rules.migrate(state);
let activeContext = { type: "global", id: "" },
  contextEpoch = 0;
const requests = new Map();
function entity(type, id) {
  const list = {
    customer: state.customers,
    supplier: state.suppliers,
    order: state.orders,
  }[type];
  const item = list?.find((x) => x.id === id);
  if (!item) throw Error("记录不存在或仅为只读示例");
  return item;
}
function ready() {
  return rules.quoteReadiness(state);
}
function invalidatePlan() {
  if (state.tradePlan) state.uiV2.previousPlan = clean(state.tradePlan);
  state.uiV2.planStatus = "needsReview";
  state.facts
    .filter((f) => f.id !== "f1")
    .forEach((f) => {
      f.status = "pending";
    });
  state.tradePlan = null;
  state.stepPlans = { 1: null, 2: null, 3: null };
  state.approvals.factLock = false;
  state.approvals.quote = false;
  state.uiV2.costSource = "";
}
function confirmFact(id, value) {
  const f = state.facts.find((f) => f.id === id);
  if (f)
    Object.assign(f, {
      value,
      status: "confirmed",
      source: "用户明确确认",
      grade: "C",
    });
}
function profileCommit(profile) {
  const valid = checkedProfileB(profile);
  if (!Object.keys(valid).length) return;
  for (const [key, value] of Object.entries(valid)) {
    state.profile[key] = value;
    if (!state.memory.known.includes(key)) state.memory.known.push(key);
  }
  if (state.pending.profile) {
    for (const key of Object.keys(valid)) delete state.pending.profile[key];
    if (!Object.keys(state.pending.profile).length)
      delete state.pending.profile;
  }
  invalidatePlan();
  setOnboard({ step: 1, marketConfirmed: false, categoryConfirmed: false });
  state.onboardStep = 1;
  state.memory.summary = memorySummary();
  confirmFact(
    "f1",
    JSON.stringify(
      Object.fromEntries(state.memory.known.map((k) => [k, state.profile[k]])),
    ),
  );
  record("你（拍板）", "确认档案；新方案待复核，历史订单保持", "事实变更");
  rerender();
}
Object.assign(methods, {
  saveEstimate(values){
    const number=value=>value===''||value==null?null:Number(value);
    const cost={},quote={};
    for(const key of ['purchase','domestic','freight','cert']){const value=number(values[key]);if(value!==null&&(!Number.isFinite(value)||value<0))throw Error('测算成本必须为非负数，未知请留空');cost[key]=value;}
    for(const key of ['qty','fx','margin']){const value=number(values[key]);if(value!==null&&(!Number.isFinite(value)||value<=0||key==='margin'&&(value<.05||value>.85)))throw Error('测算参数无效');quote[key]=value;}
    cost.fx=quote.fx;
    state.uiV2.estimate={cost,quote,source:String(values.source||'用户输入，未外部核验').slice(0,500),result:clean(calcQuote(cost,quote.qty,quote.margin,quote.fx))};
    rerender();
  },
  refreshView() {
    update();
  },
  recoveryDraft() {
    return ProjectStore.recovery();
  },
  setContext(type = "global", id = "") {
    if (type !== "global") entity(type, id);
    if (activeContext.type !== type || activeContext.id !== id) {
      activeContext = { type, id };
      contextEpoch++;
    }
    return activeContext;
  },
  openEntity(type, id) {
    const x = entity(type, id);
    methods.setContext(type, id);
    return clean(x);
  },
  startQuote(id) {
    const c = entity("customer", id);
    if (c.sample) throw Error("示例为只读预览，请添加自己的客户");
    pickCustomer4(id);
    const d = state.uiV2.quoteDrafts?.[id];
    state.quote = {
      qty: null,
      fx: null,
      margin: null,
      approvedPrice: null,
      ...d?.quote,
    };
    state.cost = { ...state.cost, ...d?.cost };
    state.uiV2.costSource = d?.source || "";
    state.approvals.quote = false;
    state.bizTab = "quote";
    methods.setContext("customer", id);
    rerender();
    return id;
  },
  saveQuoteDraft(id, values) {
    entity("customer", id);
    if (state.customerId !== id) methods.startQuote(id);
    const numeric = (v) => (v === "" || v == null ? null : Number(v));
    for (const k of ["purchase", "domestic", "freight", "cert"]) {
      const v = numeric(values[k]);
      if (v !== null && (!Number.isFinite(v) || v < 0))
        throw Error("成本必须是有效的非负数，未知请留空");
      state.cost[k] = v;
    }
    for (const k of ["qty", "fx", "margin"]) {
      const v = numeric(values[k]);
      if (
        v !== null &&
        (!Number.isFinite(v) ||
          v <= 0 ||
          (k === "margin" && (v < 0.05 || v > 0.85)))
      )
        throw Error("数量、汇率或毛利率无效");
      state.quote[k] = v;
    }
    state.cost.qty = state.quote.qty;
    state.cost.fx = state.quote.fx;
    state.uiV2.costSource = String(values.source || "")
      .trim()
      .slice(0, 500);
    state.uiV2.quoteDrafts = {
      ...state.uiV2.quoteDrafts,
      [id]: {
        customerId: id,
        cost: clean(state.cost),
        quote: clean(state.quote),
        source: state.uiV2.costSource,
        updatedAt: new Date().toISOString(),
      },
    };
    state.approvals.quote = false;
    record("你（拍板）", "保存报价草稿（未批准）", "报价");
    rerender();
  },
  approveDraft(id, buyer, terms) {
    if (state.customerId !== id) throw Error("请重新选择报价客户");
    const gaps = ready();
    if (gaps.length) throw Error(gaps.join("；"));
    if (!buyer || !terms) throw Error("请明确确认买家与付款条件");
    const n = state.orders.length;
    methods.openWorkflow("business", "quote");
    const b = document.getElementById("buyerCheck"),
      t = document.getElementById("termCheck");
    if (!b || !t) throw Error("报价联审未就绪");
    b.checked = buyer;
    t.checked = terms;
    approveTrace(
      calcQuote(state.cost, state.quote.qty, state.quote.margin, state.quote.fx)
        .suggestPrice,
    );
    if (state.orders.length === n)
      throw Error("报价未获批准，请核查 MOQ、毛利与风控提示");
    const o = state.orders.at(-1);
    o.customerId = id;
    o.supplierId = state.supplierId;
    o.provenance = state.uiV2.costSource;
    delete state.uiV2.quoteDrafts[id];
    rerender();
    return o.id;
  },
  confirmProfile: profileCommit,
  confirmConstraints() {
    const p = checkedProfileB(state.pending.profile || {});
    if (
      !["budget", "time", "english", "supply", "risk"].every(
        (k) => state.memory.known.includes(k) || Object.hasOwn(p, k),
      )
    )
      throw Error("请补齐五项核心约束");
    profileCommit(p);
    state.profile.market = state.memory.known.includes("market")
      ? state.profile.market
      : "any";
    state.onboardStep = 2;
    setOnboard({ step: 2 });
    rerender();
  },
  confirmMarket(id) {
    if (!rules.profileReady(state)) throw Error("请先确认个人约束");
    if (!MARKETS.some((m) => m.id === id)) throw Error("市场不存在");
    if (state.marketId !== id) {
      state.categoryId = null;
      state.supplierId = "";
      invalidatePlan();
    }
    selectMarket(id);
    confirmFact("f2", getMarket().name);
    state.onboardStep = 3;
    setOnboard({ step: 3, marketConfirmed: true, categoryConfirmed: false });
    state.pending = {};
    rerender();
  },
  chooseMarket(id) {
    methods.confirmMarket(id);
  },
  confirmCategory(id) {
    if (!onboard().marketConfirmed) throw Error("请先确认市场");
    const c = CATEGORIES.find((c) => c.id === id);
    if (!c || evalCategory(c, state.profile, getMarket()).result === "exclude")
      throw Error("品类不存在或触及硬门槛");
    if (state.categoryId !== id) {
      selectCategory(id);
      state.supplierId = "";
      state.suppliers = state.suppliers.filter((s) => !s.sample);
      for (const k of Object.keys(state.cost)) state.cost[k] = null;
      state.uiV2.costSource = "";
    }
    state.onboardStep = 4;
    setOnboard({ step: 4, categoryConfirmed: true });
    confirmFact("f3", c.name);
    const fingerprint = JSON.stringify([state.profile, state.marketId, id]);
    if (state.tradePlan?.fingerprint !== fingerprint) {
      state.tradePlan = { fingerprint, date: todayKey() };
      state.uiV2.planStatus = "generated";
      record("规划师", "生成当前起步方案", "记忆");
    }
    rerender();
  },
  onboardingStep(step) {
    if (
      !Number.isInteger(step) ||
      step < 1 ||
      step > 4 ||
      (step > onboard().step &&
        !(step === 2 && rules.profileReady(state)) &&
        !(step === 3 && onboard().marketConfirmed) &&
        !(step === 4 && onboard().categoryConfirmed))
    )
      throw Error("请按顺序完成起步");
    state.onboardStep = step;
    setOnboard({ step });
    rerender();
  },
  entryAnswer(experience) {
    setOnboard({
      entryAnswered: true,
      experience: experience === "new" ? "new" : "experienced",
      status: experience === "new" ? "in_progress" : "not_started",
    });
    rerender();
  },
  completeOnboarding() {
    if (!onboard().marketConfirmed || !onboard().categoryConfirmed)
      throw Error("请先确认方案");
    setOnboard({
      entryAnswered: true,
      status: "completed",
      step: 4,
      completedAt: new Date().toISOString(),
    });
    state.onboardStep = 4;
    rerender();
  },
  beginFirstOrder() {
    methods.completeOnboarding();
    confirmPath(suggestPath4(), false);
    methods.openWorkflow("supplier", "compare");
  },
  applyChoices() {
    const p = clean(state.pending || {});
    if (p.profile) profileCommit(p.profile);
    if (p.marketId) methods.confirmMarket(p.marketId);
    if (p.categoryId) methods.confirmCategory(p.categoryId);
    if (p.step) {
      const next = p.step;
      if (next === state.onboardStep + 1 && next <= 4) {
        if (next === 2) methods.confirmConstraints();
        else if (next === 3 && onboard().marketConfirmed) state.onboardStep = 3;
        else if (next === 4 && onboard().categoryConfirmed)
          state.onboardStep = 4;
      }
    }
    state.pending = {};
    setOnboard({ step: state.onboardStep });
    rerender();
  },
  addSupplier(value) {
    if (!String(value.name || "").trim()) throw Error("请输入供应商名称");
    const number = (v) => (v === "" || v == null ? null : Number(v));
    const price = number(value.price),
      moq = number(value.moq);
    if ((price !== null && !(price > 0)) || (moq !== null && !(moq > 0)))
      throw Error("单价或MOQ无效");
    const x = {
      id: "sup-" + crypto.randomUUID(),
      name: String(value.name).trim(),
      belt: String(value.belt || "待补充"),
      price,
      moq,
      days: null,
      cert: String(value.cert || "待核验"),
      source: String(value.source || "用户录入，待核验"),
      sample: false,
      role: "",
    };
    state.suppliers.push(x);
    record("你（拍板）", "录入供应商 " + x.name, "供应商");
    rerender();
    return x.id;
  },
  confirmSupplier(id) {
    const x = entity("supplier", id);
    if (x.sample) throw Error("示例供应商只读");
    if (!onboard().categoryConfirmed) throw Error("请先确认市场与品类");
    state.suppliers.forEach((x) => {
      if (x.role === "primary") x.role = "";
    });
    x.role = "primary";
    state.supplierId = id;
    state.approvals.factLock = false;
    state.approvals.quote = false;
    state.cost.purchase = x.price;
    state.uiV2.costSource = "";
    record("你（拍板）", "确认供应商 " + x.name, "供应商");
    rerender();
  },
  verifySupplier(id, check) {
    if (state.supplierId !== id) throw Error("请先确认正式供应商");
    if (
      !check.sample ||
      !check.compliance ||
      !check.cost ||
      !String(check.evidence || "").trim()
    )
      throw Error("请逐项核验并填写凭证/来源");
    state.verifyTasks = { t1: true, t2: true, t3: true };
    state.approvals.factLock = true;
    state.facts = state.facts.filter((f) => f.id !== "supplier");
    state.facts.push({
      id: "supplier",
      field: "正式供应商核验",
      value: entity("supplier", id).name,
      source: String(check.evidence).slice(0, 500),
      grade: "C",
      status: "confirmed",
    });
    state.samples[id] = {
      ...state.samples[id],
      status: "验样通过",
      quality: check.evidence,
    };
    record("你（拍板）", "记录供应商核验凭证（用户提供）", "核验");
    rerender();
  },
  bulkStatus(ids, stage) {
    if (
      ![
        "new",
        "qualified",
        "contacted",
        "negotiating",
        "won",
        "archived",
      ].includes(stage)
    )
      throw Error("无效客户阶段");
    state.customers
      .filter((c) => !c.sample && ids.includes(c.id))
      .forEach((c) => (c.stage = stage));
    rerender();
  },
  markNotification(id) {
    const x = rules.notifications(state).find((x) => x.id === id);
    if (!x) return;
    state.uiV2.notificationMeta = {
      ...state.uiV2.notificationMeta,
      [id]: { readAt: new Date().toISOString() },
    };
    rerender();
  },
  loadDemo() {
    throw Error("示例为只读预览，不替换当前项目");
  },
  updateCustomer(id, patch) {
    entity("customer", id);
    const c = state.customers.find((x) => x.id === id);
    if (c.sample) throw Error("示例只读");
    if(patch.stage && !['new','qualified','contacted','negotiating','won','archived'].includes(patch.stage))throw Error('无效客户阶段');
    for (const k of [
      "stage",
      "note",
      "contact",
      "email",
      "category",
      "followUpDate",
    ])
      if (typeof patch[k] === "string") c[k] = patch[k].slice(0, 2000);
    record('你（拍板）','更新客户：'+c.name,'客户');
    rerender();
  },
  clearChat(role, context) {
    const type = context?.type || "global",
      id = context?.id || "";
    if (role === "planner" && type === "global")
      state.memory.dialogue_history = [];
    else {
      const r = state.rooms.find(
        (r) => r.id === "v3:" + JSON.stringify([type, id, role]),
      );
      if (r) r.messages = [];
    }
    rerender();
  },
  async chat(role, message, context) {
    if (!["planner", "ops", "sales", "boss"].includes(role))
      throw Error("未知角色");
    const type = context?.type || (context?.name ? "customer" : "global"),
      id = context?.id || "";
    const selected = type === "global" ? null : entity(type, id);
    if (selected?.sample) throw Error("示例仅供阅读，不作为当前业务上下文");
    const epoch = projectEpochB,
      capturedContext = contextEpoch,
      fingerprint = JSON.stringify([
        state.profile,
        state.marketId,
        state.categoryId,
      ]);
    const profile = Object.fromEntries(
      state.memory.known
        .filter((k) => state.profile[k] != null)
        .map((k) => [k, state.profile[k]]),
    );
    const summaryFields = selected
      ? Object.fromEntries(
          [
            "name",
            "buyer",
            "country",
            "category",
            "stage",
            "price",
            "moq",
            "cert",
            "shipDate",
            "sample",
          ]
            .filter((k) => selected[k] != null)
            .map((k) => [k, selected[k]]),
        )
      : {};
    const ctx = {
      entityType: type,
      entityId: id || null,
      summary: Object.entries(summaryFields).map(([key,value])=>key+': '+String(value)).join(' · ').slice(0,300),
      provenance: selected
        ? selected.sample
          ? "示例"
          : "用户录入，未经外部核验"
        : "用户确认的个人约束",
      relatedIds: type==='order'?[selected.customerId,selected.supplierId].filter(value=>value&&[...state.customers,...state.suppliers].some(x=>x.id===value)):[],
    };
    const facts = {
      profileSummary: JSON.stringify(profile),
      context: ctx,
      marketId: onboard().marketConfirmed ? state.marketId : null,
      categoryId: onboard().categoryConfirmed ? state.categoryId : null,
    };
    if (!ready().length) Object.assign(facts, factsB());
    const roomId = "v3:" + JSON.stringify([type, id, role]);
    const request = (requests.get(roomId) || 0) + 1;
    requests.set(roomId, request);
    let room;
    if (role === "planner" && type === "global")
      room = { messages: state.memory.dialogue_history };
    else {
      room = state.rooms.find((r) => r.id === roomId);
      if (!room) {
        const old = state.rooms.find(
          (r) =>
            r.id ===
            (type === "customer"
              ? "g-v2-" + role + "-" + id
              : role === "ops"
                ? "biz"
                : role),
        );
        room = {
          id: roomId,
          name: role,
          members: [role],
          messages: old ? clean(old.messages) : [],
          decisions: [],
          entityType: type,
          entityId: id,
        };
        state.rooms.push(room);
      }
    }
    room.messages.push({ actor: "user", text: message });
    rerender();
    const local =
      role === "planner" && type === "global" ? offlineProfile(message) : {};
    const known = new Set([
      ...state.memory.known,
      ...Object.keys(local),
      ...Object.keys(state.pending.profile || {}),
    ]);
    const question = {
      budget: "你准备投入多少启动预算？",
      time: "计划全职、兼职还是周末投入？",
      english: "能独立写英文邮件，还是需要翻译辅助？",
      supply: "是否有稳定工厂或供应链资源？",
      risk: "风险偏好是保守、中等还是较积极？",
    };
    const next = ["budget", "time", "english", "supply", "risk"].find(
      (k) => !known.has(k),
    );
    const fallback =
      role === "planner"
        ? "当前为离线规则。" +
          (Object.keys(local).length ? "候选信息已整理，确认后生效。" : "") +
          (next
            ? question[next]
            : onboard().categoryConfirmed
              ? "当前方案已生成，可继续核查或调整选择。"
              : "请核对约束，按步骤确认市场与品类。")
        : role === "ops"
          ? "当前为离线规则。可先明确目标客户画像，再用“产品关键词 + importer / distributor + 国家”检索并核验来源。邮件仅生成草稿，不自动发送。"
          : role === "sales"
            ? "当前为离线规则。请核对当前对象的规格、数量、交期和付款条件，未知信息保留待确认；报价需先完成核验。"
            : "当前为离线规则。请查看总管提醒中的实际待办，点击后定位对象；重要操作需由你确认。";
    let result;
    try {
      result = await agentChat(
        {
          role,
          step: state.onboardStep,
          message,
          state: {
            profile,
            marketId: facts.marketId,
            categoryId: facts.categoryId,
            pending: state.pending,
            step: state.onboardStep,
          },
          facts,
          history: room.messages
            .slice(-10)
            .map((m) => ({
              role: m.actor === "user" ? "user" : role,
              summary: m.text.slice(0, 160),
            })),
        },
        fallback,
      );
    } catch (error) {
      if (epoch === projectEpochB) {
        room.messages.push({
          actor: role,
          text:
            error.status === 429
              ? "请求过于频繁，请稍后重试。"
              : error.status === 422
                ? "请求资料未通过校验，请检查当前字段。"
                : "身份无效或权限不足，请重新检查账号。",
          mode: "error",
        });
        rerender();
      }
      return {
        reply: "请求未完成，请查看错误提示。",
        mode: "error",
        citations: [],
      };
    }
    if (epoch !== projectEpochB)
      return {
        ...result,
        state_patch: {},
        reply: "项目已切换，此回复未应用。",
      };
    const stale =
      requests.get(roomId) !== request ||
      capturedContext !== contextEpoch ||
      fingerprint !==
        JSON.stringify([state.profile, state.marketId, state.categoryId]);
    room.messages.push({
      actor: role,
      text: result.reply,
      mode: result.mode,
      citations: result.citations,
      warnings: stale ? ["上下文已变化，此建议未应用"] : result.warnings,
    });
    if (!stale && role === "planner" && type === "global") {
      if (result.mode === "offline") {
        result.state_patch = { profile: local };
        if (
          /英语一般|英语还行|英语普通|不太好/.test(message) &&
          state.pending.profile
        )
          delete state.pending.profile.english;
      }
      applyAgentPatchB(result.state_patch, message, result.finish_step);
    }
    rerender();
    return clean(result);
  },
});
// Old tools may be reached through compatible forms: enforce the same guards.
const originalApprove = approveTrace;
approveTrace = function (price) {
  const gaps = ready();
  if (gaps.length) {
    showToast(gaps.join("；"));
    return;
  }
  originalApprove(price);
};
const originalLock = lockFactsAndContinue;
lockFactsAndContinue = function () {
  if (
    !rules.profileReady(state) ||
    !onboard().categoryConfirmed ||
    !state.uiV2.costSource
  )
    return showToast("请先确认约束、市场、品类并记录核价来源");
  originalLock();
};
currentOrder = () => state.orders.find((o) => o.id === state.orderId);
const selectCategoryBase = selectCategory;
selectCategory = function (id) {
  const suppliers = state.suppliers;
  selectCategoryBase(id);
  state.suppliers = suppliers.filter((s) => !s.sample);
};
`;
