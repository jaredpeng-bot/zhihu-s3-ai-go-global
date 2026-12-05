import assert from 'node:assert/strict';
import {browser,pause} from './browser-utils.mjs';

const base=process.env.TEST_BASE_URL || 'http://127.0.0.1:8765/';
const b=await browser();
let checks=0;
const check=(value,message) => {assert.ok(value,message);checks++;console.log('PASS '+message);};
try {
  const errors=[];
  b.cdp.on(event => {if(event.method==='Runtime.exceptionThrown') errors.push(event.params.exceptionDetails.text);});
  const p=await b.page();await p.open(base);
  await p.evaluate('ProjectStore.flush()');
  check(await p.evaluate('ProjectStore.status() === "已同步"'),'initial remote project and sync');
  check(await p.evaluate('!document.querySelector(".top-right").textContent.includes("知乎登录")'),'OAuth disabled hides login');
  await p.evaluate('closeGuide(false);state.guideDone=true;save()');
  await p.evaluate(`(async()=>{for(let i=0;i<10;i++) await askBoss4('今天要做什么 '+i); await ProjectStore.flush();})()`);
  check(await p.evaluate('bossRoom4().messages.filter(x=>x.actor==="user").length === 10'),'ten chat rounds preserve messages');
  check(await p.evaluate('bossRoom4().messages.filter(x=>x.actor==="boss").every(x=>x.mode==="offline")'),'no key uses offline rules');
  const code=await p.evaluate('ProjectStore.meta.code');
  await p.open(base);
  await p.evaluate('ProjectStore.flush()');
  check(await p.evaluate('bossRoom4().messages.filter(x=>x.actor==="user").length === 10'),'refresh restores conversation');

  const context=await b.cdp.send('Target.createBrowserContext');
  const other=await b.page(context.browserContextId);await other.open(base);await other.evaluate('ProjectStore.flush()');
  await other.evaluate(`window.confirm=()=>true;ProjectStore.resume(${JSON.stringify(code)})`);
  check(await other.evaluate('bossRoom4().messages.filter(x=>x.actor==="user").length === 10'),'project code restores full workspace in fresh browser');
  await other.evaluate('state.profile.budget=54321;save();ProjectStore.flush()');
  await p.evaluate('state.profile.budget=12345;save();ProjectStore.flush()');
  check(await p.evaluate('state.profile.budget === 54321'),'409 loads latest instead of overwriting it');

  await p.evaluate(`window.originalFetchB=window.fetch;window.fetch=async(path,opts)=>String(path)==='/api/chat'?new Response(JSON.stringify({reply:'在线示例答复',state_patch:{workspace:{},cost:{purchase:0},facts:{unitCost:0},categoryId:'storage-box',__proto__:{polluted:true}},citations:[{id:'test',title:'示例引用',url:'https://www.zhihu.com/question/1',date:'2026-12-05',grade:'C'},{title:'bad',url:'javascript:alert(1)'}],warnings:[],mode:'online'}),{status:200}):originalFetchB(path,opts);`);
  const purchase=await p.evaluate('state.cost.purchase');
  await p.evaluate('askBoss4("检查事实")');
  check(await p.evaluate('bossRoom4().messages.at(-1).mode === "online"'),'online reply is displayed');
  check(await p.evaluate(`state.cost.purchase === ${purchase} && factsB().unitCost > 0 && !({}).polluted`),'patch cannot overwrite costs, computed facts or workspace');
  check(await p.evaluate('document.querySelectorAll(".citation-b").length === 1 && !document.querySelector("a[href^=\\"javascript:\\"]")'),'citation URL validation');

  await p.evaluate(`window.fetch=(path,opts)=>String(path)==='/api/chat'?new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(new Error('aborted')))):originalFetchB(path,opts)`);
  const began=Date.now();await p.evaluate('askBoss4("超时验证")');
  check(Date.now()-began>=5900 && Date.now()-began<8000,'chat aborts at six seconds');
  check(await p.evaluate('bossRoom4().messages.at(-1).mode === "offline"'),'timeout uses existing local template');
  await p.evaluate('window.fetch=originalFetchB');

  await p.send('Network.enable');
  await p.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await p.evaluate('state.profile.budget=67890;save();ProjectStore.flush()');
  check(await p.evaluate('ProjectStore.status()==="仅本地" && !document.querySelector(".top-right").textContent.includes("项目码")'),'offline hides project code and saves locally');
  await p.evaluate('askBoss4("断网也能回答吗")');
  check(await p.evaluate('bossRoom4().messages.at(-1).mode==="offline"'),'offline chat remains usable');
  await p.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  await p.evaluate('ProjectStore.flush()');
  check(await p.evaluate('ProjectStore.status()==="已同步" && state.profile.budget===67890'),'reconnect uploads local changes');

  await p.evaluate(`window.putStartedB=false;window.putReleaseB=null;window.fetch=async(path,opts)=>{
    if(opts?.method==='PUT' && !putStartedB){putStartedB=true;await new Promise(r=>window.putReleaseB=r);}
    return originalFetchB(path,opts);
  };state.profile.budget=71000;save();window.saveInFlightB=ProjectStore.flush();true;`);
  await p.evaluate('state.profile.budget=72000;save();putReleaseB();saveInFlightB');
  check(await p.evaluate('ProjectStore.status()==="保存中"'),'mutation during a save remains dirty');
  await p.evaluate('window.fetch=originalFetchB;ProjectStore.flush()');
  check(await p.evaluate('(async()=>{const r=await originalFetchB("/api/projects/current");return (await r.json()).state.workspace.profile.budget===72000})()'),'subsequent save uploads the latest mutation');

  await p.evaluate(`window.fetch=async(path,opts)=>String(path)==='/api/chat'?new Promise(resolve=>window.replyReleaseB=()=>resolve(new Response(JSON.stringify({reply:'旧项目答复',state_patch:{marketId:'US'},mode:'online',citations:[],warnings:[]})))):originalFetchB(path,opts);window.oldChatB=askBoss4('旧项目请求');true;`);
  await p.evaluate('window.confirm=()=>true;resetAll();replyReleaseB();oldChatB');
  check(await p.evaluate('!bossRoom4().messages.some(m=>m.text==="旧项目答复") && state.marketId==="DE"'),'reset discards an old in-flight response');
  await p.evaluate('window.fetch=originalFetchB;state.guideDone=true;closeGuide(false);save();ProjectStore.flush()');

  const currentCode=await p.evaluate('ProjectStore.meta.code');
  await p.evaluate(`window.confirm=()=>false;ProjectStore.resume(${JSON.stringify(code)})`);
  check(await p.evaluate(`ProjectStore.meta.code===${JSON.stringify(currentCode)}`),'cancel project replacement preserves binding');
  await p.evaluate(`window.fetch=async(path,opts)=>path==='/api/auth/me'?new Response(JSON.stringify({oauth_enabled:true,user:null,pending:{name:'测试用户',zhihuUid:'969570047710216200'}})):originalFetchB(path,opts);AuthB.refresh()`);
  check(await p.evaluate('document.getElementById("modalTitle").textContent==="以 @测试用户 继续"'),'OAuth pending account requires explicit confirmation');
  await p.evaluate(`window.fetch=originalFetchB;closeModal();AuthB.refresh()`);
  await p.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await p.evaluate('switchNav("onboard");closeGuide(false)');await pause(100);
  check(await p.evaluate('document.documentElement.scrollWidth <= innerWidth+2'),'mobile page fits viewport');
  check(errors.length===0,'no uncaught browser errors');
  console.log(`${checks} browser checks passed`);
} finally {await b.close();}
