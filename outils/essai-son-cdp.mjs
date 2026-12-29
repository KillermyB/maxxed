// node cdp.mjs <script.mjs> : Chrome headless isolé
import { spawn } from 'node:child_process'; import { writeFileSync, mkdtempSync } from 'node:fs';
const S=process.cwd(), port=Number(process.env.PORT||9377);
const bin=process.env.BIN||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const p=spawn(bin,['--headless=new','--remote-debugging-port='+port,'--user-data-dir='+mkdtempSync(S+'/chr-'),'--no-first-run','about:blank'],{stdio:'ignore'});
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
let t; for(let i=0;i<40&&!t;i++){await wait(250);try{t=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==='page')}catch{}}
const ws=new WebSocket(t.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0;const pend=new Map(),errors=[];
ws.onmessage=(m)=>{const d=JSON.parse(m.data);if(d.id){pend.get(d.id)(d.result??d.error);}else if(d.method==='Page.javascriptDialogOpening'){(globalThis.dialogues??=[]).push(d.params.message);ws.send(JSON.stringify({id:++id,method:'Page.handleJavaScriptDialog',params:{accept:true}}));pend.set(id,()=>{});}else if(d.method==='Runtime.exceptionThrown')errors.push(d.params.exceptionDetails.exception?.description);else if(d.method==='Log.entryAdded'&&d.params.entry.level==='error')errors.push(d.params.entry.text+' '+(d.params.entry.url??''));};
const send=(method,params={})=>new Promise(r=>{pend.set(++id,r);ws.send(JSON.stringify({id,method,params}))});
for(const d of ['Page','Runtime','Log'])await send(d+'.enable');
export const api={wait,send,errors,
 size:(width,height,mobile=false)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile}),
 reduce:(on)=>send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:on?'reduce':''}]}),
 go:async(u)=>{await send('Page.navigate',{url:u});await wait(1500)},
 js:async(e)=>{const r=await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});return r.exceptionDetails?r.exceptionDetails.exception.description:r.result.value},
 move:(x,y)=>send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y}),
 click:async(x,y)=>{await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1})},
 shot:async(n,clip)=>{const r=await send('Page.captureScreenshot',{format:'png',...(clip&&{clip:{x:clip[0],y:clip[1],width:clip[2],height:clip[3],scale:clip[4]??1}})});writeFileSync(`${S}/${n}.png`,Buffer.from(r.data,'base64'))}};
try{await (await import(process.argv[2])).default(api);console.log('errors',errors)}finally{await send('Browser.close').catch?.(()=>{});p.kill()}
process.exit(0);
