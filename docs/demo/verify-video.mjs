import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {browser,pause} from '../../prototype/browser-utils.mjs';

const video=await readFile(new URL('./b-demo-90s.webm',import.meta.url));
const b=await browser();
try {
  const page=await b.page();
  await page.send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
  await page.evaluate(`document.body.style.margin='0';document.body.style.background='#151b2b';
    window.videoB=document.createElement('video');videoB.style.cssText='width:100vw;height:100vh';document.body.append(videoB);
    videoB.src='data:video/webm;base64,${video.toString('base64')}';`);
  const metadata=await page.evaluate(`new Promise((resolve,reject)=>{
    videoB.onerror=()=>reject(Error('Video cannot decode'));
    const ready=()=>resolve({width:videoB.videoWidth,height:videoB.videoHeight,duration:videoB.duration});
    if(videoB.readyState>=1)ready();else videoB.onloadedmetadata=ready;
  })`);
  assert.equal(metadata.width,1920);assert.equal(metadata.height,1080);
  assert.ok(metadata.duration>=89.5 && metadata.duration<=90.5,'90-second duration');
  for(const time of [1,45,85]){
    await page.evaluate(`new Promise((resolve,reject)=>{videoB.onseeked=()=>resolve();videoB.onerror=()=>reject(Error('Seek failed'));videoB.currentTime=${time};})`);
    assert.ok(await page.evaluate('videoB.readyState >= 2'),'frame decoded at '+time);
    if(time===45){await pause(100);const image=await page.send('Page.captureScreenshot',{format:'png'});
      await writeFile(new URL('./demo-poster.png',import.meta.url),Buffer.from(image.data,'base64'));}
  }
  console.log(JSON.stringify({...metadata,decodedFrames:[1,45,85]}));
} finally {await b.close();}
