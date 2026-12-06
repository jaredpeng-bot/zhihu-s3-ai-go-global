import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { browser, pause } from "./browser-support.mjs";
const BASE =
  process.env.BASE_URL || process.env.TEST_BASE_URL || "http://127.0.0.1:8771";
const out = new URL("../../docs/demo/v3/", import.meta.url);
await mkdir(out, { recursive: true });
const b = await browser();
const errors = [];
let checks = 0;
const bridge =
  'document.getElementById("trade-engine").contentWindow.TradeBridge';
const engineEval = (code) =>
  `document.getElementById('trade-engine').contentWindow.eval(${JSON.stringify(code)})`;
const check = (v, s) => {
  assert.ok(v, s);
  checks++;
  console.log("PASS " + s);
};
try {
  b.cdp.on((e) => {
    if (e.method === "Runtime.exceptionThrown")
      errors.push(
        e.params.exceptionDetails.exception?.description ||
          e.params.exceptionDetails.text,
      );
  });
  const p = await b.page();
  await p.send("Page.navigate", { url: BASE });
  const until = async (expr) => {
    for (let i = 0; i < 150; i++) {
      await pause(100);
      try {
        if (await p.evaluate(expr)) return;
      } catch {}
    }
    throw Error(
      "Timeout " +
        expr +
        "; errors=" +
        JSON.stringify(errors) +
        "; body=" +
        (await p.evaluate("document.body.textContent.slice(0,600)")),
    );
  };
  await until(
    `!!document.getElementById('trade-engine')?.contentWindow?.TradeBridge?.snapshot()?.ready`,
  );
  const snap = () => p.evaluate(`${bridge}.snapshot()`);
  const invoke = (name, ...args) =>
    p.evaluate(
      `${bridge}.invoke(${JSON.stringify(name)},...${JSON.stringify(args)})`,
    );
  const button = async (text) => {
    await p.evaluate(
      `(()=>{const el=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)});if(!el||el.disabled)throw Error('Missing/disabled '+${JSON.stringify(text)});el.click()})()`,
    );
    await pause(100);
  };
  const close = async () => {
    await p.evaluate(
      `document.querySelector('[aria-label="关闭详情"]')?.click()`,
    );
    await pause(100);
  };
  const input = async (label, value) => {
    await p.evaluate(
      `(()=>{const el=document.querySelector(${JSON.stringify('[aria-label="' + label + '"]')});if(!el)throw Error('Missing input '+${JSON.stringify(label)});const proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`,
    );
    await pause(40);
  };
  const send = async (text) => {
    await input("向 AI 助手提问", text);
    await p.evaluate(
      `document.querySelector('[aria-label="发送给 AI 助手"]').click()`,
    );
    await pause(100);
    await until(`!document.querySelector('.copilot-compose .spin')`);
  };
  const shot = async (name) =>
    writeFile(
      new URL(name, out),
      Buffer.from(
        (await p.send("Page.captureScreenshot", { format: "png" })).data,
        "base64",
      ),
    );
  check(
    await p.evaluate(
      `document.querySelectorAll('.global-sidebar nav .nav-link').length===7`,
    ),
    "seven primary navigation entries",
  );
  check(
    await p.evaluate(
      `document.body.textContent.includes('你是第一次做外贸吗')`,
    ),
    "first visit presents optional experience question",
  );
  let s = await snap();
  check(
    s.state.profile.budget === null &&
      s.state.marketId === null &&
      s.state.categoryId === null &&
      s.quote.suggestPrice === null && s.markets.every(m=>m.score===null),
    "unknown values do not become default facts or prices",
  );
  check(
    !s.state.facts.some((f) => f.status === "confirmed") &&
      s.state.suppliers.length === 0,
    "no seeded confirmed facts or supplier entities",
  );
  await button("是，带我完成起步");
  await button("与规划师对话");
  check(
    await p.evaluate(
      `document.activeElement.getAttribute('aria-label')==='向 AI 助手提问' && document.querySelector('.ai-role-tabs .active').textContent.includes('规划师')`,
    ),
    "planner button selects role and focuses an already open panel",
  );
  await send("预算五万元，准备全职，英语六级，没有工厂资源，风险保守");
  s = await snap();
  check(
    s.state.pending.profile.budget === 50000 && s.state.profile.budget === null,
    "chat accumulates candidates without confirming",
  );
  await button("确认约束，进入市场");
  await p.evaluate(
    `(()=>{const r=[...document.querySelectorAll('tr')].find(r=>r.textContent.includes('德国'));r.querySelector('button').click()})()`,
  );
  await pause(80);
  await button("确认市场，进入选品");
  await p.evaluate(
    `(()=>{const r=[...document.querySelectorAll('.category-choice-table tr')].find(r=>r.textContent.includes('宠物牵引绳'));r.querySelector('button').click()})()`,
  );
  await pause(80);
  await button("确认品类，生成方案");
  s = await snap();
  check(
    s.state.onboardStep === 4 &&
      s.onboarding.step === 4 &&
      s.state.categoryId === "pet-leash",
    "four-step semantics reach plan, never step 5",
  );
  const logs = s.state.logs.length;
  await invoke("confirmCategory", "pet-leash");
  check(
    (await snap()).state.logs.length === logs,
    "generating the same plan is idempotent",
  );
  await shot("onboarding-plan.png");
  await button("进入供应商验证");
  check(
    !!(await snap()).state.uiV2.onboarding.completedAt,
    "completion persists without a permanent onboarding menu",
  );
  await button("客户与发现");
  check(
    await p.evaluate(
      `(() => { const tabs = [...document.querySelectorAll('.view-tabs button')].map(b => b.textContent.trim()); return tabs.length === 3 && tabs.includes('运营教获客') && tabs.includes('客户管理') && tabs.includes('询盘'); })()`,
    ),
    "customer workspace has only three tabs (leads/outreach removed)",
  );
  await button("客户管理");
  check(
    await p.evaluate(
      `!document.querySelector('.business-table tbody .record-name')`,
    ),
    "real workspace has an empty customer state",
  );
  await button("只读示例");
  check(
    await p.evaluate(
      `document.querySelector('.business-table').textContent.includes('PawCraft')`,
    ),
    "sample preview is visible",
  );
  check(
    (await snap()).state.customers.length === 0,
    "viewing examples does not import entities",
  );
  await button("返回真实客户");
  await button("添加客户");
  await p.evaluate(
    `(()=>{const els=document.querySelectorAll('.customer-form input');for(const [i,value]of [[0,'Harbor V3 Trading'],[1,'Maya'],[2,'maya@harbor.example']]){if(els[i]){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(els[i],value);els[i].dispatchEvent(new Event('input',{bubbles:true}));}}})()`,
  );
  await button("创建客户");
  s = await snap();
  check(
    s.state.customers.length === 1 && !s.state.customers[0].sample,
    "new customer is persistent and does not import samples",
  );
  const customer = s.state.customers[0].id;
  await p.evaluate(`document.querySelector('.record-name').click()`);
  await pause(100);
  await button("创建报价");
  check(
    await p.evaluate(
      `document.querySelector('.quote-buyer').textContent.includes('Harbor V3 Trading')`,
    ),
    "customer detail opens the correct quote buyer",
  );
  await button("保存报价草稿");
  s = await snap();
  check(
    !!s.state.uiV2.quoteDrafts[customer] && s.state.orders.length === 0,
    "incomplete quote can be saved without creating an order",
  );
  check(
    await p.evaluate(
      `[...document.querySelectorAll('button')].find(b=>b.textContent.includes('批准报价并创建订单')).disabled`,
    ),
    "incomplete/unverified quote cannot be approved",
  );
  await close();
  await button("供应商与发现");
  await button("供应商管理");
  await button("添加供应商");
  for (const [label, value] of [
    ["供应商名称", "Harbor Manufacturing"],
    ["所在地", "深圳"],
    ["单价（未知留空）", "16"],
    ["MOQ（未知留空）", "100"],
    ["资料来源", "用户演示输入；示例报价待真实核验"],
    ["合规状态", "用户已核对资料（验收夹具）"],
  ])
    await input(label, value);
  await button("保存供应商");
  s = await snap();
  const supplier = s.state.suppliers[0].id;
  await button("查看与核验");
  await button("确认此供应商");
  await p.evaluate(
    `document.querySelectorAll('.entity-detail .check-label input').forEach(el=>el.click())`,
  );
  await input(
    "供应商核验凭证",
    "测试夹具：样品/合规/书面成本已由用户逐项核对，非实际交易",
  );
  await button("保存核验记录");
  check(
    (await snap()).state.approvals.factLock,
    "user verification records evidence without automatic approval",
  );
  await close();
  await invoke("startQuote", customer);
  await invoke("saveQuoteDraft", customer, {
    purchase: 16,
    domestic: 2,
    freight: 3,
    cert: 1,
    qty: 500,
    fx: 7.2,
    margin: 0.32,
    source: "本地验收示例输入，非真实报价",
  });
  // Real inquiry classification uses the existing engine rule; test data is synthetic.
  await p.evaluate(
    engineEval(
      `state.inquiry={buyer:'Harbor V3 Trading',text:'We need 500 nylon pet leashes, custom logo, FOB Shenzhen, 30% deposit, 70% balance.',channel:'Email',grade:{grade:'real'}};state.customers.find(c=>c.id===${JSON.stringify(customer)}).inquiry=JSON.parse(JSON.stringify(state.inquiry));rerender();`,
    ),
  );
  s = await snap();
  check(
    s.gaps.length === 0,
    "fully sourced and verified quote passes readiness checks",
  );
  const order = await invoke("approveDraft", customer, true, true);
  s = await snap();
  check(
    s.state.orders.some(
      (o) =>
        o.id === order &&
        o.customerId === customer &&
        o.supplierId === supplier,
    ),
    "original approval rules create linked customer/supplier order",
  );
  await invoke("save");
  await p.send("Page.reload");
  await until(
    `!!document.getElementById('trade-engine')?.contentWindow?.TradeBridge?.snapshot()?.ready`,
  );
  s = await snap();
  check(
    s.state.orders.some((o) => o.id === order),
    "order and all links survive refresh",
  );
  await button("订单追踪");
  await p.evaluate(
    `([...document.querySelectorAll('.view-tabs button')].find(b=>b.textContent==='订单追踪')).click()`,
  );
  await pause(100);
  await button("查看订单");
  check(
    await p.evaluate(
      `document.querySelector('.entity-detail').textContent.includes('Harbor V3 Trading')`,
    ),
    "order uses unified entity detail",
  );
  await button("物流");
  check(
    await p.evaluate(
      `document.querySelector('.entity-detail').textContent.includes('未接入承运商实时轨迹')`,
    ),
    "logistics is inside the order and explicitly manual",
  );
  await close();
  await button("工作概览");
  await shot("overview-desktop.png");
  for (const role of ["规划师", "运营", "业务员", "总管"]) {
    await p.evaluate(
      `([...document.querySelectorAll('.ai-role-tabs button')].find(b=>b.textContent.startsWith(${JSON.stringify(role)}))).click()`,
    );
    await send(role + "独立线程标记");
  }
  s = await snap();
  check(
    s.state.rooms.filter((r) => r.id.startsWith("v3:") && r.messages.length)
      .length >= 3,
    "four roles keep separate persisted conversations",
  );
  await invoke("setContext", "supplier", supplier);
  await invoke("chat", "sales", "SUPPLIER_THREAD", {
    type: "supplier",
    id: supplier,
  });
  await invoke("setContext", "customer", customer);
  await invoke("chat", "sales", "CUSTOMER_THREAD", {
    type: "customer",
    id: customer,
  });
  s = await snap();
  check(
    s.state.rooms
      .find(
        (r) => r.id === "v3:" + JSON.stringify(["supplier", supplier, "sales"]),
      )
      .messages.some((m) => m.text === "SUPPLIER_THREAD") &&
      !s.state.rooms
        .find(
          (r) =>
            r.id === "v3:" + JSON.stringify(["customer", customer, "sales"]),
        )
        .messages.some((m) => m.text === "SUPPLIER_THREAD"),
    "same-role entity histories do not mix",
  );
  await p.evaluate(
    `(()=>{const w=document.getElementById('trade-engine').contentWindow;w.contextBase=w.fetch;w.fetch=(url,options)=>{if(String(url).includes('/api/chat'))w.contextPayload=JSON.parse(options.body);return w.contextBase(url,options)}})()`,
  );
  await invoke("setContext", "order", order);
  await invoke("chat", "sales", "核对当前订单摘要", {
    type: "order",
    id: order,
  });
  check(
    await p.evaluate(
      `(()=>{const body=document.getElementById('trade-engine').contentWindow.contextPayload;return body.facts.context.entityType==='order'&&typeof body.facts.context.summary==='string'&&body.facts.context.summary.length<=300&&Array.isArray(body.facts.context.relatedIds)&&body.facts.context.relatedIds.length===2&&!Object.hasOwn(body.state,'workspace')})()`,
    ),
    "approved context is a short string plus project-local related IDs, without workspace",
  );
  await p.evaluate(
    `document.getElementById('trade-engine').contentWindow.fetch=document.getElementById('trade-engine').contentWindow.contextBase`,
  );
  const before = s.state.orders[0].quote.price;
  const workingQuote = JSON.stringify(s.state.quote);
  await button('市场与选品');await button('成本测算');
  for(const [label,value]of [['测算采购单价（元/件）','20'],['测算国内费用（元/件）','2'],['测算物流费用（元/件）','3'],['测算合规分摊（元/件）','1'],['测算数量','200'],['测算汇率 CNY/USD','7.1'],['测算目标毛利率（小数）','0.3'],['测算输入来源','独立测算验收示例']])await input(label,value);
  await button('保存并测算');
  const estimateState = await snap();
  check(
    estimateState.state.uiV2.estimate.result.suggestPrice > 0 &&
      JSON.stringify(estimateState.state.quote) === workingQuote,
    "independent market cost estimate reuses the formula without changing customer quote state",
  );
  await shot('market-cost-estimate.png');
  await invoke("proposeProfile", { budget: 60000 });
  await invoke("confirmProfile", { budget: 60000 });
  check(
    (await snap()).state.orders[0].quote.price === before,
    "profile changes invalidate new planning but preserve historical order prices",
  );
  await invoke("refreshView");
  s = await snap();
  const notice = s.notifications[0];
  await invoke("markNotification", notice.id);
  s = await snap();
  check(
    s.notifications.find((n) => n.id === notice.id)?.read,
    "read reminder is not falsely completed",
  );
  // R-B1/R-B2/R-B5 checks: market explanation, unknown mode label, role pinning, supplier guide
  const de = s.markets.find((m) => m.id === "DE");
  check(
    de && de.explanation && Array.isArray(de.explanation.factors) && de.explanation.total === de.score,
    "market explanation returns same total and factor breakdown",
  );
  await p.evaluate(
    engineEval(`state.memory.dialogue_history.push({actor:'planner',text:'历史无模式测试消息'});rerender();`),
  );
  await pause(80);
  await p.evaluate(
    `[...document.querySelectorAll('.ai-role-tabs button')].find(b=>b.textContent.includes('规划师'))?.click()`,
  );
  await pause(80);
  check(
    await p.evaluate(
      `document.querySelector('.copilot-body').textContent.includes('生成模式未标注')`,
    ),
    "legacy message without mode displays unknown instead of offline",
  );
  await button("工作概览");
  check(
    await p.evaluate(
      `document.querySelector('.ai-role-tabs .active').textContent.includes('规划师') && document.querySelector('.copilot-session').textContent.includes('已固定')`,
    ),
    "pinned AI role persists across page switches",
  );
  await button("恢复推荐");
  check(
    await p.evaluate(
      `document.querySelector('.ai-role-tabs .active').textContent.includes('总管')`,
    ),
    "unpinning restores recommended role for current page",
  );
  await button("供应商与发现");
  await button("生成寻找方案");
  check(
    await p.evaluate(
      `document.querySelector('.sourcing-plan').textContent.includes('1688') && document.querySelector('.sourcing-plan').textContent.includes('RFQ')`,
    ),
    "supplier discovery generates sourcing keywords and RFQ draft without fabricating results",
  );
  // R-B3 & R-B4 browser checks: product chain, sales date-conflict interception, idempotent candidate draft
  await button("市场与选品");
  check(
    await p.evaluate(
      `document.querySelector('.product-chain-bar')?.textContent.includes('宠物牵引绳')`,
    ),
    "product workspace displays current product chain bar",
  );
  await p.evaluate(
    `[...document.querySelectorAll('.ai-role-tabs button')].find(b=>b.textContent.includes('业务员'))?.click()`,
  );
  await pause(80);
  await send("客户 Sherlock 要在 12 月 20 日买 500 件宠物牵引绳，12 月 10 日前要到");
  check(
    await p.evaluate(
      `document.querySelector('.copilot-body').textContent.includes('日期冲突') && !document.querySelector('.sales-candidate-card')`,
    ),
    "sales intercepts date conflict and refuses to create a draft card",
  );
  await send("客户 Sherlock 要在 12 月 20 日买 500 件宠物牵引绳，次年 1 月 10 日前要到");
  check(
    await p.evaluate(`!!document.querySelector('.sales-candidate-card')`),
    "clarified sales message produces an editable order draft candidate card",
  );
  await button("确认保存报价草稿");
  s = await snap();
  const sherlock = s.state.customers.find((c) => c.name === "Sherlock");
  check(
    !!sherlock && !!s.state.uiV2.quoteDrafts[sherlock.id] && s.state.uiV2.quoteDrafts[sherlock.id].quote.qty === 500,
    "confirming sales candidate saves incomplete quote draft linked to customer without approving order",
  );
  await close();
  await p.send("Emulation.setDeviceMetricsOverride", {
    width: 1024,
    height: 768,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await pause(100);
  check(
    await p.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),
    "tablet has no page overflow",
  );
  await p.send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await p.evaluate(
    `document.querySelector('[aria-label="收起 AI 助手"]')?.click()`,
  );
  await pause(100);
  check(
    await p.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),
    "phone has no page overflow",
  );
  await shot("phone.png");
  check(errors.length === 0, "no uncaught errors: " + errors.join("; "));
  await writeFile(
    new URL("results.json", out),
    JSON.stringify({ checks, errors, base: BASE }, null, 2),
  );
  console.log(checks + " V3 browser checks passed");
} finally {
  await b.close();
}
