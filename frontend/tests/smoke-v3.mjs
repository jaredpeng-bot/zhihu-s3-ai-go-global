// B-owned adapter for A's UI smoke job. No production endpoint is used.
import assert from "node:assert/strict";
import { browser, pause } from "./browser-support.mjs";
const base =
  process.env.TEST_BASE_URL || process.env.BASE_URL || "http://127.0.0.1:8771";
if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(base).hostname))
  throw Error("UI smoke requires a local acceptance server");
const b = await browser(),
  errors = [];
let checks = 0;
const check = (v, s) => {
  assert.ok(v, s);
  checks++;
  console.log("PASS " + s);
};
try {
  b.cdp.on((e) => {
    if (e.method === "Runtime.exceptionThrown")
      errors.push(e.params.exceptionDetails.text);
  });
  const page = await b.page();
  await page.send("Page.navigate", { url: base });
  const bridge =
    'document.getElementById("trade-engine").contentWindow.TradeBridge';
  let ready = false;
  for (let i = 0; i < 150; i++) {
    await pause(100);
    try {
      if (
        await page.evaluate(
          `!!document.getElementById('trade-engine')?.contentWindow?.TradeBridge?.snapshot()?.ready`,
        )
      ) {
        ready = true;
        break;
      }
    } catch {}
  }
  check(ready, "V3 shell and project are ready");
  check(
    await page.evaluate(
      `document.querySelectorAll('.global-sidebar nav button').length===7`,
    ),
    "seven primary navigation entries",
  );
  check(
    await page.evaluate(
      `document.body.textContent.includes('你是第一次做外贸吗')`,
    ),
    "lightweight first-use choice",
  );
  await page.evaluate(
    `${bridge}.invoke('entryAnswer','experienced');${bridge}.invoke('addCustomer',{id:'local-smoke-fixture',name:'UI smoke fixture',sample:false,stage:'new'})`,
  );
  await page.evaluate(
    `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='客户与发现').click()`,
  );
  await pause(150);
  check(
    await page.evaluate(`!!document.querySelector('.business-table')`),
    "real customer table is reachable",
  );
  await page.evaluate(`document.querySelector('.record-name').click()`);
  await pause(100);
  await page.evaluate(
    `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='创建报价').click()`,
  );
  await pause(100);
  check(
    await page.evaluate(
      `document.querySelector('.quote-buyer').textContent.includes('UI smoke fixture')`,
    ),
    "customer reaches its own quotation draft",
  );
  check(
    await page.evaluate(
      `document.querySelectorAll('.ai-role-tabs button').length===4`,
    ),
    "four AI roles are available",
  );
  check(errors.length === 0, "no uncaught UI exceptions");
  console.log(checks + " V3 smoke checks passed");
} finally {
  await b.close();
}
