import legacyHtml from "../../prototype/legacy-engine.html?raw";
import type { Customer } from "./data";
import { workspaceRules } from "./workspace-rules";
import { v3Commands } from "./bridge-v3";
import { searchMemory } from "./memory-search";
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
  mode?: "online" | "offline" | "error" | "unknown" | string;
  at?: string;
  reason?: string;
  retryText?: string;
  candidate?: {
    id: string;
    customerId?: string;
    customerName: string;
    productId?: string | null;
    productName: string;
    qty: number;
    deliveryDate: string;
    paymentTerms: string;
    sourceText: string;
    gaps: string[];
    confirmed?: boolean;
  };
  actions?: {
    type: "openEntity" | "startQuote" | "goPage" | "focusRole";
    label: string;
    entityType?: "customer" | "supplier" | "order";
    entityId?: string;
    page?: string;
    role?: string;
  }[];
  citations?: Citation[];
  warnings?: string[];
}
export interface ChatStatus {
  mode: "online" | "offline" | "error";
  at: string;
  reason?: string;
  role?: string;
}
export interface ProjectView {
  state: Record<string, any>;
  meta: { id?: string; code?: string; version?: number };
  status: string;
  chatStatus: ChatStatus | null;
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
    entryAnswered?: boolean;
    experience?: "new" | "experienced";
    status?: "not_started" | "in_progress" | "completed";
    completedAt?: string | null;
  };
  paths: any[];
  glossary: { id: string; title: string; plain: string; standard: string }[];
  ready: boolean;
  authPending: boolean;
  gaps: string[];
  notifications: any[];
  toast?: string;
}
export interface TradeEngine {
  snapshot: () => ProjectView;
  subscribe: (fn: () => void) => () => void;
  invoke: (name: string, ...args: any[]) => any;
}
export const bridgeScript = String.raw`
(()=>{
 const rules=(${workspaceRules.toString()})();
 const offlineProfile=(${offlineProfileProposal.toString()});
 const searchMemory=(${searchMemory.toString()});
 const listeners=new Set();
 const originalSupplierView=supSelected;
 supSelected=()=>state.suppliers.find(s=>s.id===state.supplierPreviewId)||originalSupplierView();
 let current,lastChatStatus=null,lastChatProject=null;
 const clean=v=>JSON.parse(JSON.stringify(v));
 function onboard(){return {step:1,marketConfirmed:false,categoryConfirmed:false,...state.uiV2?.onboarding,known:state.memory.known};}
 function setOnboard(patch){state.uiV2={...state.uiV2,onboarding:{...onboard(),...patch}};}
 function update(){try{const pid=ProjectStore.meta?.id||'local';if(lastChatProject!==null&&lastChatProject!==pid)lastChatStatus=null;lastChatProject=pid;current={ready:ProjectStore.ready,authPending:ProjectStore.authPending,gaps:rules.quoteReadiness(state),notifications:rules.notifications(state),state:clean(state),meta:ProjectStore.meta,status:ProjectStore.status(),chatStatus:lastChatStatus?clean(lastChatStatus):null,remoteAvailable:ProjectStore.available,onboarding:clean(onboard()),paths:clean(PATHS),glossary:Object.entries(WIKI_DB).map(([id,w])=>({id,title:w.title,plain:w.plain,standard:w.standard})),markets:MARKETS.map(m=>{const explanation=explainMarket(m);return {...m,score:explanation.total,explanation,extra:marketExtra[m.id]||[]};}),categories:CATEGORIES.map(c=>({...c,evaluation:evalCategory(c,state.profile,getMarket()),softScore:softScore(c)})),quote:clean(calcQuote(state.cost,state.quote.qty,state.quote.margin,state.quote.fx)),rows:conversationChoiceRowsB()};listeners.forEach(fn=>fn());}catch(e){console.warn('Workspace snapshot unavailable');}}
 const render=renderAll;renderAll=function(){render();update();};
 const top=renderTopbar;renderTopbar=function(){top();update();};
 const toast=showToast;showToast=function(message){toast(message);window.parent.dispatchEvent(new CustomEvent('trade:toast',{detail:String(message)}));};
 const methods={
  openWorkflow(nav,tab,id){
   if(id&&nav==='supplier'){if(!state.suppliers.some(s=>s.id===id))throw Error('供应商记录不存在');state.supplierPreviewId=id;}
   if(id&&nav==='business'){const order=state.orders.find(o=>o.id===id);if(!order)throw Error('订单记录不存在');state.orderId=id;if(order.customerId)state.customerId=order.customerId;}
   if(tab){if(nav==='supplier')state.supplierTab=tab;else if(nav==='business')state.bizTab=tab;else if(nav==='acquire')state.acqTab=tab;}
   switchNav(nav);document.getElementById('guideMask').classList.remove('open');
  },
  proposeProfile(profile){const valid=checkedProfileB(profile);state.pending={...state.pending,profile:{...state.pending?.profile,...valid}};rerender();},
  dismissChoices(){dismissConversationChangesB();},
  flushLifecycle(){ProjectStore.pagehide();},
  addCustomer(customer){
   if(!String(customer.name||'').trim())throw Error('请输入客户名称');
   if(customer.sample)throw Error('示例只读，不写入正式项目');
   if(state.customers.some(c=>c.id===customer.id))return;
   state.customers.push({...clean(customer),key:customerKey(customer.name),owner:customer.owner||'未分配',inquiry:{text:'',buyer:customer.name},quote_history:[],risk:{}});
   if(state.uiV2?.currentProductId&&(state.uiV2.products||[]).some(p=>p.id===state.uiV2.currentProductId)){
    state.uiV2.productCustomers=[...(state.uiV2.productCustomers||[]),{productId:state.uiV2.currentProductId,customerId:customer.id,source:'录入自动关联',updatedAt:new Date().toISOString()}];
   }
   record('你（拍板）','添加客户：'+customer.name,'客户');rerender();
  },
  saveViews(views){if(!Array.isArray(views))return;state.uiV2={...state.uiV2,savedViews:clean(views).slice(0,20)};save();update();},
  pickCustomer(id){if(!state.customers.some(c=>c.id===id&&!c.sample))throw Error('请先选择真实客户');pickCustomer4(id);},
  save(){save();return ProjectStore.settle();},
  resume(code){return ProjectStore.resume(code);},
  confirmAuth(action){return ProjectStore.adoptAuth(action);},
  logout(){return jsonApiB('/api/auth/logout',{method:'POST'});},
  knowledge(query,filters={}){return jsonApiB('/api/knowledge',{method:'POST',body:JSON.stringify({query,marketId:filters.marketId||(onboard().marketConfirmed?state.marketId:undefined),categoryId:filters.categoryId||(onboard().categoryConfirmed?state.categoryId:undefined),top_k:3})});},
  reset(){resetAll();},
 };
 ${v3Commands}
 window.TradeBridge={snapshot:()=>current,subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},invoke(name,...args){if(!Object.hasOwn(methods,name))throw Error('Unknown operation');return methods[name](...args);}};
 sendPlanner5=async function(inputId='startInput',scrollId='startScroll'){const text=document.getElementById(inputId)?.value.trim();if(!text||busyChatsB.has('planner'))return;busyChatsB.add('planner');try{await methods.chat('planner',text,null);scrollChat4(scrollId);}finally{busyChatsB.delete('planner');}};
 let lastTermRect=null;document.addEventListener('click',function(e){let t=e.target&&e.target.closest?e.target.closest('.term-auto,.term-link'):null;if(t){let r=t.getBoundingClientRect();lastTermRect={x:r.x,y:r.y,width:r.width,height:r.height};}},true);
 const openTerm=openWiki;openWiki=function(key,push=true){openTerm(key,push);window.parent.dispatchEvent(new CustomEvent('trade:glossary',{detail:{id:key,rect:lastTermRect,fromIframe:true}}));};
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
    owner: c.owner || "未分配",
    sample: !!c.sample,
    note: c.note || "",
    key: c.key,
  }));
}
