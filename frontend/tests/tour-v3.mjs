import assert from "node:assert/strict";
import { browser, pause } from "./browser-support.mjs";
const b = await browser();
let checks = 0;
const check = (value, message) => {
  assert.ok(value, message);
  checks += 1;
  console.log("PASS " + message);
};
try {
  const p = await b.page();
  await p.send("Page.navigate", {
    url: process.env.BASE_URL || process.env.TEST_BASE_URL || "http://127.0.0.1:8771",
  });
  for (let i = 0; i < 120; i++) {
    await pause(100);
    if (
      await p.evaluate(
        `!!document.getElementById('trade-engine')?.contentWindow?.TradeBridge`,
      )
    )
      break;
  }
  const wait = async (expr) => {
    for (let i = 0; i < 60; i++) {
      if (await p.evaluate(expr)) return true;
      await pause(100);
    }
    return false;
  };
  await wait(`document.body.innerText.includes('你是第一次做外贸吗')`);
  await p.evaluate(
    `Array.from(document.querySelectorAll('button')).find((b)=>b.textContent.trim()==='是，带我完成起步')?.click()`,
  );
  check(await wait(`!!document.querySelector('.tour-card')`), "tour opens on first entry");
  const title = await p.evaluate(
    `document.querySelector('.tour-card h3')?.textContent`,
  );
  check(title === "花一分钟认识知海", "tour starts at step 1");
  for (let i = 1; i <= 9; i += 1) {
    check(
      await p.evaluate(
        `document.querySelector('.tour-card .tiny-label')?.textContent === '${i} / 9'`,
      ),
      "tour shows step " + i + "/9",
    );
    if (i < 9) {
      await p.evaluate(
        `Array.from(document.querySelectorAll('.tour-card button')).find((b)=>b.textContent.trim()==='下一步')?.click()`,
      );
      await pause(150);
    }
  }
  check(
    await p.evaluate(
      `Array.from(document.querySelectorAll('.tour-card button')).some((b)=>b.textContent.trim()==='进入新手起步')`,
    ),
    "last step offers entering onboarding",
  );
  await p.evaluate(
    `Array.from(document.querySelectorAll('.tour-card button')).find((b)=>b.textContent.trim()==='进入新手起步')?.click()`,
  );
  await pause(250);
  check(
    await p.evaluate(
      `!document.querySelector('.tour-card') && !document.querySelector('.tour-blocker')`,
    ),
    "finishing tour removes overlay",
  );
  check(
    await p.evaluate(
      `document.querySelector('.onboarding-progress button.active')?.textContent.includes('确认约束')`,
    ),
    "tour lands on onboarding step 1 without confirming data",
  );
  await p.evaluate(
    `Array.from(document.querySelectorAll('.nav-link')).find((b)=>b.textContent.trim()==='设置')?.click()`,
  );
  await pause(250);
  await p.evaluate(
    `Array.from(document.querySelectorAll('button')).find((b)=>b.textContent.trim()==='重看新手指引')?.click()`,
  );
  check(
    await wait(`!!document.querySelector('.tour-card')`),
    "tour can be reopened from settings",
  );
  await p.send("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: "Escape",
    code: "Escape",
    windowsVirtualKeyCode: 27,
  });
  await pause(200);
  check(
    await p.evaluate(`!document.querySelector('.tour-card')`),
    "Escape closes replayed tour",
  );
  console.log(`tour checks passed: ${checks}`);
} finally {
  await b.close();
}
