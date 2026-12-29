const wait=(ms)=>new Promise(r=>setTimeout(r,ms)), b64=async(b)=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result.split(',')[1]);f.readAsDataURL(b)});
const until=async(f,ms=60000)=>{const t=performance.now();for(;;){const v=await f();if(v)return v;if(performance.now()-t>ms)return null;await wait(60)}};
await until(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Partager'));await wait(1500);
const D=await import('/js/partage/dessins.js'),SON=await import('/js/partage/son.js'),seen={};
for(const d of D.DESSINS){const o=d.sons;if(o)d.sons=function(F,k,format){seen[d.id]={F,format,o,d};return o.call(this,F,k,format)}}
let got=null;HTMLAnchorElement.prototype.click=function(){};const mk=URL.createObjectURL;URL.createObjectURL=(b)=>{if(b.type==='video/mp4')got=b;return mk.call(URL,b)};
[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Partager').click();await until(()=>document.querySelector('dialog[open] .partage-reglages'));await wait(900);
const dlg=document.querySelector('dialog[open]'),out={ua:navigator.userAgent,rate:SON.RATE,words:dlg.innerText.replace(/\s+/g,' ').slice(0,900),cards:{}};
const box=(n)=>[...dlg.querySelectorAll('label')].find(l=>l.textContent.trim()===n);out.son=!!box('Le son')&&box('Le son').getClientRects().length>0;out.speaker=!!dlg.querySelector('[aria-label="Écouter l’aperçu"]');
const go=(n,v)=>{const i=dlg.querySelector(`input[name="${n}"][value="${v}"]`);i?.click();return !!i};
for(const [theme,id] of LIST){go('partage-theme',theme);await wait(500);if(!go('partage-dessin',id)){out.cards[id]='absente';continue}await wait(500);got=null;const t=performance.now();
[...dlg.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith('Enregistrer')||b.textContent.trim().startsWith('Télécharger')).click();const b=await until(()=>got,90000);if(!b){out.cards[id]='rien';continue}
const ms=Math.round(performance.now()-t),c={ms,mp4:await b64(b)},s=seen[id];if(s){const [L]=SON.bande(s.d,s.F,D.START,s.format);c.pcm=await b64(new Blob([L]))}out.cards[id]=c;await wait(400)}
return JSON.stringify(out);
