// Produces a labelled 90-second replay of real offline application screens.
// Run from the repository root with the local backend already running.
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {browser,pause} from '../../prototype/browser-utils.mjs';

const output=fileURLToPath(new URL('./',import.meta.url));
const b=await browser();
try {
  await mkdir(output,{recursive:true});
  const page=await b.page();await page.open('http://127.0.0.1:8765/');
  await page.evaluate('ProjectStore.flush()');
  await page.evaluate('closeGuide(false);state.guideDone=true;save()');
  await page.send('Network.enable');
  await page.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await page.evaluate('ProjectStore.flush()');
  const scenes=[
    ['外贸新手，从明确自己的约束开始。界面与资料均为离线示例。',"switchNav('onboard');state.onboardStep=1;rerender()"],
    ['告诉规划师预算与时间，个人档案随对话更新。',"document.getElementById('startInput').value='我预算4万元，全职试水，英语六级，没有工厂资源，会平面设计，养猫';await sendPlanner5()"],
    ['比较目标市场，先检查合规、物流和付款风险。',"goOnboard(2)"],
    ['选品先排硬门槛，样例评分不能当成成交概率。',"goOnboard(3)"],
    ['供应商比选、询价与样品核验，形成可追溯的成本输入。',"loadPreset('pro');state.guideDone=true;switchNav('supplier');supTab4('compare');closeGuide(false)"],
    ['事实库保留来源与待核验标记，示例不能冒充真实资质。',"switchNav('facts')"],
    ['财务、法务与业务分工协作；断网仍可使用本地规则。',"switchNav('team');openRoom('fin');document.getElementById('chatInput').value='客户要求30天账期，能接吗？';await sendChat()"],
    ['订单按节点记录凭证，关键报价和外发由用户拍板。',"navTo('business','trace')"],
    ['刷新保留本地进度；联网后自动同步，项目码可跨浏览器续接。',"switchNav('profile')"]
  ];
  const frames=[];
  for(let i=0;i<scenes.length;i++){
    await page.evaluate(`(async()=>{${scenes[i][1]};closeGuide(false);})()`);
    await pause(200);
    const image=await page.send('Page.captureScreenshot',{format:'png'});
    await writeFile(output+`scene-${i+1}.png`,Buffer.from(image.data,'base64'));
    frames.push({image:'data:image/png;base64,'+image.data,caption:scenes[i][0]});
  }
  const render=await b.page();
  await render.send('Page.navigate',{url:'about:blank'});await pause(200);
  await render.evaluate(`window.framesB=${JSON.stringify(frames)};`);
  await render.evaluate(`(async()=>{
    document.body.innerHTML='<canvas id="video" width="1920" height="1080"></canvas>';
    const canvas=document.getElementById('video'),ctx=canvas.getContext('2d');
    const images=await Promise.all(framesB.map(f=>new Promise(resolve=>{const img=new Image();img.onload=()=>resolve(img);img.src=f.image;})));
    function draw(index){
      ctx.fillStyle='#151b2b';ctx.fillRect(0,0,1920,1080);
      ctx.drawImage(images[index],240,60,1440,900);
      ctx.font='bold 24px "Microsoft YaHei",sans-serif';ctx.fillStyle='#fff';
      ctx.fillText('知海 · 外贸新手角色化工作台',240,39);
      ctx.fillStyle='#f6ca69';ctx.textAlign='right';ctx.fillText('界面回放 / 离线示例',1680,39);
      ctx.textAlign='center';ctx.fillStyle='#fff';ctx.font='28px "Microsoft YaHei",sans-serif';
      ctx.fillText(framesB[index].caption,960,1016);
      ctx.fillStyle='#8794ad';ctx.font='18px "Microsoft YaHei",sans-serif';
      ctx.fillText('数据与报价含样例，需独立核验；不代表真实成交。',960,1050);
      ctx.textAlign='left';
    }
    draw(0);
    const stream=canvas.captureStream(10),chunks=[];
    const type=MediaRecorder.isTypeSupported('video/webm;codecs=vp9')?'video/webm;codecs=vp9':'video/webm';
    const recorder=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:2500000});
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    recorder.onstop=async()=>{
      const blob=new Blob(chunks,{type});
      const reader=new FileReader();reader.onload=()=>{window.demoResultB=reader.result.split(',')[1];window.demoDoneB=true;};reader.readAsDataURL(blob);
      stream.getTracks().forEach(t=>t.stop());
    };
    recorder.start(1000);window.demoStartedB=performance.now();
    const timer=setInterval(()=>{
      const elapsed=performance.now()-demoStartedB;
      draw(Math.min(8,Math.floor(elapsed/10000)));
      if(elapsed>=90000){clearInterval(timer);recorder.stop();}
    },100);
  })()`);
  for(let i=0;i<115;i++){
    await pause(1000);
    if(await render.evaluate('!!window.demoDoneB'))break;
    if(i%20===0)console.log(`Rendering replay: ${i+1}s`);
  }
  const data=await render.evaluate('window.demoResultB');
  if(!data)throw Error('Video recording did not finish');
  const video=withDuration(Buffer.from(data,'base64'),90000);
  await writeFile(output+'b-demo-90s.webm',video);
  await render.evaluate(`window.demoResultB=${JSON.stringify(video.toString('base64'))}`);
  const metadata=await render.evaluate(`new Promise(resolve=>{const v=document.createElement('video');v.onloadedmetadata=()=>resolve({width:v.videoWidth,height:v.videoHeight,duration:Number.isFinite(v.duration)?v.duration:null});v.src='data:video/webm;base64,'+demoResultB;})`);
  await writeFile(output+'video-metadata.json',JSON.stringify({...metadata,targetDuration:90,kind:'labelled offline UI replay'},null,2));
  console.log('Saved 90s replay, '+metadata.width+'x'+metadata.height);
} finally {await b.close();}

// Chrome's MediaRecorder leaves WebM duration unset. Add the standard Duration
// element to Segment/Info (the recorder emits an unknown-length Segment).
function withDuration(buffer,milliseconds){
  const index=buffer.indexOf(Buffer.from([0x15,0x49,0xa9,0x66]));
  if(index<0)throw Error('Missing WebM Info');
  const start=index+4;
  let length=1,mask=0x80;
  while(!(buffer[start]&mask)){length++;mask>>=1;}
  let size=buffer[start]&(mask-1);
  for(let i=1;i<length;i++)size=size*256+buffer[start+i];
  const duration=Buffer.alloc(11);duration.set([0x44,0x89,0x88]);duration.writeDoubleBE(milliseconds,3);
  const newSize=size+duration.length;
  if(newSize >= Math.pow(2,7*length)-1)throw Error('Info size needs a longer VINT');
  const encoded=Buffer.alloc(length);let remaining=newSize;
  for(let i=length-1;i>=0;i--){encoded[i]=remaining%256;remaining=Math.floor(remaining/256);}
  encoded[0]|=mask;
  const end=start+length+size;
  return Buffer.concat([buffer.subarray(0,start),encoded,buffer.subarray(start+length,end),duration,buffer.subarray(end)]);
}
