// Browser verification uses installed Chrome and Node 22, without npm dependencies.
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const WINDOWS_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];
const CHROME_PATH = process.env.CHROME_PATH ||
  (process.platform === 'win32'
    ? WINDOWS_CANDIDATES.find((candidate) => existsSync(candidate)) || WINDOWS_CANDIDATES[0]
    : 'google-chrome');

export const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
export async function browser(){
  const profile=await mkdtemp(join(tmpdir(),'zhihai-browser-'));
  const process=spawn(CHROME_PATH,[
    '--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check',
    '--remote-debugging-port=0','--remote-allow-origins=*',`--user-data-dir=${profile}`,'about:blank'
  ],{windowsHide:true,stdio:'ignore'});
  let port;
  for(let i=0;i<80;i++){
    try {port=Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}
    catch(_) {await pause(100);}
  }
  if(!port){process.kill();throw Error('Chrome did not start');}
  const info=await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const cdp=await connect(info.webSocketDebuggerUrl);
  async function page(context){
    const target=await cdp.send('Target.createTarget',{url:'about:blank',...(context ? {browserContextId:context}:{})});
    const attach=await cdp.send('Target.attachToTarget',{targetId:target.targetId,flatten:true});
    const session=attach.sessionId;
    const send=(method,params={}) => cdp.send(method,params,session);
    await send('Page.enable');await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
    async function evaluate(expression){
      const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
      if(result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result.value;
    }
    async function open(url){
      await send('Page.navigate',{url});
      for(let i=0;i<100;i++){
        await pause(100);
        try {if(await evaluate('typeof AuthB !== "undefined" && typeof ProjectStore === "object" && !!ProjectStore')) return;}
        catch(_) { /* Navigation can destroy the previous execution context. */ }
      }
      throw Error('Page did not initialize');
    }
    return {send,evaluate,open,session,target:target.targetId};
  }
  return {cdp,page,async close(){try{await cdp.send('Browser.close');}catch(_){} cdp.close();process.kill();await pause(300);await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});}};
}

async function connect(url){
  const socket=new WebSocket(url);
  await new Promise((resolve,reject) => {socket.onopen=resolve;socket.onerror=reject;});
  let id=0;const pending=new Map();const listeners=[];
  socket.onmessage=event => {
    const message=JSON.parse(event.data);
    if(message.id){
      const entry=pending.get(message.id);if(!entry)return;
      clearTimeout(entry.timer);pending.delete(message.id);
      if(message.error)entry.reject(Error(message.error.message));else entry.resolve(message.result);
    }else listeners.forEach(fn => fn(message));
  };
  return {send(method,params={},sessionId){
    return new Promise((resolve,reject) => {
      const call=++id;
      const timer=setTimeout(() => {pending.delete(call);reject(Error('CDP timeout: '+method));},30000);
      pending.set(call,{resolve,reject,timer});socket.send(JSON.stringify({id:call,method,params,sessionId}));
    });
  },on(fn){listeners.push(fn);},close(){socket.close();}};
}
