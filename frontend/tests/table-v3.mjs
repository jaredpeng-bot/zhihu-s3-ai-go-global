import assert from "node:assert/strict";
import { writeFile, mkdir } from "node:fs/promises";
import { browser, pause } from "./browser-support.mjs";
const b = await browser(),
  errors = [];
let checks = 0;
const bridge =
  'document.getElementById("trade-engine").contentWindow.TradeBridge';
const out = new URL("../../docs/demo/v3/", import.meta.url);
await mkdir(out, { recursive: true });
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
  await p.send("Page.navigate", {
    url: process.env.BASE_URL || process.env.TEST_BASE_URL || "http://127.0.0.1:8771",
  });
  const ready = async () => {
    for (let i = 0; i < 120; i++) {
      await pause(100);
      if (
        await p.evaluate(
          `!!document.getElementById('trade-engine')?.contentWindow?.TradeBridge?.snapshot()?.ready`,
        )
      )
        return;
    }
    throw Error("boot timeout");
  };
  await ready();
  const invoke = (n, ...args) =>
    p.evaluate(
      `${bridge}.invoke(${JSON.stringify(n)},...${JSON.stringify(args)})`,
    );
  const click = async (selector) => {
    await p.evaluate(
      `document.querySelector(${JSON.stringify(selector)})?.click()`,
    );
    await pause(100);
  };
  const button = async (text) => {
    await p.evaluate(
      `(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)});if(!b)throw Error('missing '+${JSON.stringify(text)});if(b.getAttribute('aria-haspopup')==='menu')b.dispatchEvent(new PointerEvent('pointerdown',{button:0,bubbles:true,pointerType:'mouse'}));else b.click()})()`,
    );
    await pause(100);
  };
  const input = async (label, value) => {
    await p.evaluate(
      `(()=>{const el=document.querySelector(${JSON.stringify('[aria-label="' + label + '"]')});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`,
    );
    await pause(100);
  };
  await invoke("entryAnswer", "experienced");
  for (let i = 0; i < 13; i++)
    await invoke("addCustomer", {
      id: "fixture-" + i,
      name: i === 0 ? "Harbor Alpha" : "Fixture Trading " + i,
      country: i % 2 ? "美国" : "德国",
      contact: "Example Contact",
      email: "fixture" + i + "@example.com",
      stage: "new",
      sample: false,
    });
  await button("客户与发现");
  check(
    await p.evaluate(
      `document.querySelectorAll('.business-table tbody tr').length===10`,
    ),
    "paginated real customer table",
  );
  await input("搜索客户", "Harbor");
  check(
    await p.evaluate(
      `document.querySelectorAll('.business-table tbody tr').length===1`,
    ),
    "global customer search",
  );
  await click('[aria-label="保存当前视图"]');
  check(
    await p.evaluate(
      `${bridge}.snapshot().state.uiV2.savedViews[0].search==='Harbor'`,
    ),
    "saved table view persists",
  );
  await invoke("save");
  await p.send("Page.reload");
  await ready();
  await button("客户与发现");
  await button("自定义视图 1");
  check(
    await p.evaluate(
      `document.querySelector('[aria-label="搜索客户"]').value==='Harbor'`,
    ),
    "saved filters restore after refresh",
  );
  await input("搜索客户", "");
  await click('[aria-label="选择当前页客户"]');
  await button("标记跟进中");
  check(
    await p.evaluate(
      `${bridge}.snapshot().state.customers.filter(c=>c.stage==='contacted').length===10`,
    ),
    "bulk action changes only selected page records",
  );
  await button("显示列");
  check(
    await p.evaluate(`!!document.querySelector('[role="menuitemcheckbox"]')`),
    "customizable column controls",
  );
  await p.evaluate(
    `document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`,
  );
  await click('[aria-label="折叠侧栏"]');
  check(
    await p.evaluate(
      `document.querySelector('.workspace-shell').classList.contains('sidebar-collapsed')`,
    ),
    "sidebar collapses",
  );
  await click('[aria-label="展开侧栏"]');
  await p.evaluate(
    `document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}))`,
  );
  check(
    await p.evaluate(`!!document.querySelector('[cmdk-root]')`),
    "command palette opens by keyboard",
  );
  await p.evaluate(
    `(()=>{const item=[...document.querySelectorAll('[cmdk-item]')].find(x=>x.textContent.includes('Harbor Alpha'));if(!item)throw Error('customer command missing');item.click()})()`,
  );
  await pause(100);
  check(
    await p.evaluate(
      `!!document.querySelector('.entity-detail') && document.querySelector('.entity-detail').textContent.includes('Harbor Alpha')`,
    ),
    "command search shares the single customer detail entry",
  );
  await button("向 AI 团队询问此对象");
  check(
    await p.evaluate(
      `!document.querySelector('[role="dialog"]') && document.querySelector('.context-record').textContent.includes('Harbor Alpha') && document.querySelector('.ai-role-tabs .active').textContent.includes('业务员')`,
    ),
    "entity action selects contextual sales role and returns to assistant",
  );
  await button("设置");
  check(
    await p.evaluate(`!!document.querySelector('[aria-label="恢复项目码"]')`),
    "project resume remains in settings",
  );
  check(
    await p.evaluate(
      `!document.querySelector('.workspace-header').textContent.includes('项目码')`,
    ),
    "project credentials stay out of toolbar",
  );
  await button("事实库");
  check(
    await p.evaluate(
      `document.getElementById('trade-engine').classList.contains('engine-visible')`,
    ),
    "compatible facts form remains accessible",
  );
  check(
    await p.evaluate(
      `document.getElementById('trade-engine').contentWindow.document.getElementById('main').getBoundingClientRect().width>900`,
    ),
    "compatible form uses full detail width",
  );
  await click('[aria-label="关闭业务工作台"]');
  await button("数据分析");
  check(
    await p.evaluate(
      `document.querySelectorAll('.recharts-surface').length===2`,
    ),
    "existing analytics charts still render",
  );
  await p.send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await click('[aria-label="收起 AI 助手"]');
  await click('[aria-label="打开导航"]');
  check(
    await p.evaluate(
      `document.querySelector('.global-sidebar').classList.contains('mobile-open')`,
    ),
    "mobile navigation is reachable",
  );
  await click('[aria-label="关闭导航"]');
  check(
    await p.evaluate(`document.documentElement.scrollWidth<=innerWidth+1`),
    "mobile tables/charts keep scrolling within containers",
  );
  check(errors.length === 0, "no runtime errors: " + errors.join("; "));
  await writeFile(
    new URL("table-results.json", out),
    JSON.stringify({ checks, errors }, null, 2),
  );
  console.log(checks + " table/interaction checks passed");
} finally {
  await b.close();
}
