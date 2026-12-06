import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { browser, pause } from "./browser-support.mjs";
const BASE =
  process.env.BASE_URL || process.env.TEST_BASE_URL || "http://127.0.0.1:8771";
const out = new URL("../../docs/demo/v3/", import.meta.url);
await mkdir(out, { recursive: true });
const b = await browser(),
  errors = [];
let checks = 0;
const bridge =
    'document.getElementById("trade-engine").contentWindow.TradeBridge',
  w = 'document.getElementById("trade-engine").contentWindow';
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
  const writes = [];
  b.cdp.on((event) => {
    if (
      event.method === "Network.requestWillBeSent" &&
      event.sessionId === p.session
    ) {
      const r = event.params.request;
      if (r.method === "PUT" || r.method === "POST") {
        let data = {};
        try {
          data = JSON.parse(r.postData || "{}");
        } catch {}
        writes.push({
          method: r.method,
          route: new URL(r.url).pathname.replace(
            /projects\/[^/]+$/,
            "projects/:id",
          ),
          action: data.action,
          base: data.base_version,
          messages: data.state?.workspace?.memory?.dialogue_history?.length,
          logs: data.state?.workspace?.logs?.length,
          orders: data.state?.workspace?.orders?.length,
        });
      }
    }
  });
  await p.send("Network.enable");
  await p.send("Page.navigate", { url: BASE });
  async function ready(page = p) {
    for (let i = 0; i < 150; i++) {
      await pause(100);
      try {
        if (
          await page.evaluate(
            `!!document.getElementById('trade-engine')?.contentWindow?.TradeBridge?.snapshot()?.ready`,
          )
        )
          return;
      } catch {}
    }
    throw Error("not ready " + errors.join(";"));
  }
  await ready();
  const invoke = (name, ...args) =>
    p.evaluate(
      `${bridge}.invoke(${JSON.stringify(name)},...${JSON.stringify(args)})`,
    );
  const snapshot = () => p.evaluate(`${bridge}.snapshot()`);
  await invoke("entryAnswer", "experienced");
  await invoke("save");
  await p.evaluate(
    `${w}.saveBase=${w}.fetch;${w}.delayFirstSave=true;${w}.fetch=async(url,options)=>{if(options?.method==='PUT'&&${w}.delayFirstSave){${w}.delayFirstSave=false;await new Promise(r=>setTimeout(r,350));}return ${w}.saveBase(url,options)}`,
  );
  await invoke("proposeProfile", { budget: 10000 });
  await p.evaluate(`window.manualSave=${bridge}.invoke('save');void 0`);
  await pause(100);
  await invoke("proposeProfile", { budget: 20000 });
  await p.evaluate("window.manualSave");
  check(
    await p.evaluate(
      `fetch('/api/projects/current').then(r=>r.json()).then(p=>p.state.workspace.pending.profile.budget===20000)`,
    ),
    "manual save settles edits made during an earlier in-flight PUT",
  );
  await p.evaluate(`${w}.fetch=${w}.saveBase`);
  await invoke("dismissChoices");
  // Explicit synthetic fixtures; never touch real browser sessions or projects.
  await p.evaluate(
    `${w}.eval(${JSON.stringify(`state.memory.dialogue_history=Array.from({length:6},(_,i)=>({actor:i%2?'planner':'user',text:'OAuth history '+i}));state.logs=Array.from({length:6},(_,i)=>({actor:'测试用户',action:'OAuth log '+i,time:'10:00',date:'2026-12-06'}));state.orders=[sampleOrder(state)];state.ideas={raw:['想法1','想法2','想法3','想法4'].join(String.fromCharCode(10)),tags:[]};rerender();`)})`,
  );
  await invoke("save");
  const original = await p.evaluate(
    `fetch('/api/projects/current').then(r=>r.json())`,
  );
  // Delay project hydration but expose pending OAuth early to the parent. The
  // mock confirms identity only; C owns real provider/endpoint acceptance.
  await p.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(()=>{if(window===window.top){window.oauthPendingMock=true;window.puts=0;}const base=window.fetch.bind(window);window.fetch=async(url,options={})=>{const path=String(url);if(path.includes('/api/auth/me'))return new Response(JSON.stringify({oauth_enabled:true,user:null,pending:window.top.oauthPendingMock?{name:'验收账号'}:null}),{headers:{'Content-Type':'application/json'}});if(path.includes('/api/auth/zhihu/confirm')){window.top.oauthPendingMock=false;const action=JSON.parse(options.body||'{}').action;if(action==='cancel')return new Response(JSON.stringify({user:null,project:null}),{headers:{'Content-Type':'application/json'}});const project=action==='load_existing'?await(await base('/api/projects/resume',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:window.top.loadExistingCodeMock})})).json():await(await base('/api/projects/current')).json();return new Response(JSON.stringify({user:{name:'验收账号'},project}),{headers:{'Content-Type':'application/json'}});}if(options.method==='PUT')window.top.puts++;if(path.includes('/api/projects/current'))await new Promise(r=>setTimeout(r,700));return base(url,options);};})();`,
  });
  await p.send("Page.reload");
  await pause(250);
  check(
    await p.evaluate(
      `window.puts===0 && !document.querySelector('[role="dialog"] button:not(:disabled)')`,
    ),
    "early OAuth response cannot confirm or upload before hydration",
  );
  await ready();
  let s = await snapshot();
  check(
    s.authPending &&
      s.state.memory.dialogue_history.length === 6 &&
      s.state.logs.length === 6 &&
      s.state.ideas.raw.includes("想法4"),
    "pending OAuth preserves hydrated history/logs/ideas",
  );
  await invoke("flushLifecycle");
  await pause(100);
  check(
    await p.evaluate("window.puts===0"),
    "pending OAuth pauses debounce and pagehide remote writes",
  );
  await invoke("confirmAuth", "link_current");
  const after = await p.evaluate(
    `fetch('/api/projects/current').then(r=>r.json())`,
  );
  function changedPaths(a, b, path = "state") {
    if (a === b) return [];
    if (a && b && typeof a === "object" && typeof b === "object")
      return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) =>
        changedPaths(a[k], b[k], path + "." + k),
      );
    return [path];
  }
  const differences = changedPaths(original.state, after.state);
  if (differences.length) {
    console.log("Changed fixture paths: " + JSON.stringify(differences));
    console.log("Fixture write trace: " + JSON.stringify(writes));
    console.log("Mock PUT count: " + (await p.evaluate("window.puts")));
  }
  check(
    differences.length === 0,
    "identity-only mock binding leaves complete server state unchanged",
  );
  check(
    await p.evaluate("window.puts===0"),
    "clean binding does not upload a replacement snapshot",
  );
  // Dirty local changes require consent, never an invisible whole-state flush.
  await p.evaluate(`${w}.eval('ProjectStore.setAuthPending(true)')`);
  await invoke("proposeProfile", { budget: 45000 });
  await p.evaluate(`${w}.confirm=()=>false`);
  await invoke("confirmAuth", "link_current");
  check(
    await p.evaluate("window.puts===0"),
    "declining local-save confirmation keeps the server unchanged",
  );
  await p.evaluate(`${w}.confirm=()=>true`);
  await invoke("confirmAuth", "link_current");
  check(
    await p.evaluate("window.puts===1"),
    "explicitly confirmed dirty draft uploads exactly once",
  );
  s = await snapshot();
  check(
    s.state.pending.profile.budget === 45000 &&
      s.state.memory.dialogue_history.length === 6,
    "confirmed draft and previous conversations both survive binding",
  );
  await p.evaluate(`${w}.eval('ProjectStore.setAuthPending(true)')`);
  await invoke("proposeProfile", { budget: 47000 });
  const putsBeforeCancel = await p.evaluate("window.puts");
  await invoke("confirmAuth", "cancel");
  check(
    (await snapshot()).state.pending.profile.budget === 47000 &&
      (await p.evaluate("window.puts")) === putsBeforeCancel,
    "cancel keeps the local draft and does not perform a binding upload",
  );
  await invoke("save");
  const originalCode = (await snapshot()).meta.code;
  const alternateContext = await b.cdp.send("Target.createBrowserContext");
  const alternatePage = await b.page(alternateContext.browserContextId);
  await alternatePage.send("Page.navigate", { url: BASE });
  await ready(alternatePage);
  await alternatePage.evaluate(
    `${bridge}.invoke('entryAnswer','experienced');${bridge}.invoke('proposeProfile',{budget:12345});${bridge}.invoke('save')`,
  );
  const alternateCode = await alternatePage.evaluate(
    `${bridge}.snapshot().meta.code`,
  );
  await p.evaluate(
    `window.loadExistingCodeMock=${JSON.stringify(alternateCode)};window.puts=0;${w}.eval('ProjectStore.setAuthPending(true)')`,
  );
  await invoke("proposeProfile", { budget: 48000 });
  await invoke("confirmAuth", "load_existing");
  check(
    (await snapshot()).state.pending.profile.budget === 12345 &&
      (await p.evaluate("window.puts===0")),
    "load_existing hydrates its own project without flushing the previous draft",
  );
  check(
    (await invoke("recoveryDraft")).state.pending.profile.budget === 48000,
    "replaced dirty project remains available as an explicit recovery draft",
  );
  await invoke("resume", originalCode);
  for (let i = 0; i < 40; i++) {
    s = await snapshot();
    if (
      s.meta.code === originalCode &&
      s.state.pending.profile.budget === 47000
    )
      break;
    await pause(100);
  }
  // Use a separate fetch wrapper for transport cases after the auth mock.
  await p.evaluate(
    `${w}.transportBase=${w}.fetch;${w}.fetch=async(url,options)=>{if(String(url).includes('/api/chat')){await new Promise((resolve,reject)=>{const timer=setTimeout(resolve,7200);options.signal?.addEventListener('abort',()=>{clearTimeout(timer);reject(new DOMException('Aborted','AbortError'))})});return new Response(JSON.stringify({mode:'online',reply:'**已核对** FOB / MOQ',state_patch:{profile:{budget:65000}},citations:[{id:'fixture',title:'模拟引用',url:'https://example.com/evidence',date:'2026-12-06',grade:'C'}],warnings:[],finish_step:null}),{headers:{'Content-Type':'application/json'}})}return ${w}.transportBase(url,options)}`,
  );
  const started = Date.now();
  await invoke("chat", "planner", "预算8万元", null);
  s = await snapshot();
  check(
    Date.now() - started >= 7000 && s.state.pending.profile.budget === 65000,
    "7.2-second online response succeeds and overrides local parsing",
  );
  await p.evaluate(
    `${w}.fetch=(url,options)=>String(url).includes('/api/chat')?new Promise((resolve,reject)=>{const t=setTimeout(()=>resolve(new Response('{}')),20000);options.signal?.addEventListener('abort',()=>{clearTimeout(t);reject(new DOMException('Aborted','AbortError'))})}):${w}.transportBase(url,options)`,
  );
  const timeout = Date.now();
  await invoke("chat", "planner", "预算九万元", null);
  for (let i = 0; i < 60; i++) {
    s = await snapshot();
    if (
      s.chatStatus?.mode === "error" &&
      s.state.pending.profile.budget === 65000
    )
      break;
    await pause(50);
  }
  s = await snapshot();
  const elapsed = Date.now() - timeout;
  check(
    elapsed >= 9800 &&
      elapsed < 16000 &&
      s.state.memory.dialogue_history.at(-1).mode === "error" &&
      s.chatStatus?.mode === "error" &&
      s.state.pending.profile.budget === 65000,
    "10-second timeout reports error with reason and never applies a local patch",
  );
  for (const status of [401, 422, 429]) {
    await p.evaluate(
      `${w}.fetch=(url,options)=>String(url).includes('/api/chat')?Promise.resolve(new Response(JSON.stringify({detail:{code:'TEST',message:'fixture'}}),{status:${status},headers:{'Content-Type':'application/json'}})):${w}.transportBase(url,options)`,
    );
    await invoke("chat", "planner", "预算七万元", null);
    s = await snapshot();
    check(
      s.state.memory.dialogue_history.at(-1).mode === "error" &&
        s.state.pending.profile.budget === 65000,
      "HTTP " +
        status +
        " remains an error and never becomes a local profile patch",
    );
  }
  const supplier = await invoke("addSupplier", {
    name: "Context test supplier",
    source: "synthetic fixture",
  });
  await p.evaluate(
    `${w}.fetch=(url,options)=>String(url).includes('/api/chat')?new Promise(resolve=>{${w}.releaseChat=()=>resolve(new Response(JSON.stringify({mode:'online',reply:'Stale context fixture',state_patch:{profile:{budget:99999}},citations:[],warnings:[],finish_step:null}),{headers:{'Content-Type':'application/json'}}))}):${w}.transportBase(url,options)`,
  );
  await p.evaluate(
    `window.staleChat=${bridge}.invoke('chat','planner','旧上下文',null);void 0`,
  );
  await pause(100);
  await invoke("setContext", "supplier", supplier);
  await p.evaluate(`${w}.releaseChat();window.staleChat`);
  s = await snapshot();
  check(
    s.state.pending.profile.budget === 65000 &&
      s.state.memory.dialogue_history.at(-1).warnings?.length,
    "switching entities rejects an in-flight old-context patch",
  );
  await p.evaluate(`${w}.fetch=${w}.transportBase`);
  await invoke("setContext", "global", "");
  for (let i = 0; i < 10; i++)
    await invoke("chat", "planner", "连续对话" + i, null);
  await invoke("save");
  const code = (await snapshot()).meta.code;
  const ctx = await b.cdp.send("Target.createBrowserContext");
  const other = await b.page(ctx.browserContextId);
  await other.send("Page.navigate", { url: BASE });
  await ready(other);
  await other.evaluate(
    `${w}.confirm=()=>true;${bridge}.invoke('resume',${JSON.stringify(code)})`,
  );
  await pause(150);
  check(
    await other.evaluate(
      `${bridge}.snapshot().state.memory.dialogue_history.some(m=>m.text==='连续对话9')`,
    ),
    "fresh browser context resumes full ten-round conversation and progress",
  );
  await p.send("Network.enable");
  await p.send("Network.emulateNetworkConditions", {
    offline: true,
    latency: 0,
    downloadThroughput: 0,
    uploadThroughput: 0,
  });
  await invoke("proposeProfile", { budget: 80000 });
  await invoke("save");
  s = await snapshot();
  check(
    !s.remoteAvailable && s.state.pending.profile.budget === 80000,
    "offline mutation stays local and remote project code becomes unavailable",
  );
  await p.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  await invoke("save");
  check(
    (await snapshot()).remoteAvailable,
    "reconnection uploads retained local progress",
  );
  check(
    errors.length === 0,
    "no uncaught runtime exceptions: " + errors.join("; "),
  );
  await writeFile(
    new URL("resilience-results.json", out),
    JSON.stringify(
      {
        checks,
        errors,
        oauth: "synthetic identity response; real provider not invoked",
        transport: "mocked delays and HTTP failures",
      },
      null,
      2,
    ),
  );
  console.log(checks + " resilience checks passed");
} finally {
  await b.close();
}
