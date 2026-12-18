/* Street Wax cart: remembers picks in this browser, then hands the lot to Square in one checkout.
   With config.checkoutUrl set (the worker in checkout/), the whole cart becomes one Square order.
   Without it, each item falls back to its own Square link from the stock sync. */
SW.cart=(()=>{
const {$,$$,esc,money}=SW,KEY='sw-cart';
let lines=[],by=new Map(),endpoint='',sample=false,ready=false;
const read=()=>{try{const a=JSON.parse(localStorage.getItem(KEY)||'[]');return Array.isArray(a)?a.filter(l=>l&&typeof l.id=='string'&&l.q>0).map(l=>({id:l.id,q:Math.floor(l.q)})):[]}catch(e){return[]}};
const write=()=>{try{localStorage.setItem(KEY,JSON.stringify(lines))}catch(e){}};
lines=read();
const inStock=v=>v&&v.available!==false&&v.quantity!==0&&Number.isFinite(v.price);
const max=v=>Number.isFinite(v?.quantity)&&v.quantity>0?Math.min(20,v.quantity):20;
const safe=u=>/^https:\/\//i.test(u||'')?u:null;
const info=id=>by.get(id);                       // {r,v} or undefined if it left the stock list
const good=()=>lines.filter(l=>inStock(info(l.id)?.v));
const count=()=>good().reduce((n,l)=>n+l.q,0);
const has=id=>lines.some(l=>l.id==id);
const qty=id=>lines.find(l=>l.id==id)?.q||0;
/* can this version go in the cart? (shop asks before drawing its button) */
const can=v=>ready&&!sample&&inStock(v)&&(!!endpoint||!!safe(v.url));

/* ---- the drawer ---- */
const dlg=document.createElement('dialog');dlg.className='cart';dlg.id='cart';dlg.setAttribute('aria-labelledby','cart-h');
dlg.innerHTML=`<div class="cart-in" data-lenis-prevent>
 <div class="cart-hd"><h2 id="cart-h">Your cart</h2><button class="x" type="button" data-close>Close</button></div>
 <ul class="cart-ls"></ul>
 <div class="cart-empty"><p class="lead">Nothing in here yet.</p><p class="acts"><a class="btn" href="#shop" data-close>Dig the crates</a></p></div>
 <div class="cart-ft"><p class="sum"><span>Subtotal</span><b class="num"></b></p><p class="small">Square shows the final total. Pickup only: after you pay we message you to set a time.</p>
  <button class="btn" type="button" data-checkout>Check out with Square</button></div>
 <div class="msg" role="status" tabindex="-1"></div></div>`;
document.body.append(dlg);
const say=document.createElement('p');say.className='sr';say.setAttribute('aria-live','polite');document.body.append(say);
const ls=$('.cart-ls',dlg),msg=$('.msg',dlg),go=$('[data-checkout]',dlg),btn=$('.cart-b');

function draw(){
 const known=lines.filter(l=>info(l.id));
 ls.innerHTML=known.map(l=>{const{r,v}=info(l.id),ok=inStock(v),m=max(v);return`<li data-id="${esc(l.id)}"${ok?'':' class="gone"'}>
  ${SW.sleeve(r)}<div class="cart-what"><h3>${esc(r.title)}</h3>${r.artist?`<p>${esc(r.artist)}</p>`:''}${v.name?`<p class="small">${esc(v.name)}</p>`:''}
  ${ok?(m>1?`<div class="qty"><button type="button" data-q="-1" aria-label="One fewer ${esc(r.title)}">−</button><span class="num" aria-label="Quantity">${l.q}</span><button type="button" data-q="1" aria-label="One more ${esc(r.title)}"${l.q>=m?' disabled':''}>+</button></div>`:'<p class="small">One copy</p>')
     :'<p class="small"><strong>Sold out</strong>, so it won’t be in your order.</p>'}</div>
  <div class="cart-end"><b class="num">${ok?money(v.price*l.q):''}</b><button class="rm" type="button" data-rm aria-label="Remove ${esc(r.title)}">Remove</button></div></li>`}).join('');
 const g=good(),n=count();
 $('.cart-empty',dlg).hidden=known.length>0;$('.cart-ft',dlg).hidden=!known.length;
 $('.sum b',dlg).textContent=money(g.reduce((s,l)=>s+info(l.id).v.price*l.q,0));
 go.disabled=!g.length;
 if(btn){$('span',btn).textContent=n;btn.setAttribute('aria-label',`Cart, ${n} item${n==1?'':'s'}`);btn.classList.toggle('full',n>0)}
 $$('[data-add]').forEach(b=>b.textContent=label(b.dataset.add))}
const label=id=>{id=String(id);const i=info(id);return!has(id)?'Add to cart':i&&qty(id)>=max(i.v)?'In cart':'Add another'};

const set=(id,q)=>{const i=info(id),l=lines.find(l=>l.id==id);q=Math.max(0,Math.min(q,i?max(i.v):q));if(!q)lines=lines.filter(l=>l.id!=id);else if(l)l.q=q;else lines.push({id,q});write();draw()};
function add(id){const i=info(id);if(!i||!can(i.v))return;if(qty(id)>=max(i.v)){open();return}set(id,qty(id)+1);
 say.textContent=`Added ${i.r.title} to your cart. ${count()} in the cart.`;if(btn){btn.classList.remove('bump');void btn.offsetWidth;btn.classList.add('bump')}}
function open(){msg.textContent='';draw();if(!dlg.open)dlg.showModal();SW.lenis?.stop()}
function close(){if(dlg.open)dlg.close()}
dlg.addEventListener('close',()=>SW.lenis?.start());
dlg.addEventListener('click',e=>{if(e.target==dlg||e.target.closest('[data-close]'))close();const li=e.target.closest('li[data-id]');if(!li)return;const id=li.dataset.id;
 if(e.target.closest('[data-rm]')){set(id,0);(go.disabled?$('.x',dlg):go).focus()}else{const b=e.target.closest('[data-q]');if(b){set(id,qty(id)+ +b.dataset.q);$(`li[data-id="${CSS.escape(id)}"] [data-q="${b.dataset.q}"]`,ls)?.focus()}}});
document.addEventListener('click',e=>{const b=e.target.closest('[data-add]');if(b){e.preventDefault();add(b.dataset.add)}});
btn?.addEventListener('click',open);

/* ---- checkout ----
   Square's payment page has no way back to the shop, so it opens in a new tab and this tab stays on the shop.
   The tab is opened straight away, during the click, so phones and popup blockers allow it; Square's address follows. */
let waiting=false;const THANKS='<p><strong>Thanks, your order is in.</strong> Square emails your receipt, and we’ll message you to set a pickup time.</p>';
const opened=()=>{waiting=true;msg.innerHTML=`<p><strong>Square checkout is open in a new tab.</strong> Finish paying there.</p><p style="margin-top:8px">Want more? Keep shopping here, then press Check out again so the new things are in your order.</p><p class="acts" style="margin-top:14px"><a class="btn alt" href="#shop" data-close>Keep shopping</a></p>`;msg.focus()};
const send=(tab,url)=>{if(tab&&!tab.closed){tab.location.href=url;opened()}else location.href=url}; // blocked: go in this tab
const blank=()=>{let t=null;try{t=window.open('','_blank');if(t){t.opener=null;t.document.title='Opening Square…';t.document.body.style.font='18px system-ui,sans-serif';t.document.body.textContent='Opening Square checkout…'}}catch(e){}return t};
go.addEventListener('click',async()=>{const g=good();if(!g.length)return;msg.textContent='';
 if(!endpoint){ // no worker yet: one item can use its own link, several get a link each
  if(g.length==1&&g[0].q==1&&safe(info(g[0].id).v.url)){send(blank(),info(g[0].id).v.url);return}
  msg.innerHTML=`<p>Pay for each one on its own Square page:</p><ul>${g.map(l=>{const{r,v}=info(l.id);return`<li><a href="${esc(safe(v.url)||'#')}" target="_blank" rel="noopener">${esc(r.title)}${v.name?', '+esc(v.name):''}</a></li>`}).join('')}</ul>`;msg.focus();return}
 go.disabled=true;go.textContent='Opening Square…';const tab=blank();
 try{const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:g.map(l=>({id:l.id,quantity:l.q}))})});
  const d=await r.json().catch(()=>({}));
  if(r.ok&&safe(d.url)){send(tab,d.url);go.textContent='Check out with Square';go.disabled=false;return}
  tab?.close();
  if(r.status==409&&Array.isArray(d.problems)){for(const p of d.problems){const i=info(p.id);if(i){i.v.quantity=p.available;if(!p.available)i.v.available=false}set(p.id,p.available?Math.min(qty(p.id),p.available):qty(p.id))}
   msg.textContent=(d.error||'Some things just sold.')+' Your cart is updated; check it over and try again.'}
  else msg.textContent=d.error||'Square didn’t answer. Please try again in a minute.'}
 catch(e){tab?.close();msg.textContent='Couldn’t reach the checkout. Check your connection and try again.'}
 go.textContent='Check out with Square';go.disabled=!good().length;msg.focus()});

/* ---- back from Square after paying ---- */
const back=new URLSearchParams(location.search).has('paid');
if(back){lines=[];write();history.replaceState(null,'',location.pathname+location.hash)}

SW.data.then(({config,records,sample:s})=>{endpoint=safe(config.checkoutUrl)||'';sample=s;ready=true;
 by=new Map(records.flatMap(r=>(r.variants||[]).filter(v=>v&&v.id).map(v=>[String(v.id),{r,v}])));
 draw();
 if(back){open();msg.innerHTML=THANKS;$('.cart-empty .lead',dlg).textContent='Your order is in.'}
}).catch(()=>{});
// paid in the Square tab: that tab empties the cart, and this one says thanks
addEventListener('storage',e=>{if(e.key!=KEY)return;lines=read();draw();if(waiting&&!lines.length){waiting=false;msg.innerHTML=THANKS;$('.cart-empty .lead',dlg).textContent='Your order is in.'}});
return{add,has,can,label,open,close,count,refresh:draw}})();
