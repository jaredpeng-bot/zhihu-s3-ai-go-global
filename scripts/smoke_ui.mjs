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

  // 全新项目会先出现“是否第一次做外贸”的入口闸门；等它渲染出来再跳过。
  const gateVisible = await waitFor('document.body.innerText.includes("你是第一次做外贸吗")', 40);
  if (gateVisible) {
    await page.evaluate(
      `Array.from(document.querySelectorAll('button')).find((item) => item.textContent.trim() === '已有经验 / 跳过')?.click()`,
    );
    await waitFor('!document.body.innerText.includes("你是第一次做外贸吗")', 40);
  }

  check(
    await page.evaluate('document.querySelectorAll(".nav-link").length >= 7'),
    'sidebar renders at least 7 navigation entries',
  );
  check(
    await page.evaluate(
      `['工作概览','客户与发现','供应商与发现','订单追踪'].every((label) =>
        Array.from(document.querySelectorAll('.nav-link')).some((link) => link.textContent.includes(label)))`,
    ),
    'V3 navigation labels are present',
  );

  const clickButton = async (label) => {
    await page.evaluate(
      `Array.from(document.querySelectorAll('button')).find((button) => button.textContent.trim() === ${JSON.stringify(label)})?.click()`,
    );
    await pause(250);
  };
  const clickNav = async (label) => {
    await page.evaluate(
      `(() => { const link = Array.from(document.querySelectorAll('.nav-link')).find((item) => item.textContent.trim() === ${JSON.stringify(label)}); if (!link) throw new Error('nav missing: ' + ${JSON.stringify(label)}); link.click(); })()`,
    );
    await pause(300);
  };
  async function waitFor(expression, attempts = 40) {
    for (let i = 0; i < attempts; i += 1) {
      try {
        if (await page.evaluate(expression)) return true;
      } catch (_) {
        // The render tree may change between polls.
      }
      await pause(100);
    }
    return false;
  }

  await clickNav('客户与发现');
  check(
    await waitFor('document.body.textContent.includes("运营教获客")'),
    'customer workspace opens with the acquisition tab',
  );

  await clickButton('客户管理');
  check(
    await waitFor('document.body.textContent.includes("只读示例")'),
    'customer workspace exposes the read-only sample toggle',
  );
  await clickButton('只读示例');
  check(
    await waitFor('document.body.textContent.includes("只读示例预览")'),
    'read-only sample customers open without writing',
  );
  check(
    await waitFor('document.querySelectorAll(".business-table tbody tr").length > 0'),
    'read-only sample customers render',
  );
  check(
    await waitFor(
      '["运营教获客","客户管理","询盘"].every((label) => document.body.textContent.includes(label))',
    ),
    'customer workspace keeps exactly three tabs',
  );

  await clickNav('供应商与发现');
  check(
    await waitFor(
      '["发现与比选","供应商管理"].every((label) => document.body.textContent.includes(label))',
    ),
    'supplier workspace keeps discovery and management tabs',
  );
  check(
    await waitFor('!document.body.textContent.includes("样品与核验")'),
    'supplier workspace drops the samples tab',
  );
  check(
    await waitFor('!document.body.textContent.includes("添加供应商")'),
    'supplier discovery does not offer creation',
  );
  await clickButton('供应商管理');
  check(
    await waitFor('document.body.textContent.includes("添加供应商")'),
    'supplier management offers creation',
  );

  await clickNav('市场与选品');
  check(
    await waitFor('document.body.textContent.includes("PRODUCT WORKSPACE")'),
    'product workspace renders',
  );
  check(
    await waitFor(
      'document.body.textContent.includes("待确认市场与品类后自动生成产品")',
    ),
    'product workspace shows the empty state before confirmation',
  );

  await clickNav('订单追踪');
  check(
    await waitFor('!!document.querySelector(\'select[aria-label="报价客户"]\')'),
    'order workspace shows the quote customer selector',
  );

  check(errors.length === 0, 'no uncaught page exceptions' + (errors.length ? ': ' + errors.join(' | ') : ''));

  console.log(`smoke passed: ${checks} checks`);
} finally {
  await b.close();
}
