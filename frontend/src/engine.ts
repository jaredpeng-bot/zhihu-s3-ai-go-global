import legacyHtml from "../../prototype/legacy-engine.html?raw";
import type { Customer } from "./data";
import { offlineProfileProposal } from "./domain";
export interface Citation {
  id: string;
  title: string;
  url: string;
  date: string;
  grade: string;
  snippet?: string;
}
export interface ChatMessage {
  actor: string;
  text: string;
  mode?: string;
  citations?: Citation[];
  warnings?: string[];
}
export interface ProjectView {
  state: Record<string, any>;
  meta: { id?: string; code?: string; version?: number };
  status: string;
  markets: any[];
  categories: any[];
  quote: any;
  rows: [string, string][];
  remoteAvailable: boolean;
  onboarding: {
    step: number;
    known: string[];
    marketConfirmed: boolean;
    categoryConfirmed: boolean;
  };
  paths: any[];
  glossary: { id: string; title: string; plain: string; standard: string }[];
  toast?: string;
}
export interface TradeEngine {
  snapshot: () => ProjectView;
  subscribe: (fn: () => void) => () => void;
  invoke: (name: string, ...args: any[]) => any;
}
export const bridgeScript = String.raw`
(()=>{
 const offlineProfile=(${offlineProfileProposal.toString()});
 const listeners=new Set();
 const originalSupplierView=supSelected;
 supSelected=()=>state.suppliers.find(s=>s.id===state.supplierPreviewId)||originalSupplierView();
 let current;
 const clean=v=>JSON.parse(JSON.stringify(v));
 function onboard(){return {step:1,marketConfirmed:false,categoryConfirmed:false,...state.uiV2?.onboarding,known:state.memory.known};}
 function setOnboard(patch){state.uiV2={...state.uiV2,onboarding:{...onboard(),...patch}};}
 function update(){try{current={state:clean(state),meta:ProjectStore.meta,status:ProjectStore.status(),remoteAvailable:ProjectStore.available,onboarding:clean(onboard()),paths:clean(PATHS),glossary:Object.entries(WIKI_DB).map(([id,w])=>({id,title:w.title,plain:w.plain,standard:w.standard})),markets:MARKETS.map(m=>({...m,score:marketScore(m)})),categories:CATEGORIES.map(c=>({...c,evaluation:evalCategory(c,state.profile,getMarket())})),quote:clean(calcQuote(state.cost,state.quote.qty,state.quote.margin,state.quote.fx)),rows:conversationChoiceRowsB()};listeners.forEach(fn=>fn());}catch(e){console.warn('Workspace snapshot unavailable');}}
 const render=renderAll;renderAll=function(){render();update();};
 const top=renderTopbar;renderTopbar=function(){top();update();};
 const toast=showToast;showToast=function(message){toast(message);window.parent.dispatchEvent(new CustomEvent('trade:toast',{detail:String(message)}));};
 const methods={
  openWorkflow(nav,tab,id){if(nav==='supplier'&&state.suppliers.some(s=>s.id===id))state.supplierPreviewId=id;if(nav==='business'&&id){const order=state.orders.find(o=>o.id===id);if(order){state.orderId=id;if(order.customerId)state.customerId=order.customerId;}}if(tab){if(nav==='supplier')state.supplierTab=tab;else if(nav==='business')state.bizTab=tab;else if(nav==='acquire')state.acqTab=tab;}switchNav(nav);document.getElementById('guideMask').classList.remove('open');},
  chooseMarket(id){if(!MARKETS.some(m=>m.id===id))return;selectMarket(id);setOnboard({marketConfirmed:true,categoryConfirmed:false});state.pending={};rerender();},
  applyChoices(){const pending=clean(state.pending||{});applyConversationChangesB();if(!Object.keys(state.pending||{}).length){if(Object.keys(pending.profile||{}).length)setOnboard({step:1,marketConfirmed:false,categoryConfirmed:false});if(pending.marketId===state.marketId)setOnboard({marketConfirmed:true,categoryConfirmed:false});if(pending.categoryId===state.categoryId)setOnboard({categoryConfirmed:true});}rerender();},dismissChoices(){dismissConversationChangesB();},
  proposeProfile(profile){const valid=checkedProfileB(profile);state.pending={...state.pending,profile:{...state.pending?.profile,...valid}};rerender();},
  confirmProfile(profile){const valid=checkedProfileB(profile);if(!Object.keys(valid).length)return;invalidateFacts();for(const [key,value]of Object.entries(valid)){updateProfile(key,value);if(!state.memory.known.includes(key))state.memory.known.push(key);}state.pending={...state.pending};if(state.pending.profile){for(const key of Object.keys(valid))delete state.pending.profile[key];if(!Object.keys(state.pending.profile).length)delete state.pending.profile;}state.memory.summary=memorySummary();const f=state.facts.find(f=>f.id==='f1');if(f){f.value=memorySummary();f.source='用户确认的个人档案';f.status='confirmed';}state.tradePlan=null;setOnboard({step:1,marketConfirmed:false,categoryConfirmed:false});record('你（拍板）','确认个人约束','事实变更');rerender();},
  confirmConstraints(){const pending=checkedProfileB(state.pending?.profile||{});const known=new Set([...state.memory.known,...Object.keys(pending)]);const missing=['budget','time','english','supply','risk'].filter(k=>!known.has(k));if(missing.length)throw Error('请补齐并确认预算、时间、英语、供应链和风险偏好');methods.confirmProfile(pending);if(!state.memory.known.includes('market'))updateProfile('market','any');setOnboard({step:2});state.onboardStep=2;rerender();},
  onboardingStep(step){if(step===1||step<=onboard().step){setOnboard({step});rerender();}},
  confirmMarket(id){if(!MARKETS.some(m=>m.id===id))throw Error('请先选择一个市场');if(['budget','time','english','supply','risk'].some(k=>!state.memory.known.includes(k)))throw Error('请先确认个人约束');selectMarket(id);state.pending={};setOnboard({step:3,marketConfirmed:true,categoryConfirmed:false});state.onboardStep=3;rerender();},
  confirmCategory(id){if(!onboard().marketConfirmed)throw Error('请先确认市场');const c=CATEGORIES.find(c=>c.id===id);if(!c)throw Error('请先选择品类');if(evalCategory(c,state.profile,getMarket()).result==='exclude')throw Error('该品类触及硬门槛，请先核查排除依据');selectCategory(id);setOnboard({step:4,categoryConfirmed:true});state.stepPlans[1]=buildStepPlan5(1);state.stepPlans[2]=buildStepPlan5(2);state.stepPlans[3]=buildStepPlan5(3);state.tradePlan={date:todayKey()};record('规划师','生成当前起步方案','记忆');rerender();},
  beginFirstOrder(){if(!onboard().marketConfirmed||!onboard().categoryConfirmed)throw Error('请先确认市场和品类');confirmPath(suggestPath4(),false);methods.openWorkflow('supplier','compare');},
  async flushLifecycle(){ProjectStore.pagehide();},
  async chat(role,message,customer){
   const epoch=projectEpochB;
   const progress=onboard(),profile={};for(const k of state.memory.known)if(Object.hasOwn(state.profile,k))profile[k]=state.profile[k];
   const context={profile,marketId:progress.marketConfirmed?state.marketId:null,categoryId:progress.categoryConfirmed?state.categoryId:null,pending:clean(state.pending||{}),step:state.onboardStep};
   const facts=role==='planner'?{profileSummary:JSON.stringify(profile),marketId:context.marketId,categoryId:context.categoryId}:factsB();if(customer)facts.selectedCustomer=clean(customer);
   const roomId=customer?'g-v2-'+role+'-'+customer.id:({ops:'biz'}[role]||role);
   let room=role==='planner'&&!customer?{messages:state.memory.dialogue_history}:state.rooms.find(r=>r.id===roomId);
   if(!room){room={id:roomId,name:customer?customer.name+' · AI 协作':'工作流协作',members:[role==='ops'?'biz':role],messages:[],decisions:[],customerId:customer?.id};state.rooms.push(room);}
   room.messages.push({actor:'user',text:message});save();
   const local=offlineProfile(message);
   const answered=new Set([...state.memory.known,...Object.keys(local),...Object.keys(state.pending?.profile||{})]);
   const questions={budget:'你准备投入多少启动资金？',time:'你计划全职、兼职，还是周末投入？',english:'你能独立用英文写邮件，还是需要翻译辅助？',supply:'你是否有稳定工厂或供应链资源？',risk:'你的风险偏好是保守、中等，还是较积极？'};
   const next=['budget','time','english','supply','risk'].find(k=>!answered.has(k));
   const fallback=role==='planner'?'当前为离线规则。'+(Object.keys(local).length?'候选信息已显示在约束表，请核对。':'')+(next?questions[next]:'信息已齐，可以确认约束进入市场。'):chatResponse(role==='ops'?'biz':role,message);
   const result=await agentChat({role,step:state.onboardStep,message,state:context,facts,history:room.messages.slice(-10).map(m=>({role:m.actor==='user'?'user':role,summary:m.text.slice(0,160)}))},fallback);
   if(epoch!==projectEpochB)return {...result,reply:'项目已切换，上一项目的分析未应用到当前进度。',state_patch:{},citations:[]};
   if(result.mode==='offline'){result.state_patch={profile:local};if(/英语一般|英语还行|英语普通|不太好/.test(message)&&state.pending?.profile)delete state.pending.profile.english;}
   room.messages.push({actor:role,text:result.reply,mode:result.mode,citations:result.citations,warnings:result.warnings});
   applyAgentPatchB(result.state_patch,message,result.finish_step);rerender();return clean(result);
  },
  addCustomer(customer){if(state.customers.some(c=>c.id===customer.id))return;state.customers.push({...clean(customer),key:customer.name.toLowerCase(),inquiry:{text:'',buyer:customer.name},quote_history:[],risk:{}});record('你（拍板）','添加客户：'+customer.name,'客户');rerender();},
  updateCustomer(id,patch){const customer=state.customers.find(c=>c.id===id);if(!customer)return;for(const key of ['stage','note','contact','email','category'])if(typeof patch[key]==='string')customer[key]=patch[key];record('你（拍板）','更新客户：'+customer.name,'客户');rerender();},
  saveViews(views){if(!Array.isArray(views))return;state.uiV2={...state.uiV2,savedViews:clean(views).slice(0,20)};save();update();},
  clearChat(role,customer){if(role==='planner'&&!customer){state.memory.dialogue_history=[];save();update();return;}const id=customer?'g-v2-'+role+'-'+customer.id:({ops:'biz'}[role]||role);const room=state.rooms.find(r=>r.id===id);if(room){room.messages=[];save();update();}},
  bulkStatus(ids,stage){if(!['new','qualified','contacted','negotiating','won','archived'].includes(stage))return;state.customers.forEach(c=>{if(ids.includes(c.id))c.stage=stage;});record('你（拍板）','更新所选客户状态','客户');rerender();},
  loadDemo(customers){loadPreset('pro');state.guideDone=true;customers.forEach(c=>methods.addCustomer(c));state.uiV2={demo:true};state.nav='today';save();renderAll();},
  pickCustomer(id){pickCustomer4(id);},
  save(){save();return ProjectStore.flush();},resume(code){return ProjectStore.resume(code);},
  confirmAuth(action){return ProjectStore.adoptAuth(action);},
  async logout(){await jsonApiB('/api/auth/logout',{method:'POST'});},
  knowledge(query,filters={}){return jsonApiB('/api/knowledge',{method:'POST',body:JSON.stringify({query,marketId:filters.marketId||(onboard().marketConfirmed?state.marketId:undefined),categoryId:filters.categoryId||(onboard().categoryConfirmed?state.categoryId:undefined),top_k:3})});},
  reset(){resetAll();},
 };
 window.TradeBridge={snapshot:()=>current,subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},invoke(name,...args){if(!Object.hasOwn(methods,name))throw Error('Unknown operation');return methods[name](...args);}};
 sendPlanner5=async function(inputId='startInput',scrollId='startScroll'){const text=document.getElementById(inputId)?.value.trim();if(!text||busyChatsB.has('planner'))return;busyChatsB.add('planner');try{await methods.chat('planner',text,null);scrollChat4(scrollId);}finally{busyChatsB.delete('planner');}};
 const openTerm=openWiki;openWiki=function(key,push=true){openTerm(key,push);window.parent.dispatchEvent(new CustomEvent('trade:glossary',{detail:key}));};
 state.guideDone=true;update();
})();`;
// Preserve the original engine and data shapes. React receives read-only snapshots;
// every persistent business mutation goes through an existing rule or this adapter.
export function engineDocument() {
  const style = `<style>html,body{background:#F8F9FB!important;color:#101828;font-family:Inter,"Noto Sans SC",sans-serif!important}#sidebar,#topbar,#rightbar,.tour-mask{display:none!important}:root{--brand:#3458D4;--brand-soft:#EEF2FD;--brand-line:#D7E0FA;--wiki:#667085}.shell{display:block!important;width:100%!important;min-width:0!important}.center{width:100%!important;min-width:0!important}.main,#main{padding:24px!important;width:100%!important;max-width:none!important;margin:0!important}.card,.step-plan{border-radius:8px!important;box-shadow:none!important;border-color:#E4E7EC!important}.onboard-layout{grid-template-columns:minmax(0,1fr) minmax(420px,1fr)!important}.onboard-chat{position:static!important}.btn.primary,.btn.primary:hover{background:#3458D4!important;border-color:#3458D4!important}body{padding-top:0!important}.page-intro h2{font-size:22px!important}.page-intro .lead{font-size:12px!important;max-width:700px}.tab3{flex-direction:row!important}.bubble{border-radius:6px!important}.app-shell,.workspace{display:block!important}#toast{display:none!important}.agent-choice-b{border-color:#3458D4!important}@media(max-width:800px){.onboard-layout{display:flex!important;flex-direction:column-reverse}.onboard-chat{width:100%}}</style>`;
  let doc = legacyHtml
    .replace("</head>", style + "</head>")
    .replace("if(!state.guideDone) setTimeout(openGuide,600);", "");
  const pos = doc.lastIndexOf("</script>");
  return doc.slice(0, pos) + bridgeScript + doc.slice(pos);
}
export function normalizeCustomers(state: Record<string, any>): Customer[] {
  return (state.customers || []).map((c: any) => ({
    id: c.id,
    name: c.name,
    country: c.country || "待核验",
    flag:
      (
        {
          德国: "DE",
          美国: "US",
          越南: "VN",
          沙特: "SA",
          印尼: "ID",
        } as Record<string, string>
      )[c.country] || "—",
    city: c.city || "待补充",
    domain: c.domain || "未填写",
    contact: c.contact || "待补充",
    email: c.email || "",
    category: c.category || "待核验",
    stage: c.stage || "new",
    score: c.score || 0,
    lastActivity: c.lastActivity || "—",
    owner: c.owner || "DC",
    sample: !!c.sample,
    note: c.note || "",
    key: c.key,
  }));
}
