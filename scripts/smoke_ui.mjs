// 关键 UI 冒烟：在 CI 或本地启动后端后跑一条最小主链。
// 用法：TEST_BASE_URL=http://127.0.0.1:8770/ CHROME_PATH=google-chrome node scripts/smoke_ui.mjs
// 不替代 B 的完整浏览器回归，只保证 React 壳能挂载、导航和客户表能渲染、没有未捕获异常。
import assert from 'node:assert/strict';
import { browser, pause } from '../prototype/browser-utils.mjs';

const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:8770/';
const b = await browser();
let checks = 0;
const check = (value, message) => {
  assert.ok(value, message);
  checks += 1;
  console.log('PASS ' + message);
};

try {
  const errors = [];
  b.cdp.on((event) => {
    if (event.method === 'Runtime.exceptionThrown') {
      errors.push(event.params.exceptionDetails.exception?.description || event.params.exceptionDetails.text);
    }
  });

  const page = await b.page();
  await page.send('Page.navigate', { url: base });

  let ready = false;
  for (let i = 0; i < 120; i += 1) {
    await pause(100);
    try {
      if (await page.evaluate('!!document.getElementById("trade-engine")?.contentWindow?.TradeBridge')) {
        ready = true;
        break;
      }
    } catch (_) {
      // Navigation replaces the execution context; keep polling.
    }
  }
  check(ready, 'React workspace and TradeBridge mount');

  check(
    await page.evaluate('document.querySelectorAll(".nav-link").length >= 7'),
    'sidebar renders at least 7 navigation entries',
  );
  check(
    await page.evaluate('document.body.textContent.includes("新手起步")'),
    'onboarding entry is visible',
  );

  await page.evaluate(
    `Array.from(document.querySelectorAll('button')).find((button) => button.textContent.trim() === '客户管理')?.click()`,
  );
  await pause(400);
  check(
    await page.evaluate('!!document.querySelector(".business-table")'),
    'customer table renders',
  );

  // 打开一次报价工作台，确认旧引擎 iframe 能被唤起（不提交任何业务动作）。
  await page.evaluate(
    `Array.from(document.querySelectorAll('button')).find((button) => button.textContent.trim() === '报价与订单')?.click()`,
  );
  await pause(300);
  check(
    await page.evaluate('document.body.textContent.includes("报价")'),
    'orders page is reachable',
  );

  check(errors.length === 0, 'no uncaught page exceptions' + (errors.length ? ': ' + errors.join(' | ') : ''));

  console.log(`smoke passed: ${checks} checks`);
} finally {
  await b.close();
}
