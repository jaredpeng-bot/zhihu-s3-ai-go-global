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
    const productId = state.uiV2.currentProductId || null;
    const existingDraft = state.uiV2.quoteDrafts?.[id];
    if (
      existingDraft?.productId &&
      productId &&
      existingDraft.productId !== productId
    )
      throw Error(
        "这位客户已有一份其他产品的报价草稿；请先切回该产品处理，避免覆盖",
      );
    const primaryRel = (state.uiV2.productSuppliers || []).find(
      (rel) => rel.productId === productId && rel.role === "primary",
    );
    state.supplierId = primaryRel
      ? state.suppliers.find(
          (item) => item.id === primaryRel.supplierId && !item.sample,
        )?.id || ""
      : "";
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
    const productId = state.uiV2.currentProductId || null;
    const existingDraft = state.uiV2.quoteDrafts?.[id];
    if (
      existingDraft?.productId &&
      productId &&
      existingDraft.productId !== productId
    )
      throw Error("同一客户已有其他产品的报价草稿，请先切回原产品处理");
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
        productId: state.uiV2.currentProductId || null,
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
    if (!buyer || !terms) throw Error("请明确确认买家与付款条件");
    if (gaps.length) {
      const productId = state.uiV2.currentProductId || null;
      if (productId) {
        const orderId = methods.createOrderFromForm({
          customerId: id,
          productId,
          qty: state.quote?.qty,
          unitPrice: state.quote?.price,
          terms: "待确认条款",
        });
        delete state.uiV2.quoteDrafts[id];
        rerender();
        showToast("已创建订单草稿；供应商、成本与凭证仍待核验");
        return orderId;
      }
      throw Error(gaps.join("；"));
    }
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
    o.productId = state.uiV2.currentProductId || null;
    o.provenance = state.uiV2.costSource;
    delete state.uiV2.quoteDrafts[id];
    rerender();
    return o.id;
  },
  createOrderFromForm(form = {}) {
    const customer = state.customers.find(
      (item) => item.id === form.customerId && !item.sample,
    );
    if (!customer) throw Error("请选择真实客户");
    const product = (state.uiV2.products || []).find(
      (item) => item.id === form.productId,
    );
    if (!product) throw Error("请选择产品");
    const qty = Number(form.qty);
    if (!Number.isFinite(qty) || qty <= 0) throw Error("请输入有效数量");
    const unit =
      form.unitPrice === "" || form.unitPrice == null
        ? null
        : Number(form.unitPrice);
    if (unit !== null && !(unit > 0)) throw Error("单价无效");
    const primaryRel = (state.uiV2.productSuppliers || []).find(
      (rel) => rel.productId === product.id && rel.role === "primary",
    );
    const supplier = primaryRel
      ? state.suppliers.find(
          (item) => item.id === primaryRel.supplierId && !item.sample,
        ) || null
      : null;
    const now = new Date();
    const id =
      "ORD-" +
      now.toISOString().slice(2, 10).replace(/-/g, "") +
      "-" +
      crypto.randomUUID().slice(0, 4).toUpperCase();
    const names =
      typeof NODE_NAMES !== "undefined"
        ? NODE_NAMES
        : ["询盘", "报价", "定金", "生产", "质检", "发货"];
    const order = {
      id,
      buyer: customer.name,
      customerId: customer.id,
      product: product.name,
      productId: product.id,
      supplier,
      supplierId: supplier?.id || null,
      quote: {
        price: unit ?? 0,
        qty,
        fx: state.quote?.fx ?? null,
        unit,
        margin: null,
      },
      nodes: names.map((name) => ({
        name,
        done: false,
        date: "",
        evidence: "",
      })),
      shipDate: form.deliveryDate || "",
      terms: String(form.terms || "").slice(0, 200),
      actual: null,
      sample: false,
      draft: true,
      provenance: "订单页手动创建，待核验",
      doc: {},
      inquiry: {
        text: "",
        buyer: customer.name,
        grade: null,
        channel: "手动创建",
      },
      risk: {},
    };
    state.orders.push(order);
    methods.linkCustomerProduct(customer.id, product.id);
    record("你（拍板）", "创建订单草稿：" + id, "订单");
    rerender();
    return id;
  },
  createProduct(input = {}) {
    const now = new Date().toISOString();
    const id = "prod-" + crypto.randomUUID().slice(0, 8);
    const cat = CATEGORIES.find((c) => c.id === input.categoryId);
    const name =
      String(input.name || cat?.name || "").trim() ||
      "新产品 " + ((state.uiV2.products?.length || 0) + 1);
    const product = {
      id,
      name: name.slice(0, 80),
      marketId: input.marketId || null,
      categoryId: input.categoryId || null,
      status: "active",
      source: String(input.source || "用户新建"),
      selection: input.selection || null,
      createdAt: now,
      updatedAt: now,
    };
    state.uiV2.products = [...(state.uiV2.products || []), product];
    state.uiV2.currentProductId = id;
    state.supplierId = "";
    if (product.marketId) state.marketId = product.marketId;
    if (product.categoryId) state.categoryId = product.categoryId;
    contextEpoch++;
    record("你（拍板）", "新建产品：" + product.name, "产品");
    rerender();
    return id;
  },
  selectProduct(productId) {
    if (!productId) {
      state.uiV2.currentProductId = null;
      state.supplierId = "";
      contextEpoch++;
      rerender();
      return null;
    }
    const p = (state.uiV2.products || []).find((x) => x.id === productId);
    if (!p) throw Error("产品不存在");
    if (state.uiV2.currentProductId !== productId) {
      state.uiV2.currentProductId = productId;
      if (p.marketId) state.marketId = p.marketId;
      if (p.categoryId) state.categoryId = p.categoryId;
      const primaryRel = (state.uiV2.productSuppliers || []).find(
        (r) => r.productId === productId && r.role === "primary",
      );
      const primary = primaryRel
        ? state.suppliers.find(
            (item) => item.id === primaryRel.supplierId && !item.sample,
          )
        : null;
      state.supplierId = primary?.id || "";
      contextEpoch++;
      rerender();
    }
    return productId;
  },
  linkSupplierProduct(supplierId, productId = state.uiV2.currentProductId, role = "candidate") {
    const sup = entity("supplier", supplierId);
    if (sup.sample) throw Error("示例供应商只读");
    if (!productId || !(state.uiV2.products || []).some((p) => p.id === productId))
      throw Error("请先选择有效产品");
    const now = new Date().toISOString();
    const rels = state.uiV2.productSuppliers || [];
    if (role === "primary") {
      rels.forEach((r) => {
        if (r.productId === productId && r.role === "primary") r.role = "candidate";
      });
    }
    const existing = rels.find(
      (r) => r.productId === productId && r.supplierId === supplierId,
    );
    if (existing) {
      existing.role = role;
      existing.updatedAt = now;
    } else {
      rels.push({ productId, supplierId, role, source: "用户关联", updatedAt: now });
    }
    state.uiV2.productSuppliers = rels;
    if (role === "primary" && productId === state.uiV2.currentProductId) {
      state.supplierId = supplierId;
    }
    rerender();
  },
  recordSupplierReply(payload = {}) {
    const productId = payload.productId || state.uiV2.currentProductId || null;
    const supplierId = String(payload.supplierId || "").trim();
    if (!productId || !supplierId) throw Error("缺少产品或供应商");
    const rel = (state.uiV2.productSuppliers || []).find(
      (item) => item.productId === productId && item.supplierId === supplierId,
    );
    if (!rel) throw Error("这家供应商还没有关联到当前产品");
    const supplier = state.suppliers.find((item) => item.id === supplierId);
    if (!supplier || supplier.sample) throw Error("示例或缺失供应商不能记录回信");
    const excerpt = String(payload.excerpt || "").trim().slice(0, 500);
    const source = String(payload.source || "").trim().slice(0, 200);
    if (!excerpt || !source) throw Error("回信原话和来源都必须填写");
    const decision = ["continue", "follow_up", "hold"].includes(payload.decision)
      ? payload.decision
      : "follow_up";
    const now = new Date().toISOString();
    const id = String(payload.submissionId || "reply-" + crypto.randomUUID());
    rel.replies = Array.isArray(rel.replies) ? rel.replies : [];
    if (rel.replies.some((item) => item.id === id)) return id;
    rel.replies.push({
      id,
      excerpt,
      source,
      receivedOn: String(payload.receivedOn || "").slice(0, 20),
      decision,
      nextQuestion: String(payload.nextQuestion || "").slice(0, 200),
      createdAt: now,
    });
    rel.updatedAt = now;
    record("你（拍板）", "记录供应商回信：" + (supplier.name || supplierId), "供应商");
    rerender();
    return id;
  },
  linkCustomerProduct(customerId, productId = state.uiV2.currentProductId) {
    const c = entity("customer", customerId);
    if (c.sample) throw Error("示例客户只读");
    if (!productId || !(state.uiV2.products || []).some((p) => p.id === productId))
      throw Error("请先选择有效产品");
    const rels = state.uiV2.productCustomers || [];
    if (!rels.some((r) => r.productId === productId && r.customerId === customerId)) {
      rels.push({
        productId,
        customerId,
        source: "用户关联",
        updatedAt: new Date().toISOString(),
      });
      state.uiV2.productCustomers = rels;
      rerender();
    }
  },
  linkOrderProduct(orderId, productId = state.uiV2.currentProductId) {
    const o = entity("order", orderId);
    if (o.sample) throw Error("示例订单只读");
    if (!productId || !(state.uiV2.products || []).some((p) => p.id === productId))
      throw Error("请先选择有效产品");
    o.productId = productId;
    rerender();
  },
  createSalesOrderDraft(draft = {}) {
    const qty = Number(draft.qty);
    if (!Number.isFinite(qty) || qty <= 0) throw Error("请输入有效的采购数量");
    let cid = draft.customerId;
    if (cid) {
      const existing = state.customers.find((c) => c.id === cid && !c.sample);
      if (!existing) throw Error("所选客户不存在或为只读示例");
    } else {
      const name = String(draft.customerName || "").trim();
      if (!name) throw Error("请填写或选择真实客户");
      const found = state.customers.find(
        (c) => !c.sample && customerKey(c.name) === customerKey(name),
      );
      if (found) {
        cid = found.id;
      } else {
        cid = "c-" + crypto.randomUUID().slice(0, 8);
        state.customers.push({
          id: cid,
          key: customerKey(name),
          name: name.slice(0, 80),
          country: "待核验",
          contact: "待补充",
          email: "",
          category: draft.productName || "",
          stage: "qualified",
          owner: "未分配",
          sample: false,
          inquiry: { text: String(draft.sourceText || "").slice(0, 500), buyer: name },
          quote_history: [],
          risk: {},
        });
      }
    }
    const pid = draft.productId || state.uiV2.currentProductId || null;
    if (pid && (state.uiV2.products || []).some((p) => p.id === pid)) {
      methods.linkCustomerProduct(cid, pid);
    }
    const prev = state.uiV2.quoteDrafts?.[cid] || {};
    state.uiV2.quoteDrafts = {
      ...state.uiV2.quoteDrafts,
      [cid]: {
        customerId: cid,
        productId: pid,
        cost: prev.cost || { purchase: null, domestic: null, freight: null, cert: null },
        quote: {
          ...(prev.quote || { fx: null, margin: null, approvedPrice: null }),
          qty,
        },
        deliveryDate: String(draft.deliveryDate || "").slice(0, 40),
        paymentTerms: String(draft.paymentTerms || "").slice(0, 120),
        source: String(draft.sourceText || "业务员对话整理，待核验").slice(0, 500),
        confirmedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    };
    state.approvals.quote = false;
    record("你（拍板）", "确认业务员订单草稿（未批准）", "报价");
    rerender();
    return { customerId: cid, productId: pid };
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
    const now = new Date().toISOString();
    const products = state.uiV2.products || [];
    let currentProd = products.find((p) => p.id === state.uiV2.currentProductId);
    if (!currentProd) {
      const existing = products.find(
        (p) => p.marketId === state.marketId && p.categoryId === id,
      );
      if (existing) {
        state.uiV2.currentProductId = existing.id;
      } else {
        const pid = products.length ? "prod-" + crypto.randomUUID().slice(0, 8) : "prod-primary";
        products.push({
          id: pid,
          name: c.name,
          marketId: state.marketId,
          categoryId: id,
          status: "active",
          source: "选品确认",
          createdAt: now,
          updatedAt: now,
        });
        state.uiV2.products = products;
        state.uiV2.currentProductId = pid;
      }
    } else {
      currentProd.marketId = state.marketId;
      currentProd.categoryId = id;
      currentProd.name = c.name;
      currentProd.updatedAt = now;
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
    if (
      state.uiV2.currentProductId &&
      (state.uiV2.products || []).some((p) => p.id === state.uiV2.currentProductId)
    ) {
      state.uiV2.productSuppliers = [
        ...(state.uiV2.productSuppliers || []),
        {
          productId: state.uiV2.currentProductId,
          supplierId: x.id,
          role: "candidate",
          source: "录入自动关联",
          updatedAt: new Date().toISOString(),
        },
      ];
    }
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
    if (
      state.uiV2.currentProductId &&
      (state.uiV2.products || []).some((p) => p.id === state.uiV2.currentProductId)
    ) {
      methods.linkSupplierProduct(id, state.uiV2.currentProductId, "primary");
    }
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
  applyAction(action) {
    if (!objectB(action)) throw Error("动作格式无效");
    const currentContextVersion =
      activeContext.type + ":" + (activeContext.id || "") + ":" + contextEpoch;
    if (
      action.contextVersion &&
      action.contextVersion !== currentContextVersion
    )
      throw Error("资料已更新，请重新生成建议后再确认");
    const type = String(action.type || "");
    const payload = objectB(action.payload) ? action.payload : {};
    const actionId = String(action.id || "");
    const applied = Array.isArray(state.uiV2.appliedActions)
      ? state.uiV2.appliedActions
      : [];
    if (actionId && applied.includes(actionId)) return { ok: true, duplicate: true };
    switch (type) {
      case "previewPatch":
        if (!applyAgentPatchB(payload, "", null))
          throw Error("没有可应用的变更");
        break;
      case "createCustomer": {
        if (!String(payload.name || "").trim()) throw Error("客户名称不能为空");
        methods.addCustomer({
          id: "c-" + crypto.randomUUID().slice(0, 8),
          name: payload.name,
          contact: payload.contact || "待补充",
          email: payload.email || "",
          country: payload.country || "待核验",
          category: payload.category || "",
          stage: payload.stage || "new",
          note: payload.note || "",
          followUpDate: payload.followUpDate || "",
          sample: false,
        });
        break;
      }
      case "updateCustomer":
        if (!payload.customerId) throw Error("缺少客户 ID");
        methods.updateCustomer(payload.customerId, payload);
        break;
      case "createSupplier":
        methods.addSupplier({
          name: payload.name,
          belt: payload.belt,
          source: payload.source,
          cert: payload.cert,
          price: payload.price,
          moq: payload.moq,
        });
        break;
      case "updateSupplier": {
        if (!payload.supplierId) throw Error("缺少供应商 ID");
        const supplier = state.suppliers.find(
          (item) => item.id === payload.supplierId,
        );
        if (!supplier) throw Error("供应商不存在");
        if (supplier.sample) throw Error("示例只读");
        for (const key of ["name", "belt", "source", "cert", "note"]) {
          if (typeof payload[key] === "string") supplier[key] = payload[key];
        }
        for (const key of ["price", "moq"]) {
          if (typeof payload[key] === "number") supplier[key] = payload[key];
        }
        record("你（拍板）", "更新供应商：" + supplier.name, "供应商");
        rerender();
        break;
      }
      case "createOrderDraft":
        methods.createSalesOrderDraft({
          customerId: payload.customerId,
          productId: payload.productId,
          qty: payload.quantity,
          deliveryDate: payload.deliveryDate,
          paymentTerms: payload.terms,
          sourceText: payload.sourceMessage || "业务员整理，待核验",
        });
        break;
      case "updateOrderDraft": {
        const order = state.orders.find(
          (item) => item.id === payload.orderId && !item.sample,
        );
        if (order) {
          if (!order.draft)
            throw Error("已批准订单不能由 AI 直接修改，请走变更确认");
          if (payload.buyer) order.buyer = String(payload.buyer);
          if (typeof payload.quantity === "number") {
            order.quote = { ...(order.quote || {}), qty: payload.quantity };
          }
          if (typeof payload.unitPrice === "number") {
            order.quote = {
              ...(order.quote || {}),
              unit: payload.unitPrice,
              price: payload.unitPrice,
            };
          }
          if (payload.deliveryDate) order.shipDate = payload.deliveryDate;
          if (payload.terms) order.terms = String(payload.terms);
          record("你（拍板）", "更新订单草稿：" + order.id, "订单");
          rerender();
          break;
        }
        const customerId = payload.customerId || payload.orderId;
        const draft = state.uiV2.quoteDrafts?.[customerId];
        if (!draft) throw Error("订单或报价草稿不存在，请重新打开目标对象");
        if (typeof payload.quantity === "number") {
          draft.quote = { ...(draft.quote || {}), qty: payload.quantity };
        }
        if (payload.deliveryDate) draft.deliveryDate = payload.deliveryDate;
        if (payload.terms) draft.paymentTerms = payload.terms;
        if (payload.unitPrice) {
          draft.quote = { ...(draft.quote || {}), approvedPrice: payload.unitPrice };
        }
        draft.updatedAt = new Date().toISOString();
        record("你（拍板）", "更新订单草稿", "报价");
        rerender();
        break;
      }
      case "advanceOrderNode": {
        const order = state.orders.find((item) => item.id === payload.orderId);
        if (!order) throw Error("订单不存在");
        const nodes = order.nodes || [];
        const next = nodes.find((item) => !item.done);
        if (!next) throw Error("订单全部节点已完成");
        const target = nodes.find(
          (item) => item.name === payload.node || item.id === payload.node,
        );
        if (!target) throw Error("订单节点不存在");
        if (target !== next)
          throw Error("只能推进下一节点：" + next.name + "；不能跳步");
        const evidence = String(payload.evidence || "").trim();
        if (/付款|定金|到账|水单|发货|提单/.test(next.name) && !evidence)
          throw Error("付款或发货节点必须由用户提供实际凭证");
        next.done = true;
        next.evidence = evidence || "用户确认";
        record("你（拍板）", "推进订单节点：" + next.name, "订单");
        rerender();
        break;
      }
      case "addChecklistItem": {
        const title = String(payload.title || "").trim();
        if (!title) throw Error("清单标题不能为空");
        const task = {
          id: "task-" + crypto.randomUUID().slice(0, 8),
          productId: payload.productId || state.uiV2.currentProductId || null,
          title: title.slice(0, 120),
          done: false,
          sourceActionId: actionId || null,
          createdAt: new Date().toISOString(),
        };
        state.uiV2.acquisitionTasks = [
          ...(state.uiV2.acquisitionTasks || []),
          task,
        ].slice(-100);
        rerender();
        break;
      }
      case "copyDraft":
        throw Error("copyDraft 由界面直接复制");
      default:
        throw Error("未知动作：" + type);
    }
    if (actionId) {
      state.uiV2.appliedActions = [...applied, actionId].slice(-100);
    }
    rerender();
    return { ok: true };
  },
  toggleAcquisitionTask(taskId) {
    const task = (state.uiV2.acquisitionTasks || []).find(
      (item) => item.id === taskId,
    );
    if (!task) throw Error("任务不存在");
    task.done = !task.done;
    task.updatedAt = new Date().toISOString();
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
    if (
      !["planner", "ops", "sales", "boss", "legal", "finance", "support"].includes(
        role,
      )
    )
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
    const activeProd = (state.uiV2.products || []).find(
      (p) => p.id === state.uiV2.currentProductId,
    );
    const ctxSummaryParts = [
      activeProd ? "product: " + activeProd.name : "",
      ...Object.entries(summaryFields).map(
        ([key, value]) => key + ": " + String(value),
      ),
    ].filter(Boolean);
    const ctx = {
      entityType: type,
      entityId: id || null,
      productId: activeProd?.id || state.uiV2.currentProductId || null,
      contextVersion: type + ":" + (id || "") + ":" + contextEpoch,
      summary: ctxSummaryParts.join(" · ").slice(0, 300),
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
    if (role === "planner") {
      const ranked = MARKETS.map((m) => ({
        id: m.id,
        name: m.name,
        ...explainMarket(m),
      }))
        .sort((a, b) => (b.total ?? -1) - (a.total ?? -1))
        .slice(0, 3);
      const curCat = state.categoryId
        ? CATEGORIES.find((c) => c.id === state.categoryId)
        : null;
      facts.selectionExplanation = {
        ruleVersion: "v3-market-1",
        currentProductId: activeProd?.id || null,
        topMarkets: ranked.map((m) => ({
          id: m.id,
          name: m.name,
          score: m.total,
          reason: m.reason,
          factors: m.factors
            .filter((f) => f.delta !== 0)
            .map((f) => f.label + (f.delta > 0 ? "+" : "") + f.delta),
        })),
        categoryHits: curCat
          ? evalCategory(curCat, state.profile, getMarket()).allHits.map(
              (h) => h.id + ":" + h.msg,
            )
          : [],
      };
    }
    if (role === "boss") {
      const threadSummaries = (state.rooms || [])
        .filter((r) => String(r.id || "").startsWith("v3:") && r.messages?.length)
        .slice(-4)
        .map((r) => {
          const last = r.messages.at(-1);
          return {
            thread: r.name,
            entityType: r.entityType || "global",
            entityId: r.entityId || "",
            snippet: String(last?.text || "").slice(0, 80),
            at: last?.at || "",
          };
        });
      facts.bossMemorySummary = {
        currentProduct: activeProd?.name || null,
        gaps: ready(),
        recentThreads: threadSummaries,
      };
    }
    if (["legal", "finance", "support"].includes(role)) {
      facts.memoryExcerpts = searchMemory(state, message, 8);
    }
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
            : "当前为离线规则。请查看总管提醒中的实际待办，点击后定位对象。";
    let result;
    const at = new Date().toISOString();
    try {
      const data = await jsonApiB(
        "/api/chat",
        {
          method: "POST",
          body: JSON.stringify({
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
                summary: String(m.text || "").slice(0, 160),
              })),
          }),
        },
        10000,
      );
      if (
        !objectB(data) ||
        typeof data.reply !== "string" ||
        !data.reply.trim() ||
        !["online", "offline"].includes(data.mode)
      ) {
        throw Object.assign(new Error("响应格式无效"), { code: "INVALID_RESPONSE" });
      }
      const citations = (Array.isArray(data.citations) ? data.citations : [])
        .filter((c) => objectB(c) && c.title && safeUrlB(c.url))
        .slice(0, 8);
      const warnings = (Array.isArray(data.warnings) ? data.warnings : [])
        .filter((w) => typeof w === "string")
        .slice(0, 5);
      result = {
        reply: data.mode === "online" ? data.reply : data.reply || fallback,
        state_patch: data.mode === "online" ? data.state_patch : {},
        citations,
        warnings,
        finish_step: Number.isInteger(data.finish_step) ? data.finish_step : null,
        mode: data.mode,
        reason:
          data.mode === "offline"
            ? data.mode_reason || warnings[0] || ""
            : "",
        actions: Array.isArray(data.actions) ? data.actions : [],
      };
    } catch (error) {
      const reason =
        error?.name === "AbortError"
          ? "请求超时（10 秒），请稍后重试。"
          : error?.status === 429
            ? "请求过于频繁（429），请稍后重试。"
            : error?.status === 422
              ? "请求资料未通过校验（422），请修正输入后重试。"
              : error?.status === 401 || error?.status === 403
                ? "身份无效或未登录（" + error.status + "），请重新登录。"
                : error?.status >= 500
                  ? "服务端异常（" + error.status + "），请稍后重试。"
                  : error?.code === "INVALID_RESPONSE"
                    ? "响应格式异常，请稍后重试。"
                    : "网络连接失败或服务未启动，请检查服务状态。";
      if (epoch === projectEpochB) {
        lastChatStatus = { mode: "error", at, reason, role };
        room.messages.push({
          actor: role,
          text: reason,
          mode: "error",
          at,
          reason,
          retryText: message,
        });
        rerender();
      }
      return {
        reply: reason,
        mode: "error",
        reason,
        citations: [],
      };
    }
    if (epoch !== projectEpochB)
      return {
        ...result,
        state_patch: {},
        reply: "项目已切换，此回复未应用。",
      };
    lastChatStatus = {
      mode: result.mode,
      at,
      reason: result.reason || "",
      role,
    };
    const stale =
      requests.get(roomId) !== request ||
      capturedContext !== contextEpoch ||
      fingerprint !==
        JSON.stringify([state.profile, state.marketId, state.categoryId]);
    let salesCandidate = undefined;
    const msgWarnings = stale ? ["上下文已变化，此建议未应用"] : [...(result.warnings || [])];
    const msgActions = [];
    if (!stale && role === "sales") {
      const dates = [...String(message || "").matchAll(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/g)].map(
        (m) => ({ m: Number(m[1]), d: Number(m[2]), raw: m[0] }),
      );
      const hasArrival = /到货|之前.{0,2}到|前.{0,2}到|交付|送达/.test(message);
      const dateConflict =
        dates.length >= 2 &&
        hasArrival &&
        (dates[0].m > dates[1].m || (dates[0].m === dates[1].m && dates[0].d > dates[1].d)) &&
        !/明年|次年|202\d/.test(message);
      const qtyMatch = String(message || "").match(/(\d+(?:\.\d+)?)\s*(?:件|个|套|条|pcs)/i);
      const buyerMatch = String(message || "").match(/客户\s*([A-Za-z0-9\u4e00-\u9fa5 _-]{2,30}?)(?:要|想|在|订|买|需要|询)/);
      if (dateConflict) {
        msgWarnings.push(
          "检测到日期冲突：下单/购买日期（" +
            dates[0].raw +
            "）晚于要求到货日期（" +
            dates[1].raw +
            "）。请先澄清正确年份或日期，澄清前不会保存确定日期或生成草稿。",
        );
      } else if (qtyMatch) {
        const qty = Math.round(Number(qtyMatch[1]));
        const matchedCustomer =
          type === "customer" && selected
            ? selected
            : buyerMatch
              ? state.customers.find(
                  (c) => !c.sample && customerKey(c.name) === customerKey(buyerMatch[1]),
                )
              : null;
        const customerName =
          matchedCustomer?.name || (buyerMatch ? buyerMatch[1].trim() : "");
        const prodName =
          activeProd?.name ||
          (state.categoryId
            ? CATEGORIES.find((c) => c.id === state.categoryId)?.name || ""
            : "");
        if (qty > 0 && (customerName || matchedCustomer)) {
          const prodSupCount = activeProd
            ? (state.uiV2.productSuppliers || []).filter(
                (r) => r.productId === activeProd.id,
              ).length
            : state.suppliers.filter((s) => !s.sample).length;
          salesCandidate = {
            id: "cand-" + crypto.randomUUID().slice(0, 8),
            customerId: matchedCustomer?.id || "",
            customerName,
            productId: activeProd?.id || null,
            productName: prodName || "待确认产品",
            qty,
            deliveryDate: dates.length ? dates[dates.length - 1].raw : "",
            paymentTerms: "",
            sourceText: String(message).slice(0, 300),
            gaps: [
              "单价与汇率未知（保存草稿不等于批准订单）",
              prodSupCount
                ? "当前产品有 " + prodSupCount + " 家候选供应商待选"
                : "当前产品尚无候选供应商",
            ],
            confirmed: false,
          };
          msgActions.push({
            type: "goPage",
            label: prodSupCount ? "选择/核验供应商" : "去供应商发现找厂",
            page: "suppliers",
          });
        }
      }
      if (type === "customer" && selected && !selected.sample) {
        msgActions.push({
          type: "openEntity",
          label: "打开客户详情",
          entityType: "customer",
          entityId: selected.id,
        });
      }
    }
    if (!stale && role === "planner" && activeProd) {
      msgActions.push({
        type: "focusRole",
        label: "转交业务员推进供应商与报价",
        role: "sales",
      });
    }
    if (!stale && role === "ops" && type === "customer" && selected && !selected.sample) {
      msgActions.push({
        type: "focusRole",
        label: "真实询盘转交业务员",
        role: "sales",
      });
    }
    const serverActions = (result.actions || [])
      .filter((action) => objectB(action) && action.id && action.label)
      .map((action) => ({
        ...action,
        entityType: action.target?.entityType,
        entityId: action.target?.entityId,
        disabled: stale,
      }));
    const mergedActions = [...serverActions, ...msgActions].filter(
      (action, index, list) =>
        list.findIndex(
          (other) =>
            other.type === action.type &&
            (other.entityId || other.label) ===
              (action.entityId || action.label),
        ) === index,
    );
    room.messages.push({
      actor: role,
      text: result.reply,
      mode: result.mode,
      at,
      reason: result.reason || undefined,
      candidate: salesCandidate,
      actions: mergedActions.length ? mergedActions.slice(0, 6) : undefined,
      citations: result.citations,
      warnings: msgWarnings,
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
  confirmSalesCandidate(roomId, candidateId, edited) {
    const room = state.rooms.find((r) => r.id === roomId);
    const msg = room?.messages?.find((m) => m.candidate?.id === candidateId);
    if (!msg?.candidate) throw Error("候选草稿不存在");
    if (msg.candidate.confirmed) {
      return {
        customerId: msg.candidate.customerId,
        productId: msg.candidate.productId,
        duplicate: true,
      };
    }
    const created = methods.createSalesOrderDraft({
      ...msg.candidate,
      ...edited,
    });
    msg.candidate.confirmed = true;
    msg.candidate.customerId = created.customerId;
    rerender();
    return created;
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
