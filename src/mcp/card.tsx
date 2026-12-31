export const uri = "ui://pixea/summary-v1.html";
export const cardHtml = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
:root{color-scheme:light dark;font:14px/1.5 system-ui,sans-serif}body{margin:0;padding:14px;border:1px solid #83838355;border-radius:16px}header{font-weight:700;letter-spacing:-.03em;font-size:17px}li{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 0;border-top:1px solid #83838335}ul{padding:0;margin:6px 0}strong{font-variant-numeric:tabular-nums}button{background:Canvas;color:CanvasText;border:1px solid #8889;border-radius:20px;min-width:36px;padding:6px 12px;cursor:pointer}button:disabled{opacity:.45;cursor:default}img{display:block;margin:10px auto;max-width:100%;max-height:300px;object-fit:cover}li span{overflow-wrap:anywhere}footer{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
</style><header>Pixea</header><ul></ul><footer></footer>
<script>
const send=(method,params,id)=>parent.postMessage({jsonrpc:'2.0',method,params,...(id?{id}:{})},'*');
const el=(tag,value)=>{const a=document.createElement(tag);a.textContent=value;return a};
const euro=n=>new Intl.NumberFormat('sk-SK',{style:'currency',currency:'EUR'}).format(n/100);
let requestId=1;
const resize=()=>send('ui/notifications/size-changed',{height:document.documentElement.scrollHeight});
function show(data,meta){
 const d=data.data||data,ul=document.querySelector('ul'),f=document.querySelector('footer');
 ul.replaceChildren();f.replaceChildren();
 document.querySelectorAll("img").forEach(i=>i.remove());
 if(meta?.thumbnail){
  const img=el("img","");
  img.alt=d.label||"Photo";
  img.onload=resize;
  img.src=meta.thumbnail;
  if(d.aspect>0){
   img.style.aspectRatio=String(d.aspect);
   img.style.width=Math.round(300*d.aspect)+"px";
  }
  if(d.crop)img.style.objectPosition=d.crop.x+"% "+d.crop.y+"%";
  ul.before(img);
 }else if(d.available===false)f.append(el("span","Thumbnail unavailable"));
 const size=d.dimensions||d.quoteInput?.dimensions;
 if(size)f.append(el("span",size.map(n=>n/10).join(" × ")+" cm"));
 if(d.ppi)f.append(el("span",d.ppi+" ppi"));
 if(d.quality==="soft")f.append(el("strong","May look blurry at this size"));
 if(d.quality==="unknown")f.append(el("span","Check the original before printing"));
 const rows=d.orders||d.galleries||d.products||d.items||[d];
 document.querySelector("header").textContent='Pixea · '+(d.orders?'Orders':d.galleries?'Galleries':d.products?'Products':d.items?'Cart':d.quoteInput?'Estimate':'Preview');
 if(!rows.length)ul.append(el('li','No items'));
 for(const item of rows.slice(0,8)){
 const li=el('li','');li.append(el('span',item.reference||item.title||item.label||item.productId||'Prints'),el('strong',[item.status,item.quantity&&item.quantity+' ×',Number.isInteger(item.total)?euro(item.total):''].filter(Boolean).join(' · ')));ul.append(li)}
 if(d.quoteInput){
  const copies=d.quoteInput.copies.slice();
  for(const n of [-1,1]){
   const b=el('button',n<0?'−':'+');
   b.setAttribute('aria-label',n<0?'Remove last copy':'Add last copy');
   const count=copies.at(-1)+n;
   b.disabled=count<1||count>999;
   b.onclick=()=>{
    f.querySelectorAll("button").forEach(button=>button.disabled=true);
    if(d.set)copies.fill(count);else copies[copies.length-1]=count;
    send('tools/call',{name:'quote_prints',arguments:{...d.quoteInput,copies}},++requestId)
   };
   f.append(b)
  }
  f.append(el('span',d.set?'Adjust sets':'Adjust last photo'));
  if(d.quoteInput.shipping)f.append(el('span','Item '+euro(d.cents)+' · Fees '+euro(d.total-d.cents)));
 }
 if(rows.length>8)f.append(el('span','Showing 8 of '+rows.length));
 if(Number.isInteger(d.subtotal))f.append(el('strong','Subtotal '+euro(d.subtotal)));
 if(d.nextPage)f.append(el('span','More available · page '+d.nextPage));
 resize();
}
addEventListener('message',e=>{if(e.source!==parent||e.data?.jsonrpc!=='2.0')return;const m=e.data;if(m.id===1&&m.result)send('ui/notifications/initialized',{});if(m.id===requestId&&(m.error||m.result?.isError)){
 document.querySelector("footer").replaceChildren(el("span","Quote unavailable. Request a new estimate."));
 resize();return
}const data=(m.method==='ui/notifications/tool-result'?m.params:m.result)?.structuredContent;if(data)show(data,(m.params||m.result)?._meta)});
send('ui/initialize',{appInfo:{name:'Pixea',version:'1.0.0'},appCapabilities:{},protocolVersion:'2026-01-26'},1);
if(window.openai?.toolOutput)show(window.openai.toolOutput,window.openai.toolResponseMetadata)
</script></html>`;
