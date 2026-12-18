/* Street Wax kit: routing, stock, sleeves, melting type, drips, 3D stage, the corner record. */
const SW=(()=>{
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
// phones and small tablets get a lighter 3D setup (no edge smoothing, simpler shine), same look at a glance
const lite=matchMedia('(pointer:coarse)').matches&&Math.max(screen.width,screen.height)<1100;
const cl=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),lerp=(a,b,t)=>a+(b-a)*t;
const seg=(p,a,b)=>cl((p-a)/(b-a)),ease=t=>t*t*(3-2*t);           // seg: progress of p between a and b
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pages={},PAGES=['home','shop','sell','care','about','pickup'];let at=null;
/* ---- data: same two files the Square sync writes ---- */
// opened straight from a folder, browsers block fetch, so index.html also carries a copy
const load=(u,k)=>fetch(u).then(r=>r.ok?r.json():Promise.reject(r.status)).catch(e=>{const f=$('#fallback');if(f)return JSON.parse(f.textContent)[k];throw e});
const data=Promise.all([load('config.json','config'),load('data/records.json','stock')]).then(([config,stock])=>({config,stock,records:stock.records,sample:!!stock.sample}));
const money=c=>new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD'}).format(c/100);
const hash=s=>{let h=2166136261;for(const c of String(s))h=Math.imul(h^c.charCodeAt(0),16777619);h=Math.imul(h^h>>>16,2246822507);h=Math.imul(h^h>>>13,3266489909);return(h^h>>>16)>>>0};
/* ---- sleeves: real photo if Square has one, otherwise drawn art, always the same for the same record ---- */
const INK=[['#1f3df0','#ffcf24','#fff'],['#ff5436','#141414','#ffb9cf'],['#00734a','#ffb9cf','#ffcf24'],['#c7b5ff','#4d14b8','#ff5436'],['#141414','#ffcf24','#ff5436'],['#ffb9cf','#1f3df0','#fff'],['#ffcf24','#ff5436','#141414'],['#4d14b8','#ffcf24','#ffb9cf'],['#c7b5ff','#ff5436','#1f3df0'],['#ff5436','#ffcf24','#4d14b8']];
const rng=s=>()=>((s=Math.imul(s^s>>>15,2246822519)+0x9e3779b9|0)>>>0)/4294967296;
const ART=[
 (b,c,r)=>[130,104,78,52,26].map((q,i)=>`<circle cx="${60+r*180}" cy="170" r="${q}" fill="${i%2?b:c}"/>`).join(''),
 (b,c,r)=>Array.from({length:9},(_,i)=>`<path d="M-20 ${90+i*26}C80 ${30+i*26+r*60} 180 ${170+i*26-r*60} 320 ${80+i*26}" stroke="${i%3?b:c}" stroke-width="13" fill="none"/>`).join(''),
 (b,c,r)=>Array.from({length:16},(_,i)=>`<path d="M150 185L${150+320*Math.cos(i*.3927)} ${185+320*Math.sin(i*.3927)}L${150+320*Math.cos(i*.3927+.2)} ${185+320*Math.sin(i*.3927+.2)}Z" fill="${b}"/>`).join('')+`<circle cx="150" cy="185" r="${38+r*30}" fill="${c}"/>`,
 (b,c,r)=>Array.from({length:30},(_,i)=>`<rect x="${i%6*50}" y="${80+(i/6|0)*50}" width="50" height="50" fill="${(i+(i/6|0))%2?b:'none'}"/>`).join('')+`<circle cx="${75+(r*3|0)*50}" cy="205" r="50" fill="${c}"/>`,
 (b,c,r)=>`<path d="M0 300V${190+r*40}C60 ${130+r*40} 90 250 150 190S250 120 300 180V300Z" fill="${b}"/><circle cx="${90+r*130}" cy="120" r="42" fill="${c}"/>`,
 (b,c,r)=>Array.from({length:12},(_,i)=>`<rect x="${i*25+4}" y="${300-(50+((r*97*(i+3))%1)*170)}" width="17" height="230" rx="8" fill="${i%4==1?c:b}"/>`).join(''),
 (b,c,r)=>`<path d="M150 88c70 0 110 50 110 110S214 320 150 320 40 262 40 198 80 88 150 88Z" fill="${b}"/><path d="M75 190q32-30 64 0M161 190q32-30 64 0M105 240q45 ${30+r*20} 90 0" stroke="${c}" stroke-width="13" stroke-linecap="round" fill="none"/>`,
 (b,c,r)=>`<path d="M0 300L110 95 190 300Z" fill="${b}"/><path d="M120 300L${215+r*30} 130 330 300Z" fill="${c}"/>`];
const art=r=>{const h=hash(r.id+r.title),R=rng(h),[a,b,c]=INK[h%INK.length],t=esc(r.title),n=r.title.length;
 return `<svg viewBox="0 0 300 300" aria-hidden="true"><rect width="300" height="300" fill="${a}"/>${ART[(h>>>5)%ART.length](b,c,R())}<rect width="300" height="64" fill="${a}"/><g fill="${a=='#ffcf24'||a=='#fff'||a=='#ffb9cf'||a=='#c7b5ff'||a=='#ff5436'?'#141414':'#fff'}" font-family="Familjen Grotesk,Arial"><text x="14" y="31" font-size="${n>17?20:24}" font-weight="700" letter-spacing="-.6">${t}</text><text x="14" y="51" font-size="15">${esc(r.artist)}</text></g>${badge(r)}</svg>`};
const sleeve=r=>`<span class="sleeve">${r.image?`<img src="${esc(r.image)}" alt="" loading="lazy">`:art(r)}</span>`;
const paint=r=>INK[hash(r.id+r.title)%INK.length][1];
/* Vinyl comes out black, so nobody mistakes the drawing for a coloured pressing. Only a listing that names a colour
   gets one: a bracket in the title, "(Transparent Green)", "[Pink]", or "... vinyl" in the description, "opaque red vinyl".
   Brackets that are an album's name, "(Blue Album)", don't count. Gear keeps its drawing colours. */
const HUES=[['#c8202b','red|ruby|crimson|cherry|scarlet|rudolph'],['#ff8fbf','pink|rose|magenta|bubblegum'],['#f07a1a','orange|tangerine|peach|amber|sun ?core'],
 ['#ffcf24','yellow|lemon|banana|mustard'],['#d6a62c','gold|golden'],['#efe4c4','cream|custard|bone|ivory|beige|sand'],['#f2f2ee','white|pearl|milky'],
 ['#6b7a2a','olive|khaki'],['#00a37a','jade|emerald|teal|aqua|turquoise|seafoam|cyan'],['#2f9e57','green|lime|mint|jungle|forest'],
 ['#8cc8f0','sky|ice|baby blue|pastel blue'],['#2f6fe0','blue|navy|cobalt'],['#b9a3f0','lavender|lilac'],['#7a3fc4','purple|violet|grape|plum|indigo'],
 ['#7a4a2a','brown|coffee|cola|root ?beer|tan|bronze'],['#a7adb3','grey|gray|silver|smoke|concrete|ash|metallic|steel'],
 ['#d9dee2','clear|transparent|translucent|haze|crystal|glass'],['#141414','black|onyx|jet']].map(([c,w])=>[c,new RegExp(`\\b(?:${w})(?:s|ed|y)?\\b`,'i')]);
const COLOURED=/\b(?:colou?r(?:ed|s)?|splatter|marble[ds]?|swirl|glitter|glow|galaxy|neon|tie[ -]?dye|eco ?mix|recycled|picture disc)\b/i;
// a real colour beats "clear" ("Transparent Green" is green), and clear or any colour beats black ("Red & Black Marble")
const tint=s=>{let best=null,at=1e9,clear=false,black=false;for(const[c,re]of HUES){const m=s.match(re);if(!m)continue;if(c=='#141414'){black=true;continue}if(c=='#d9dee2'){clear=true;continue}if(m.index<at){at=m.index;best=c}}
 return best||(clear?'#d9dee2':COLOURED.test(s)?'any':black?'#141414':null)};
const vinylTint=r=>{
 for(const[,s]of String(r.title||'').matchAll(/[(\[]([^()\[\]]*)[)\]]/g)){if(/\balbum\b/i.test(s))continue;const t=tint(s);if(t)return t}
 for(const[,s]of String(r.description||'').matchAll(/((?:[\w'"’“”.-]+[\s\/&,+-]+){1,3})(?:vinyl|wax|pressing)\b/gi)){const t=tint(s);if(t)return t}
 return '#141414'};
const tints=new Map();
const waxOf=r=>{if(kindOf(r)!='vinyl')return paint(r);const k=r.id+'|'+r.title+'|'+r.description;if(!tints.has(k)){const t=vinylTint(r);tints.set(k,t=='any'?paint(r):t)}return tints.get(k)};
/* ---- what comes out of the sleeve: a record, a CD, a tape, or a drawing of the gear ---- */
const KINDS={vinyl:'Vinyl',cd:'CDs',cassette:'Cassettes',turntable:'Turntables',speakers:'Speakers',headphones:'Headphones',accessory:'Accessories'};
const kindOf=r=>KINDS[r?.kind]?r.kind:'vinyl';
const K='stroke="#141414" stroke-width="6" stroke-linejoin="round"',CF='style="fill:var(--c)"',star=(x,y,R,q)=>'M'+Array.from({length:10},(_,i)=>{const a=i*Math.PI/5-Math.PI/2,d=i%2?q:R;return`${(x+d*Math.cos(a)).toFixed(1)} ${(y+d*Math.sin(a)).toFixed(1)}`}).join('L')+'Z';
const GEAR={
 cassette:`<rect x="8" y="62" width="284" height="176" rx="14" ${CF} ${K}/><rect x="28" y="80" width="244" height="108" rx="8" fill="#fff" ${K}/><path d="M48 101h204" style="stroke:var(--c)" stroke-width="9" stroke-linecap="round"/><rect x="76" y="120" width="148" height="52" rx="26" fill="#141414"/><path d="M112 160h76" stroke="#7a3d14" stroke-width="10"/><circle cx="111" cy="146" r="19" fill="#fff"/><circle cx="189" cy="146" r="19" fill="#fff"/>${[111,189].map(x=>[0,1,2].map(i=>`<rect x="${x-3}" y="131" width="6" height="11" fill="#141414" transform="rotate(${i*120} ${x} 146)"/>`).join('')).join('')}<path d="M80 238l14-32h112l14 32" fill="#141414"/><circle cx="116" cy="224" r="6" fill="#fff"/><circle cx="184" cy="224" r="6" fill="#fff"/>${[[22,76],[278,76],[22,224],[278,224]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="4" fill="#141414"/>`).join('')}`,
 turntable:`<rect x="12" y="38" width="276" height="224" rx="16" ${CF} ${K}/><circle cx="126" cy="150" r="98" fill="#141414"/>${[84,70,56].map(q=>`<circle cx="126" cy="150" r="${q}" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="2"/>`).join('')}<circle cx="126" cy="150" r="30" fill="#fff"/><circle cx="126" cy="150" r="5" fill="#141414"/><path d="M252 74L244 192L212 220" fill="none" stroke="#141414" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><circle cx="252" cy="74" r="20" fill="#fff" ${K}/><path d="M200 212l22 14-10 14-22-14Z" fill="#fff" ${K}/><circle cx="262" cy="236" r="10" fill="#fff" ${K}/><rect x="34" y="228" width="44" height="16" rx="8" fill="#fff" ${K}/>`,
 speakers:`<rect x="62" y="10" width="176" height="280" rx="16" ${CF} ${K}/><circle cx="150" cy="74" r="30" fill="#141414"/><circle cx="150" cy="74" r="12" fill="#fff"/><circle cx="150" cy="186" r="74" fill="#141414"/><circle cx="150" cy="186" r="56" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="4"/><circle cx="150" cy="186" r="24" fill="#fff"/><rect x="122" y="266" width="56" height="12" rx="6" fill="#141414"/>`,
 headphones:`<path d="M62 184V150a88 88 0 0 1 176 0v34" fill="none" stroke="#141414" stroke-width="22" stroke-linecap="round"/><path d="M62 150a88 88 0 0 1 176 0" fill="none" style="stroke:var(--c)" stroke-width="8" stroke-linecap="round"/><rect x="26" y="146" width="66" height="116" rx="28" ${CF} ${K}/><rect x="208" y="146" width="66" height="116" rx="28" ${CF} ${K}/><rect x="80" y="164" width="22" height="80" rx="11" fill="#141414"/><rect x="198" y="164" width="22" height="80" rx="11" fill="#141414"/><path d="M58 262q0 30 44 30" fill="none" stroke="#141414" stroke-width="5" stroke-linecap="round"/>`,
 accessory:`<path d="M150 12q-46 14-24 64" fill="none" stroke="#141414" stroke-width="5" stroke-linecap="round"/><path d="M150 40l76 52v170q0 14-14 14H88q-14 0-14-14V92Z" ${CF} ${K}/><circle cx="150" cy="86" r="13" fill="#fff" ${K}/><path d="${star(150,186,50,21)}" fill="#fff" ${K}/>`};
const disc=r=>{const k=kindOf(r);return`<i class="disc${k=='vinyl'?'':k=='cd'?' cd':' obj'}" data-k="${k}" style="--c:${waxOf(r)}">${GEAR[k]?`<svg viewBox="0 0 300 300" aria-hidden="true">${GEAR[k]}</svg>`:''}</i>`};
const dress=(el,r)=>{const t=document.createElement('div');t.innerHTML=disc(r);const n=t.firstChild;el.className=n.className;el.dataset.k=n.dataset.k;el.style.setProperty('--c',waxOf(r));el.innerHTML=n.innerHTML};
const BADGE={cd:'CD',cassette:'TAPE',turntable:'TURNTABLE',speakers:'SPEAKERS',headphones:'HEADPHONES',accessory:'EXTRA'};
function badge(r){const k=kindOf(r),b=BADGE[k];if(!b)return'';const w=b.length*11+26;
 return(k=='cd'?'<rect width="18" height="300" fill="#141414" fill-opacity=".22"/><path d="M9 0V300" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>':'')+`<g transform="translate(${286-w} 254)"><rect width="${w}" height="32" rx="16" fill="#141414"/><text x="${w/2}" y="22" text-anchor="middle" fill="#fff" font-family="Familjen Grotesk,Arial" font-size="15" font-weight="700" letter-spacing=".6">${b}</text></g>`}
/* ---- scroll: one loop, smoothed, only for the page on screen ---- */
// Lenis gives mouse wheels and trackpads weighted, gliding scrolling; touch keeps the phone's own momentum.
let subs=[],sy=0,raf=0,lt=0,lenis=null,mt=0;
const host=el=>el.closest('[data-page]')?.dataset.page;
const measure=()=>{for(const s of subs){if(s.page&&s.page!==at){s.off=1;continue}s.off=0;const b=s.el.getBoundingClientRect();s.y=b.top+scrollY;s.h=b.height;s.k=-9}};
const tick=t=>{raf=0;const dt=lt?Math.min(.1,(t-lt)/1000):1/60;lt=t;sy+=(scrollY-sy)*(calm||lenis?1:1-Math.exp(-dt*11));if(Math.abs(scrollY-sy)<.4)sy=scrollY;const H=innerHeight;
 for(const s of subs){if(s.off)continue;const k=s.kind=='scrub'?cl((sy-s.y)/Math.max(1,s.h-H)):cl((sy+H-s.y)/Math.min(H*.62,Math.max(1,document.documentElement.scrollHeight-s.y)));if(k!==s.k){s.k=k;s.fn(k)}}
 if(sy!==scrollY)kick();else lt=0};
const kick=()=>{if(!raf)raf=requestAnimationFrame(tick)};
// layout changes (fonts, images, the iPhone toolbar) re-measure once things settle, not on every frame
const remeasure=()=>{clearTimeout(mt);mt=setTimeout(()=>{measure();kick()},120)};
const jump=y=>{if(lenis)lenis.scrollTo(y,{immediate:true,force:true});else scrollTo({top:y,behavior:'instant'})};
/* scrub(tallSection, fn): fn(0..1) while its sticky child is pinned. enter(el, fn): fn(0..1) as el rises to 62% up the screen. */
const scrub=(el,fn)=>{subs.push({el,fn,kind:'scrub',page:host(el)});measure();kick()};
const enter=(el,fn)=>{if(calm){fn(1);return}subs.push({el,fn,kind:'enter',page:host(el)});measure();kick()};
/* ---- 3D: SW.stage(canvas,{init(T,scene,cam,renderer){},frame(t,dt,size){}}) ; three.js loads only when needed ---- */
let T3;const three=()=>T3??=new Promise((ok,no)=>{if(window.THREE)return ok(window.THREE);const s=document.createElement('script');s.src='three.js';s.onload=()=>ok(window.THREE);s.onerror=no;document.head.append(s)});
async function stage(canvas,opt){const{fov=32}=opt,init=(...a)=>opt.init?.(...a),frame=(...a)=>opt.frame?.(...a);
 let T,ren;try{T=await three();await document.fonts.load('40px "Climate Crisis"');ren=new T.WebGLRenderer({canvas,alpha:true,antialias:!lite,powerPreference:'high-performance'})}catch(e){canvas.hidden=true;canvas.parentElement.classList.add('no3d');return null}
 ren.outputColorSpace=T.SRGBColorSpace;ren.toneMapping=T.NoToneMapping;
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(fov,1,.02,200);const pm=new T.PMREMGenerator(ren);scene.environment=pm.fromScene(new T.RoomEnvironment(),.04).texture;scene.environmentIntensity=.75;
 const page=host(canvas),size={w:0,h:0,port:false};let vis=true,last=0,id=0,cap=1,pr=0,acc=0,cnt=0;
 const fit=()=>{const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;size.w=w;size.h=h;size.port=w<h*.9;cap=Math.min(devicePixelRatio||1,lite?1.5:w<700?1.5:2);if(!pr||pr>cap)pr=cap;ren.setPixelRatio(pr);ren.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();draw(performance.now())};
 Object.assign(opt,{T,scene,cam,ren});await init(T,scene,cam,ren);
 scene.traverse(o=>{for(const m of[].concat(o.material||[])){if(lite&&m.isMeshPhysicalMaterial){m.clearcoat=0;m.anisotropy=0;m.sheen=0}for(const k of['map','bumpMap','normalMap','roughnessMap','alphaMap'])if(m[k]?.isTexture)ren.initTexture(m[k])}});
 try{await ren.compileAsync(scene,cam)}catch(e){}
 function draw(t){if(!size.w)return;const dt=Math.min(.05,(t-last)/1000||0);last=t;const use=frame(t/1000,dt,size);if(use!==false)ren.render(use?.scene||scene,use?.cam||cam)}
 // keep the frame rate up: render fewer pixels when frames take too long, more again if there is room
 const tune=gap=>{if(gap>100)return;acc+=gap;if(++cnt<40)return;const avg=acc/cnt;acc=cnt=0;const n=avg>21?Math.max(1,pr-.25):avg<12.5?Math.min(cap,pr+.25):pr;if(n!==pr){pr=n;ren.setPixelRatio(pr);ren.setSize(size.w,size.h,false)}};
 const loop=t=>{id=0;if(!vis||(page&&page!==at)){acc=cnt=0;return}const gap=last?t-last:0;draw(t);if(gap)tune(gap);id=requestAnimationFrame(loop)};const wake=()=>{if(!id)id=requestAnimationFrame(loop)};
 new ResizeObserver(fit).observe(canvas);new IntersectionObserver(e=>{vis=e[0].isIntersecting;if(vis)wake()}).observe(canvas);addEventListener('page:show',wake);fit();wake();canvas.classList.add('on');return{scene,cam,ren}}
/* A real-looking record. r=1 unit. Lies flat in XZ, faces +Y. Returns a Group; group.wax is the vinyl material (group.wax.color.set('#f00')). */
function labelTex(T,{bg='#fff',fg='#141414',top='Street Wax',bot='Side A'}={}){const c=document.createElement('canvas');c.width=c.height=512;const x=c.getContext('2d');x.fillStyle=bg;x.fillRect(0,0,512,512);x.fillStyle=fg;x.textAlign='center';x.font='58px "Climate Crisis"';const[a,b]=top.split(' ');x.fillText(a,256,140);if(b)x.fillText(b,256,194);x.font='700 34px "Familjen Grotesk"';x.fillText(bot,256,368);x.font='500 24px "Familjen Grotesk"';x.fillText('33⅓ rpm',256,404);x.lineWidth=5;x.strokeStyle=fg;x.beginPath();x.arc(256,256,240,0,7);x.stroke();const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t}
function record(T,{color='#1f3df0',label={},thick=.016}={}){
 const g=new T.Group(),S=160,ring=(r0,r1,n)=>{const p=[],u=[],ix=[],nn=[];for(let i=0;i<=n;i++)for(let j=0;j<=S;j++){const r=lerp(r0,r1,i/n),a=j/S*Math.PI*2;p.push(r*Math.cos(a),0,-r*Math.sin(a));nn.push(0,1,0);u.push(j/S,i/n)}for(let i=0;i<n;i++)for(let j=0;j<S;j++){const a=i*(S+1)+j,b=a+S+1;ix.push(a,b,a+1,b,b+1,a+1)}const q=new T.BufferGeometry();q.setAttribute('position',new T.Float32BufferAttribute(p,3));q.setAttribute('normal',new T.Float32BufferAttribute(nn,3));q.setAttribute('uv',new T.Float32BufferAttribute(u,2));q.setIndex(ix);return q};
 const c=document.createElement('canvas');c.width=4;c.height=1024;const x=c.getContext('2d');for(let i=0;i<1024;i++){const f=i/1024,gap=[.19,.36,.55,.73].some(k=>Math.abs(f-k)<.004)||f<.07||f>.975,v=gap?215:(i%3==0?70:i%3==1?150:205);x.fillStyle=`rgb(${v},${v},${v})`;x.fillRect(0,1023-i,4,1)}
 const tx=new T.CanvasTexture(c);tx.wrapS=tx.wrapT=T.RepeatWrapping;tx.anisotropy=16;
 const wax=new T.MeshPhysicalMaterial({color,roughness:.34,metalness:.02,anisotropy:lite?0:.92,anisotropyRotation:0,bumpMap:tx,bumpScale:.5,clearcoat:lite?0:.35,clearcoatRoughness:.22,envMapIntensity:.72});
 for(const s of[1,-1]){const m=new T.Mesh(ring(.335,1,2),wax);m.position.y=s*thick/2;if(s<0)m.rotation.x=Math.PI;g.add(m);const l=new T.Mesh(ring(.024,.335,1),new T.MeshStandardMaterial({map:labelTex(T,{...label,bot:s>0?(label.bot||'Side A'):'Side B'}),roughness:.7}));const uv=l.geometry.attributes.uv,ps=l.geometry.attributes.position;for(let i=0;i<uv.count;i++)uv.setXY(i,.5+ps.getX(i)/.67,.5-ps.getZ(i)/.67);l.position.y=s*(thick/2+.0012);if(s<0)l.rotation.x=Math.PI;g.add(l)}
 const e=new T.Mesh(new T.CylinderGeometry(1,1,thick,S,1,true),wax);g.add(e);g.wax=wax;return g}
/* ---- drips: put <div class="drip" data-c="var(--wax)"></div> last inside a .band (colour of that band) ---- */
function drips(root){$$('.drip:not([data-on])',root).forEach(d=>{d.dataset.on=1;const R=rng(hash(root.dataset?.page+d.dataset.c+$$('.drip').indexOf(d))),n=innerWidth<700?5:10,W=1000/n,L=Array.from({length:n},()=>.15+R()*.85);
 d.innerHTML=`<svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path fill="${d.dataset.c}"/></svg>`;d.setAttribute('aria-hidden','true');const p=$('path',d);
 const draw=k=>{let s='M0 0';for(let i=0;i<n;i++){const x=i*W,y=6+L[i]*94*k,a=W*.2,b=W*.6;s+=`C${x+a*.6} 0 ${x+a} 2 ${x+a} ${Math.min(10,y*.5)}V${y-6}C${x+a} ${y+2} ${x+b} ${y+2} ${x+b} ${y-6}V${Math.min(10,y*.5)}C${x+b} 2 ${x+b+a*.4} 0 ${x+W} 0`}p.setAttribute('d',s+'Z')};draw(calm?.6:0);if(!calm)enter(d,k=>draw(ease(k)))})}
const melt=(el,v)=>{const q=Math.round(v/(lite?3:2))*(lite?3:2);if(el._m!==q){el._m=q;el.style.setProperty('--melt',q)}};
/* .melt headings start runny and set solid as they rise; add data-solid to opt out (do that for first-screen h1 you animate yourself) */
const melts=root=>$$('.melt:not([data-solid])',root).forEach(el=>enter(el,k=>melt(el,1979+58*(1-seg(k,.1,.85)))));
/* ---- routing: #shop etc. ---- */
const page=(name,o)=>{pages[name]=o};
function go(first){const h=location.hash.slice(1),name=PAGES.includes(h)?h:(h&&!first?null:'home');if(!name||name===at)return;
 if(at)pages[at]?.hide?.();at=name;document.body.dataset.at=name;$$('[data-page]').forEach(m=>m.hidden=m.dataset.page!==name);$$('.top nav a').forEach(a=>a.getAttribute('href')=='#'+name?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
 $('.top nav').classList.remove('open');$('.menu-b').setAttribute('aria-expanded','false');jump(0);sy=0;
 const m=$(`[data-page=${name}]`),t={home:'Street Wax Records',shop:'The crates',sell:'Sell your records',care:'Care and setup',about:'About',pickup:'Pickup and contact'}[name];document.title=name=='home'?t:t+' | Street Wax Records';
 if(!m.dataset.on){m.dataset.on=1;pages[name]?.init?.(m);melts(m);drips(m)}pages[name]?.show?.(m);dispatchEvent(new CustomEvent('page:show',{detail:name}));measure();kick()}
/* ---- corner record: an original little loop made in the browser, no audio files ---- */
let ac,timer,playing=false;const subsPlay=[];
function play(on=!playing){playing=on;const b=$('.spin');b.setAttribute('aria-pressed',on);$('span',b).textContent=on?'Playing. Tap to stop':'Drop the needle';subsPlay.forEach(f=>f(on));if(!on){clearInterval(timer);ac?.suspend();return}
 try{if(!ac){ac=new AudioContext();const out=ac.createGain();out.gain.value=.5;const lp=ac.createBiquadFilter();lp.type='lowpass';lp.frequency.value=5200;lp.connect(out);out.connect(ac.destination);const nb=ac.createBuffer(1,ac.sampleRate*3,ac.sampleRate),nd=nb.getChannelData(0);for(let i=0;i<nd.length;i++)nd[i]=(Math.random()-.5)*.012+(Math.random()<.00012?(Math.random()-.5)*.7:0);const n=ac.createBufferSource();n.buffer=nb;n.loop=true;n.connect(out);n.start();ac.bus=lp;ac.noise=nb;ac.step=0}ac.resume();ac.next=ac.currentTime+.35;
 const v=(type,f,t,d,g,f2)=>{const o=ac.createOscillator(),a=ac.createGain();o.type=type;o.frequency.setValueAtTime(f,t);if(f2)o.frequency.exponentialRampToValueAtTime(f2,t+d*.5);a.gain.setValueAtTime(0,t);a.gain.linearRampToValueAtTime(g,t+.012);a.gain.exponentialRampToValueAtTime(.0008,t+d);o.connect(a);a.connect(ac.bus);o.start(t);o.stop(t+d+.02)},hat=(t,g,fq)=>{const s=ac.createBufferSource(),b=ac.createBuffer(1,3000,ac.sampleRate),x=b.getChannelData(0);for(let i=0;i<3000;i++)x[i]=(Math.random()*2-1)*(1-i/3000)**3;s.buffer=b;const h=ac.createBiquadFilter(),a=ac.createGain();h.type='bandpass';h.frequency.value=fq;a.gain.value=g;s.connect(h);h.connect(a);a.connect(ac.bus);s.start(t)};
 const N=m=>440*2**((m-69)/12),CH=[[57,60,64,67],[50,57,60,65],[55,59,62,65],[48,55,59,64]],B=[33,38,31,36];
 timer=setInterval(()=>{while(ac.next<ac.currentTime+.3){const s=ac.step%16,bar=(ac.step/16|0)%4,t=ac.next+(s%2?.026:0);if(s==0||s==7||s==10)v('sine',120,t,.28,.7,44);if(s==4||s==12)hat(t,1.1,1700);if(s%2==0)hat(t,.28,8200);if(s==0||s==6)CH[bar].forEach(m=>v('triangle',N(m),t,s?.5:.95,.085));if([0,3,8,11].includes(s))v('sine',N(B[bar]+(s==11?12:0)),t,.3,.42);if(s==14&&bar%2)v('triangle',N(CH[bar][3]+12),t,.5,.07);ac.step++;ac.next+=60/82/4}},90)}catch(e){playing=false}}
/* ---- boot ---- */
function boot(){data.then(({config:c,sample})=>{$$('[data-c-text]').forEach(e=>e.textContent=c[e.dataset.cText]||'');$$('[data-sample]').forEach(e=>e.hidden=!sample);measure()}).catch(console.error);
 const mb=$('.menu-b'),nv=$('.top nav');mb.onclick=()=>mb.setAttribute('aria-expanded',nv.classList.toggle('open'));addEventListener('keydown',e=>{if(e.key=='Escape'&&nv.classList.contains('open')){nv.classList.remove('open');mb.setAttribute('aria-expanded','false');mb.focus()}});
 nv.addEventListener('click',e=>{if(e.target.closest('a')){nv.classList.remove('open');mb.setAttribute('aria-expanded','false')}});
 if(!calm&&window.Lenis){$$('.rail,.strip').forEach(e=>e.setAttribute('data-lenis-prevent-horizontal',''));
  lenis=new Lenis({autoRaf:true,lerp:.085,smoothWheel:true,syncTouch:false,prevent:n=>n.tagName=='TEXTAREA'||n.tagName=='SELECT'});lenis.on('scroll',kick)}
 const sp=$('.spin'),disc=$('i',sp);sp.onclick=()=>play();if(!calm){let a=0,ls=0;const turn=()=>{a+=(playing?3.3:.15)+(scrollY-ls)*.25;ls=scrollY;disc.style.transform=`rotate(${(a%360).toFixed(1)}deg)`;requestAnimationFrame(turn)};turn()}
 const big=$('.foot .big');if(!calm)enter(big,k=>melt(big,1979+66*seg(k,.25,1)));
 addEventListener('scroll',kick,{passive:true});addEventListener('resize',remeasure);new ResizeObserver(remeasure).observe(document.body);addEventListener('hashchange',()=>go());document.fonts.ready.then(()=>{measure();kick()});go(true);
 const pre=()=>three().catch(()=>{});addEventListener('load',()=>window.requestIdleCallback?requestIdleCallback(pre,{timeout:2500}):setTimeout(pre,1200),{once:true})}
return{$,$$,jump,lite,melt,get lenis(){return lenis},calm,cl,lerp,seg,ease,esc,data,money,hash,sleeve,waxOf,disc,dress,kindOf,KINDS,scrub,enter,stage,three,record,labelTex,page,play,onPlay:f=>subsPlay.push(f),boot,get at(){return at},get playing(){return playing}}})();
