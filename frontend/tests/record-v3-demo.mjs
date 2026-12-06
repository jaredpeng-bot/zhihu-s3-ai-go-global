// A labelled replay of captured V3 screens, not a live-model or real-trade claim.
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { browser, pause } from "./browser-support.mjs";
const output =
  process.env.DEMO_OUTPUT ||
  fileURLToPath(new URL("../../docs/demo/v3/", import.meta.url));
const base = process.env.BASE_URL || process.env.TEST_BASE_URL || "http://127.0.0.1:8771";
await mkdir(output, { recursive: true });
const b = await browser();
const frames = [];
const frontendHash=createHash('sha256').update(await readFile(new URL('../../prototype/index_v5.html',import.meta.url))).digest('hex');
const bridge =
  'document.getElementById("trade-engine").contentWindow.TradeBridge';
try {
  const p = await b.page();
  await p.send("Page.navigate", { url: base });
  for (let i = 0; i < 120; i++) {
    await pause(100);
    try {
      if (
        await p.evaluate(
          `!!document.getElementById('trade-engine')?.contentWindow?.TradeBridge?.snapshot()?.ready`,
        )
      )
        break;
    } catch {}
  }
  const invoke = (name, ...args) =>
    p.evaluate(
      `${bridge}.invoke(${JSON.stringify(name)},...${JSON.stringify(args)})`,
    );
  const button = async (text) => {
    await p.evaluate(
      `(()=>{const el=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)});if(!el||el.disabled)throw Error('Missing '+${JSON.stringify(text)});el.click()})()`,
    );
    await pause(100);
  };
  const input = async (label, value) => {
    await p.evaluate(
      `(()=>{const el=document.querySelector(${JSON.stringify('[aria-label="' + label + '"]')});const proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`,
    );
    await pause(40);
  };
  const close = async () => {
    await p.evaluate(
      `document.querySelector('[aria-label="关闭详情"]')?.click()`,
    );
    await pause(80);
  };
  const capture = async (caption) => {
    await pause(200);
    const png = (await p.send("Page.captureScreenshot", { format: "png" }))
      .data;
    frames.push({ image: "data:image/png;base64," + png, caption });
    await writeFile(
      join(output, "scene-" + frames.length + ".png"),
      Buffer.from(png, "base64"),
    );
  };
  await capture("新用户可选择轻量起步；已有经验可跳过，业务核验依然保留。");
  await button("是，带我完成起步");
  await button("跳过指引");
  await input(
    "向 AI 助手提问",
    "预算3万元，兼职，英语六级，没有工厂资源，风险保守",
  );
  await p.evaluate(
    `document.querySelector('[aria-label="发送给 AI 助手"]').click()`,
  );
  for (let i = 0; i < 120; i++) {
    await pause(100);
    if (await p.evaluate(`!document.querySelector('.thinking')`)) break;
  }
  await capture("规划师整理候选信息；用户确认后，档案才真正影响后续选择。");
  await button("确认约束，进入市场");
  await p.evaluate(
    `[...document.querySelectorAll('tr')].find(r=>r.textContent.includes('德国')).querySelector('button').click()`,
  );
  await pause(100);
  await button("查看知识库证据");
  await capture("市场比较同时展示规则与证据；C级资料和示例参数均需独立核验。");
  await button("确认市场，进入选品");
  await p.evaluate(
    `[...document.querySelectorAll('.category-choice-table tr')].find(r=>r.textContent.includes('宠物牵引绳')).querySelector('button').click()`,
  );
  await pause(100);
  await capture("用一张表比较品类与硬门槛；预选不直接改写当前产品。");
  await button("确认品类，生成方案");
  await capture("生成一份当前起步方案；改变条件会要求复核，历史订单不改价。");
  await button("开始做第一单");
  await button("客户与发现");
  await button("客户");
  await button("添加客户");
  await p.evaluate(
    `(()=>{const els=document.querySelectorAll('.customer-form input');for(const [i,value]of [[0,'Harbor Demo（虚构演示客户）'],[1,'Maya（示例）'],[2,'maya@harbor.example']]){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(els[i],value);els[i].dispatchEvent(new Event('input',{bubbles:true}));}})()`,
  );
  await button("创建客户");
  const customer = await p.evaluate(
    `${bridge}.snapshot().state.customers[0].id`,
  );
  await capture(
    "客户与发现统一承接线索、询盘和触达；演示客户由用户录入，不是真实买家。",
  );
  await button("供应商与发现");
  await button("供应商管理");
  await button("添加供应商");
  for (const [label, value] of [
    ["供应商名称", "Harbor Demo Factory（演示）"],
    ["所在地", "深圳（示例）"],
    ["单价（未知留空）", "16"],
    ["MOQ（未知留空）", "100"],
    ["资料来源", "演示用测试输入，非真实工厂报价"],
    ["合规状态", "示例核验记录"],
  ])
    await input(label, value);
  await button("保存供应商");
  await button("查看与核验");
  await button("确认此供应商");
  await p.evaluate(
    `document.querySelectorAll('.entity-detail .check-label input').forEach(e=>e.click())`,
  );
  await input(
    "供应商核验凭证",
    "演示夹具：样品、合规与成本核验记录，非真实资质",
  );
  await button("保存核验记录");
  await capture("供应商共享同一主档；样品、合规、成本须逐项确认并记录来源。");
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
    source: "演示用示例输入，非真实报价/汇率/交易",
  });
  await p.evaluate(
    `document.getElementById('trade-engine').contentWindow.eval(${JSON.stringify(`state.inquiry={buyer:'Harbor Demo（虚构演示客户）',text:'演示询盘：500件，FOB，30%定金与70%尾款；已由用户核对的测试夹具',grade:{grade:'real'},channel:'Email'};state.customers.find(c=>c.id===${JSON.stringify(customer)}).inquiry=JSON.parse(JSON.stringify(state.inquiry));rerender();`)})`,
  );
  await button("订单追踪");
  await p.evaluate(
    `document.querySelector('[aria-label="报价客户"]').value=${JSON.stringify(customer)};document.querySelector('[aria-label="报价客户"]').dispatchEvent(new Event('change',{bubbles:true}))`,
  );
  await button("创建报价");
  await capture(
    "客户详情直达正确的报价草稿；核验通过前不能批准，试算沿用原公式。",
  );
  const order = await invoke("approveDraft", customer, true, true);
  await p.evaluate(
    `document.getElementById('trade-engine').contentWindow.eval(${JSON.stringify(`state.orders.at(-1).sample=true;rerender();`)})`,
  );
  await close();
  await p.evaluate(
    `document.querySelectorAll('.global-sidebar nav button')[3].click()`,
  );
  await pause(100);
  await p.evaluate(
    `[...document.querySelectorAll('.view-tabs button')].find(b=>b.textContent==='订单追踪').click()`,
  );
  await pause(100);
  await button("查看订单");
  await button("物流");
  await capture(
    "订单内关联客户、供应商、报价和物流节点；所有演示记录均非真实交易。",
  );
  if (frames.length !== 9) throw Error("Expected nine scenes");
  const render = await b.page();
  await render.evaluate(`window.framesV3=${JSON.stringify(frames)}`);
  await render.evaluate(`(async()=>{document.body.innerHTML='<canvas width="1920" height="1080" id="video"></canvas>';const canvas=document.getElementById('video'),ctx=canvas.getContext('2d');const images=await Promise.all(framesV3.map(f=>new Promise(resolve=>{const img=new Image();img.onload=()=>resolve(img);img.src=f.image})));function draw(i){ctx.fillStyle='#101828';ctx.fillRect(0,0,1920,1080);ctx.drawImage(images[i],240,60,1440,900);ctx.textAlign='left';ctx.font='bold 24px "Microsoft YaHei",sans-serif';ctx.fillStyle='#fff';ctx.fillText('知海 V3 · AI 团队与国际贸易工作台',240,39);ctx.textAlign='right';ctx.fillStyle='#f6ca69';ctx.fillText('界面回放 / 离线规则 / 示例资料',1680,39);ctx.textAlign='center';ctx.font='26px "Microsoft YaHei",sans-serif';ctx.fillStyle='#fff';ctx.fillText(framesV3[i].caption,960,1012,1800);ctx.font='18px "Microsoft YaHei",sans-serif';ctx.fillStyle='#b2bac8';ctx.fillText('测试输入仅为演示；非真实客户、资质、报价、汇率或物流。',960,1050);}
 draw(0);const stream=canvas.captureStream(10),chunks=[];const type=MediaRecorder.isTypeSupported('video/webm;codecs=vp9')?'video/webm;codecs=vp9':'video/webm';const recorder=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:2500000});recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};recorder.onstop=()=>{const reader=new FileReader();reader.onload=()=>{window.videoData=reader.result.split(',')[1];window.videoDone=true};reader.readAsDataURL(new Blob(chunks,{type}));stream.getTracks().forEach(t=>t.stop())};recorder.start(1000);const start=performance.now();const timer=setInterval(()=>{const elapsed=performance.now()-start;draw(Math.min(8,Math.floor(elapsed/10000)));if(elapsed>=90000){clearInterval(timer);recorder.stop()}},100);})()`);
  for (let i = 0; i < 115; i++) {
    await pause(1000);
    if (await render.evaluate("!!window.videoDone")) break;
    if (i % 20 === 0)
      console.log("Rendering labelled V3 replay: " + (i + 1) + "s");
  }
  const data = await render.evaluate("window.videoData");
  if (!data) throw Error("Recorder did not finish");
  const buffer = withDuration(Buffer.from(data, "base64"), 90000);
  await writeFile(join(output, "知海-V3-90秒演示.webm"), buffer);
  await render.evaluate(
    `window.verifyVideo=document.createElement('video');verifyVideo.src='data:video/webm;base64,${buffer.toString("base64")}'`,
  );
  const metadata = await render.evaluate(
    `new Promise((resolve,reject)=>{verifyVideo.onerror=()=>reject(Error('Cannot decode'));const done=()=>resolve({width:verifyVideo.videoWidth,height:verifyVideo.videoHeight,duration:verifyVideo.duration});if(verifyVideo.readyState>=1)done();else verifyVideo.onloadedmetadata=done;})`,
  );
  if (
    metadata.width !== 1920 ||
    metadata.height !== 1080 ||
    Math.abs(metadata.duration - 90) > 0.5
  )
    throw Error("Invalid metadata");
  for (const t of [1, 45, 85]) {
    await render.evaluate(
      `new Promise(resolve=>{verifyVideo.onseeked=resolve;verifyVideo.currentTime=${t}})`,
    );
    if (!(await render.evaluate("verifyVideo.readyState>=2")))
      throw Error("Cannot decode frame");
  }
  await writeFile(
    join(output, "video-metadata.json"),
    JSON.stringify(
      {
        ...metadata,
        decodedFrames: [1, 45, 85],
        kind: "labelled offline screen replay",
        frontendHash,
        scenes: frames.map((f, i) => ({
          from: i * 10,
          to: (i + 1) * 10,
          caption: f.caption,
        })),
        orderCreated: !!order,
      },
      null,
      2,
    ),
  );
  console.log("Saved and verified 90s 1920x1080 V3 replay");
} finally {
  await b.close();
}
function withDuration(buffer, milliseconds) {
  const index = buffer.indexOf(Buffer.from([0x15, 0x49, 0xa9, 0x66]));
  if (index < 0) throw Error("Missing WebM Info");
  const start = index + 4;
  let length = 1,
    mask = 128;
  while (!(buffer[start] & mask)) {
    length++;
    mask >>= 1;
  }
  let size = buffer[start] & (mask - 1);
  for (let i = 1; i < length; i++) size = size * 256 + buffer[start + i];
  const duration = Buffer.alloc(11);
  duration.set([0x44, 0x89, 0x88]);
  duration.writeDoubleBE(milliseconds, 3);
  const next = size + 11;
  if (next >= 2 ** (7 * length) - 1) throw Error("Info overflow");
  const encoded = Buffer.alloc(length);
  let remaining = next;
  for (let i = length - 1; i >= 0; i--) {
    encoded[i] = remaining % 256;
    remaining = Math.floor(remaining / 256);
  }
  encoded[0] |= mask;
  const end = start + length + size;
  return Buffer.concat([
    buffer.subarray(0, start),
    encoded,
    buffer.subarray(start + length, end),
    duration,
    buffer.subarray(end),
  ]);
}
