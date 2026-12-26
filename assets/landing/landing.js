
(()=>{
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)), lerp=(a,b,t)=>a+(b-a)*t;
const seg=(p,a,b)=>clamp((p-a)/(b-a)), ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2, out=t=>1-Math.pow(1-t,3);
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- QR encoder (byte mode, level M, versions 1-6) ---------- */
function qrMatrix(text){
 const data=[...new TextEncoder().encode(text)].slice(0,106);
 const T=[[16,10,1],[28,16,1],[44,26,1],[64,18,2],[86,24,2],[108,16,4]];
 let v=1;while(data.length+2>T[v-1][0])v++;
 const [dc,ec,nb]=T[v-1],n=17+4*v;
 let bits='0100'+data.length.toString(2).padStart(8,'0')+data.map(b=>b.toString(2).padStart(8,'0')).join('');
 bits+='0'.repeat(Math.min(4,dc*8-bits.length));bits+='0'.repeat((8-bits.length%8)%8);
 const cw=(bits.match(/.{8}/g)||[]).map(b=>parseInt(b,2));for(let p=0;cw.length<dc;p^=1)cw.push(p?17:236);
 const EXP=[],LOG=[];for(let i=0,x=1;i<255;i++){EXP[i]=x;LOG[x]=i;x<<=1;if(x&256)x^=285}
 const mul=(a,b)=>a&&b?EXP[(LOG[a]+LOG[b])%255]:0;
 let gen=[1];for(let i=0;i<ec;i++){const g=[...gen,0];for(let j=1;j<g.length;j++)g[j]^=mul(gen[j-1],EXP[i]);gen=g}
 const per=dc/nb,blocks=[],eccs=[];
 for(let b=0;b<nb;b++){const d=cw.slice(b*per,(b+1)*per),r=[...d,...Array(ec).fill(0)];
  for(let i=0;i<d.length;i++){const f=r[i];if(f)for(let j=1;j<gen.length;j++)r[i+j]^=mul(gen[j],f)}
  blocks.push(d);eccs.push(r.slice(per))}
 const all=[];for(let i=0;i<per;i++)blocks.forEach(b=>all.push(b[i]));for(let i=0;i<ec;i++)eccs.forEach(b=>all.push(b[i]));
 const M=[...Array(n)].map(()=>Array(n).fill(null));
 const set=(r,c,v)=>{if(r>=0&&c>=0&&r<n&&c<n)M[r][c]=v?1:0};
 for(const [R,C] of [[0,0],[0,n-7],[n-7,0]])for(let r=-1;r<8;r++)for(let c=-1;c<8;c++){const k=Math.max(Math.abs(r-3),Math.abs(c-3));set(R+r,C+c,k!==2&&k!==4)}
 if(v>1){const a=n-7;for(let r=-2;r<3;r++)for(let c=-2;c<3;c++)set(a+r,a+c,Math.max(Math.abs(r),Math.abs(c))!==1)}
 for(let i=8;i<n-8;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
 let d=0;let r0=d<<10;for(let i=14;i>=10;i--)if(r0>>i&1)r0^=0x537<<(i-10);
 const fmt=((d<<10)|r0)^0x5412,fb=i=>fmt>>i&1;
 for(let i=0;i<15;i++){
  set(i<6?i:i<8?i+1:n-15+i,8,fb(i));
  set(8,i<8?n-1-i:i<9?15-i:14-i,fb(i))}
 set(n-8,8,1);
 let k=0,up=true;
 for(let c=n-1;c>0;c-=2){if(c===6)c--;
  for(let i=0;i<n;i++){const r=up?n-1-i:i;for(let j=0;j<2;j++){const x=c-j;if(M[r][x]!==null)continue;
   let bit=k<all.length*8?(all[k>>3]>>(7-(k&7)))&1:0;k++;if((r+x)%2===0)bit^=1;M[r][x]=bit}}
  up=!up}
 return M;
}
window.__qr=qrMatrix;

/* ---------- hero ---------- */
const hero=$('#hero'),hpin=$('#hpin'),shot=$('#shot'),htag=$('#htag'),photo=$('#photo'),copy=$('#copy'),strip=$('#strip'),
 toast=$('#toast'),hint=$('#hint'),brk=$('#brk'),beam=$('#beam'),pulse=$('#pulse'),purple=$('#purple'),ph1=$('#phone1'),
 words=$$('#purple h2 span'),psub=$('#purple p'),ringimg=$('#ringimg');
/* tag position inside the 1956x1188 photo */
const TAG={x:921.5,y:968.7,w:152,h:256,a:17.2};
const RING={x:905,y:738,w:112,h:152};
let G={};
function layoutHero(){
 const vw=hpin.clientWidth,vh=hpin.clientHeight;
 const s=shot.offsetWidth/1956,left=shot.offsetLeft,top=shot.offsetTop;
 const bigH=Math.min(vh*.72,vw*.8*TAG.h/TAG.w);
 const k=bigH/TAG.h;                       /* css px per photo px at full zoom */
 G={vw,vh,cx:left+TAG.x*s,cy:top+TAG.y*s,s,k};
 htag.style.width=TAG.w*k+'px';htag.style.height=TAG.h*k+'px';
 /* ring cut from the photo, placed in the tag's own (unrotated) space */
 const a=-TAG.a*Math.PI/180,dx=RING.x+RING.w/2-TAG.x,dy=RING.y+RING.h/2-TAG.y;
 const rx=dx*Math.cos(a)-dy*Math.sin(a),ry=dx*Math.sin(a)+dy*Math.cos(a);
 Object.assign(ringimg.style,{width:RING.w*k+'px',height:RING.h*k+'px',left:(TAG.w/2+rx-RING.w/2)*k+'px',top:(TAG.h/2+ry-RING.h/2)*k+'px',rotate:-TAG.a+'deg'});
}
function heroRender(p){
 const {vw,vh,cx,cy,s,k}=G; if(!k)return;
 const z=ease(seg(p,.1,.52));
 const sc=Math.pow(k/s,z);                  /* exponential zoom feels linear */
 const tx=(vw/2-cx)*out(z),ty=(vh/2-cy)*out(z),rot=-TAG.a*z;
 shot.style.transform=`translate(${tx}px,${ty}px) rotate(${rot}deg) scale(${sc})`;
 photo.style.filter=z>0.01?`blur(${(z*z*2.2).toFixed(2)}px) brightness(${1-z*.3})`:'';
 const ts=s*sc/k,ang=TAG.a*(1-z);
 htag.style.transform=`translate(${cx+tx}px,${cy+ty}px) rotate(${ang}deg) scale(${ts}) translate(-50%,-50%)`;
 const dk=ease(seg(p,.19,.36));
 hpin.style.backgroundColor=`rgb(${Math.round(lerp(248,13,dk))},${Math.round(lerp(245,12,dk))},${Math.round(lerp(244,17,dk))})`;
 const c=seg(p,0,.14);
 copy.style.opacity=1-c;copy.style.translate=`0 ${-c*90}px`;copy.style.visibility=c>=1?'hidden':'';
 hint.style.opacity=.55*(1-seg(p,0,.05));
 strip.style.translate=`0 ${ease(seg(p,.04,.22))*105}%`;
 const b=out(seg(p,.08,.28));
 brk.style.opacity=Math.min(1,b*1.6)*(1-seg(p,.56,.62));brk.style.scale=lerp(1.9,1,b);
 pulse.style.display=p>.09?'none':'';
 const sl=seg(p,.36,.58);
 beam.style.opacity=sl>0&&sl<1?1:0;beam.style.top=lerp(28,72,.5-.5*Math.cos(sl*Math.PI*3))+'%';
 const to=out(seg(p,.4,.48))*(1-seg(p,.6,.66));
 toast.style.opacity=to;toast.style.translate=`0 ${(1-to)*30}px`;
 const r=ease(seg(p,.57,.73));
 purple.style.clipPath=`circle(${r*150}% at 50% 50%)`;
 purple.style.visibility=r>0?'visible':'hidden';
 words.forEach((w,i)=>{const t=out(seg(p,.68+i*.055,.76+i*.055));w.style.opacity=t;w.style.translate=`0 ${(1-t)*60}px`});
 psub.style.opacity=seg(p,.84,.9);
 const f=out(seg(p,.7,.9));ph1.style.translate=`0 ${(1-f)*vh*.8}px`;ph1.style.rotate=lerp(14,-4,f)+'deg';
}

/* ---------- marquee ---------- */
const m1=$('#m1'),m2=$('#m2');
const fill=(el,arr)=>el.innerHTML=Array(4).fill(arr).flat().map(w=>`<span>${w}</span>`).join('');
fill(m1,['ключи','рюкзаки','чемоданы','наушники','ноутбуки']);
fill(m2,['велосипеды','сумки','куртки','камеры','самокаты']);
let marq=0;
function marqueeTick(){
 const y=scrollY; marq+=(y-marq)*.09;
 const w1=m1.scrollWidth/4,w2=m2.scrollWidth/4;
 m1.style.translate=`${-((marq*.45)%w1)}px 0`;
 m2.style.translate=`${-w2+((marq*.45)%w2)}px 0`;
 return Math.abs(y-marq)>.5;
}

/* ---------- manifest ---------- */
const man=$('#man');
man.innerHTML=man.textContent.split(' ').map(w=>`<span class="${/(легко|написать|вам,)/.test(w)?'hl':''}">${w}</span>`).join(' ');
const mw=$$('span',man);
const aboutRender=p=>{const n=Math.round(seg(p,0,.82)*mw.length);mw.forEach((w,i)=>w.classList.toggle('on',i<n))};

/* ---------- spin ---------- */
const FR=["assets/landing/img/7a1d03be9b.webp","assets/landing/img/f4a62c1bec.webp","assets/landing/img/e93dd3b985.webp","assets/landing/img/03dbdd784d.webp","assets/landing/img/7f5d223977.webp","assets/landing/img/7242ebcd3b.webp","assets/landing/img/e206b7330b.webp","assets/landing/img/297b96f9c7.webp","assets/landing/img/45ba5ed9b5.webp","assets/landing/img/42a561b5a8.webp","assets/landing/img/11f5b32165.webp","assets/landing/img/67be2f101c.webp","assets/landing/img/35e5eb9727.webp","assets/landing/img/d01234b0b4.webp","assets/landing/img/3b967045ec.webp","assets/landing/img/7f652b2378.webp","assets/landing/img/7074fa66ce.webp","assets/landing/img/faa3943d7b.webp","assets/landing/img/0b33d2ac9e.webp","assets/landing/img/a5cc07f9c9.webp","assets/landing/img/10e0855b79.webp","assets/landing/img/fdb275ea8f.webp","assets/landing/img/c286a19f43.webp","assets/landing/img/b2032ab94e.webp"];
const cv=$('#cv'),cx2=cv.getContext('2d'),calls=$$('.call'),meter=$('#meter');
const imgs=FR.map(src=>{const i=new Image();i.src=src;return i});
let spinP=0;
function spinRender(p){
 spinP=p;const N=imgs.length,f=seg(p,.06,.94)*N,i=Math.floor(f)%N,j=(i+1)%N,t=f-Math.floor(f);
 if(imgs[i].complete&&imgs[i].naturalWidth){cx2.globalAlpha=1;cx2.drawImage(imgs[i],0,0,720,720);
  if(imgs[j].complete&&imgs[j].naturalWidth&&t>.35){cx2.globalAlpha=(t-.35)/.65*.6;cx2.drawImage(imgs[j],0,0,720,720);cx2.globalAlpha=1}}
 cv.style.scale=lerp(.82,1,out(seg(p,0,.12)));
 [.1,.3,.5,.72].forEach((a,i)=>calls[i].classList.toggle('on',p>a));
 meter.style.width=seg(p,.06,.94)*100+'%';
}
imgs[0].onload=()=>spinRender(spinP);

/* ---------- products ---------- */
const PRODUCTS=[
 ['Металлическая бирка','Прочная и долговечная','assets/landing/img/14c422c067.webp','Для ключей, рюкзаков и всего, что носите каждый день. Крепится на кольцо.'],
 ['Пластиковая бирка','Лёгкая и универсальная','assets/landing/img/6f35597071.webp','Почти не чувствуется на связке. Контрастный код на матовом чёрном.'],
 ['Текстильная бирка','Для одежды и рюкзаков','assets/landing/img/3b79f39afe.webp','Мягкая нашивка с петлёй: не гремит и не царапает.'],
 ['QR-наклейка','Для любых поверхностей','assets/landing/img/774f26af28.webp','Для ноутбука, шлема, кейса — туда, где бирку не повесить.'],
 ['GPS-трекер','Отслеживайте местоположение вещей','assets/landing/img/0302b513be.webp','Для вещей, за которыми важно следить на расстоянии.'],
 ['Bluetooth-трекер','Быстрый поиск рядом с вами','assets/landing/img/465d48396f.webp','Помогает найти ключи или сумку, когда они где-то рядом.']];
const track=$('#track');
PRODUCTS.forEach(([n,s,src,long])=>{
 const b=document.createElement('button');b.className='card';
 b.innerHTML=`<div class="im"><img src="${src}" alt="${n}"></div><div class="row"><div><h3>${n}</h3><p>${s}</p></div><span class="go"><svg class="ico"><use href="#i-arrow"/></svg></span></div>`;
 b.onclick=()=>{$('#pd-img').src=src;$('#pd-img').alt=n;$('#pd-name').textContent=n;$('#pd-text').textContent=long;$('#dl-prod').showModal()};
 if(!reduced){
  b.onpointermove=e=>{if(e.pointerType!=='mouse')return;const r=b.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
   b.style.transform=`perspective(900px) rotateY(${(x-.5)*10}deg) rotateX(${(.5-y)*8}deg) translateY(-8px)`;b.style.setProperty('--mx',x*100+'%');b.style.setProperty('--my',y*100+'%')};
  b.onpointerleave=()=>b.style.transform='';
  b.style.transition='transform .35s cubic-bezier(.2,.8,.15,1),box-shadow .4s';
 }
 track.appendChild(b);
});
const shopEl=$('#shop'),rail=$('#rail');
const shopRender=p=>{if(reduced)return;const d=Math.max(0,track.scrollWidth-innerWidth);const q=seg(p,.04,.96);track.style.translate=`${-d*q}px 0`;rail.style.width=lerp(8,100,q)+'%'};

/* ---------- how ---------- */
const steps=$$('#steps li'),pages=$$('#phone2 .page'),typed=$('#typed'),msgs=$$('#phone2 .msg'),qr2=$('#qr2'),phone2=$('#phone2');
const QR=qrMatrix('Чёрный рюкзак — нашёл? верни');
const order=(()=>{const n=QR.length,a=[];for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(QR[r][c])a.push([r,c,((r*37+c*91)%101)/101]);return a.sort((x,y)=>x[2]-y[2])})();
let lastQ=-1;
function drawQR2(t){
 const q=Math.round(t*order.length);if(q===lastQ)return;lastQ=q;
 const g=qr2.getContext('2d'),s=qr2.width/QR.length;g.clearRect(0,0,qr2.width,qr2.height);g.fillStyle='#111013';
 for(let i=0;i<q;i++){const [r,c]=order[i];g.fillRect(Math.floor(c*s),Math.floor(r*s),Math.ceil(s),Math.ceil(s))}
}
function howRender(p){
 const idx=p<.33?0:p<.64?1:2;
 steps.forEach((li,i)=>{li.classList.toggle('on',i===idx);li.style.setProperty('--f',i===idx?seg(p,[0,.33,.64][i],[.33,.64,1][i]):i<idx?1:0)});
 pages.forEach((e,i)=>{e.classList.toggle('off-r',i>idx);e.classList.toggle('off-l',i<idx)});
 const name='Чёрный рюкзак';typed.textContent=name.slice(0,Math.round(seg(p,.03,.24)*name.length))+(idx===0?'|':'');
 drawQR2(seg(p,.38,.56));
 msgs.forEach((m,i)=>m.classList.toggle('on',p>.68+i*.065));
 phone2.style.rotate=Math.sin(p*Math.PI*2)*-3+'deg';
}

/* ---------- banner ---------- */
const bbox=$('#bbox'),bimg=$('#bimg'),banner=$('#banner');
function bannerRender(p,enter){
 if(reduced){bbox.style.clipPath='none';return}
 const g=ease(clamp(enter*.55+p*1.25-.2));const mob=innerWidth<861;
 bbox.style.clipPath=`inset(${lerp(14,0,g)}vh ${lerp(mob?3:5,0,g)}vw round ${lerp(34,0,g)}px)`;
 bimg.style.scale=lerp(1.16,1,out(clamp(enter*.5+p*.6)));
}

/* ---------- usage ---------- */
const tiles=$$('.tile');
tiles.forEach(t=>{const on=()=>tiles.forEach(o=>o.classList.toggle('on',o===t));t.addEventListener('pointerenter',on);t.addEventListener('focus',on);t.addEventListener('click',on)});

/* ---------- engine ---------- */
const scenes=[
 {el:hero,f:heroRender},{el:$('#about'),f:aboutRender},{el:$('#spin'),f:spinRender},
 {el:shopEl,f:shopRender},{el:$('#how'),f:howRender},{el:banner,f:bannerRender,enter:true}
].map(s=>({...s,cur:-1,tgt:0,en:0}));
const hdr=$('#hdr'),prog=$('#progress'),links=$$('#nav a'),ink=$('#ink');
let running=false;
function read(){
 const H=hpin.clientHeight;
 for(const s of scenes){const r=s.el.getBoundingClientRect();s.tgt=clamp(-r.top/Math.max(1,r.height-H));if(s.enter)s.en=clamp((H-r.top)/H)}
 hdr.classList.toggle('stuck',scrollY>30);
 prog.style.scale=`${scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight)} 1`;
 let dark=false;
 for(const d of $$('[data-dark]')){const r=d.getBoundingClientRect();if(d===bbox){const g=r.top<20&&r.bottom>70;if(g)dark=true}else if(r.top<50&&r.bottom>50)dark=true}
 const hp=scenes[0].tgt;if(hero.getBoundingClientRect().bottom>60&&hp>.29&&!reduced)dark=true;
 hdr.classList.toggle('dark',dark);
 let act=0;
 [['hero',0],['about',1],['shop',2],['how',1],['support',3]].forEach(([id,i])=>{if($('#'+id).getBoundingClientRect().top<innerHeight*.5)act=i});
 links.forEach((a,i)=>a.classList.toggle('act',i===act));
 const a=links[act];if(a.offsetWidth){ink.style.width=a.offsetWidth-36+'px';ink.style.translate=`${a.offsetLeft+18}px 0`}
}
function frame(){
 let more=false;
 for(const s of scenes){
  const d=s.tgt-s.cur;
  if(s.cur<0||reduced){s.cur=s.tgt}else if(Math.abs(d)>.0004){s.cur+=d*.14;more=true}else s.cur=s.tgt;
  if(!(reduced&&s.el===hero))s.f(s.cur,s.en);
 }
 if(marqueeTick())more=true;
 if(more)requestAnimationFrame(frame);else running=false;
}
const kick=()=>{read();if(!running){running=true;requestAnimationFrame(frame)}};
addEventListener('scroll',kick,{passive:true});
let rz;addEventListener('resize',()=>{clearTimeout(rz);rz=setTimeout(()=>{layoutHero();kick()},80)});
layoutHero();kick();
document.fonts&&document.fonts.ready.then(()=>{layoutHero();kick()});
addEventListener('load',()=>{layoutHero();kick()});

/* ---------- reveals ---------- */
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('seen');io.unobserve(e.target)}}),{threshold:.15});
$$('.rv').forEach(e=>io.observe(e));io.observe($('#acc'));

/* ---------- faq, menu, dialogs ---------- */
$$('.q button').forEach(b=>b.onclick=()=>{const q=b.parentElement,o=q.classList.toggle('open');b.setAttribute('aria-expanded',o);setTimeout(kick,520)});
const burger=$('#burger'),nav=$('#nav');
burger.onclick=()=>burger.setAttribute('aria-expanded',nav.classList.toggle('open'));
links.forEach(a=>a.addEventListener('click',()=>{nav.classList.remove('open');burger.setAttribute('aria-expanded',false)}));
$$('[data-open]').forEach(b=>b.addEventListener('click',()=>{$$('dialog[open]').forEach(d=>d.close());$('#'+b.dataset.open).showModal();if(b.dataset.open==='dl-gen')drawTag()}));
$$('dialog').forEach(d=>{$('.x',d).onclick=()=>d.close();d.addEventListener('click',e=>{if(e.target===d)d.close()})});
$$('[data-stub]').forEach(a=>a.addEventListener('click',e=>e.preventDefault()));

/* ---------- tag generator ---------- */
const gc=$('#gtag'),gn=$('#gname');let mat=0;
function drawTag(){
 const g=gc.getContext('2d'),W=620,H=1000,name=gn.value.trim()||'Моя вещь';
 g.clearRect(0,0,W,H);
 const body=()=>{g.beginPath();g.roundRect(20,20,W-40,H-40,110);g.arc(W/2,130,54,0,7,true)};
 const gr=g.createLinearGradient(0,0,W,H);
 const pal=[['#f4f2ef','#b9b4ae','#e6e3df','#9d9892'],['#34313a','#17151b','#2a2730','#0f0e12'],['#e9dfca','#d8ccb3','#e5dac3','#cdbfa3']][mat];
 pal.forEach((c,i)=>gr.addColorStop(i/3,c));
 body();g.fillStyle=gr;g.fill('evenodd');
 g.save();body();g.clip('evenodd');
 if(mat===0)for(let i=0;i<1400;i++){g.fillStyle=i%2?'rgba(255,255,255,.14)':'rgba(70,60,50,.09)';g.fillRect((i*197%W)-120,i*71%H,240,1)}
 if(mat===2){g.fillStyle='rgba(120,95,55,.13)';for(let y=0;y<H;y+=6)g.fillRect(0,y,W,2);for(let x=0;x<W;x+=6)g.fillRect(x,0,2,H);
  g.setLineDash([18,14]);g.strokeStyle='#8b7a5c';g.lineWidth=4;g.beginPath();g.roundRect(48,48,W-96,H-96,84);g.stroke();g.setLineDash([])}
 g.restore();
 g.strokeStyle='rgba(255,255,255,.35)';g.lineWidth=5;body();g.stroke();
 const M=qrMatrix(name+' — нашёл? верни'),n=M.length,S=440,s=S/n,x0=(W-S)/2,y0=300;
 g.fillStyle=mat===1?'#f1eef4':'#121013';
 for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(M[r][c])g.fillRect(x0+c*s,y0+r*s,s+.6,s+.6);
 g.textAlign='center';
 let fs=54;const set=()=>g.font=`700 ${fs}px NVDisp, NVText, system-ui, sans-serif`;set();while(g.measureText(name).width>500&&fs>24){fs-=2;set()}
 g.fillText(name,W/2,825);
 g.globalAlpha=.7;g.font='700 38px NVDisp, NVText, system-ui, sans-serif';g.fillText('нашёл — верни',W/2,905);g.globalAlpha=1;
}
gn.addEventListener('input',drawTag);
$$('#gmat button').forEach(b=>b.onclick=()=>{mat=+b.dataset.m;$$('#gmat button').forEach(o=>o.classList.toggle('on',o===b));drawTag()});
gc.parentElement.addEventListener('pointermove',e=>{if(reduced)return;const r=gc.parentElement.getBoundingClientRect();gc.style.transform=`rotateY(${((e.clientX-r.left)/r.width-.5)*28}deg) rotateX(${(.5-(e.clientY-r.top)/r.height)*18}deg)`});

/* ---------- бэкенд: сессия, вход/регистрация, создание QR ---------- */
const authDialog=$('#dl-login');
const loginBtn=$('#loginBtn');
const gsubmit=$('#gsubmit');
let authState={authenticated:false,user:null};
let authNext='';
let authBusy=false;

function readCookie(name){
 const escaped=name.replace(/([.*+?^${}()|[\]\\])/g,'\\$1');
 const m=document.cookie.match(new RegExp('(?:^|; )'+escaped+'=([^;]*)'));
 return m?decodeURIComponent(m[1]):'';
}
function safeNext(value){
 if(!value)return '';
 const m=String(value).match(/^\/?([A-Za-z0-9_-]+\.html)(\?[^#]*)?$/);
 return m?m[1]+(m[2]||''):'';
}
async function postJson(url,payload){
 try{
  let token=readCookie('csrftoken');
  if(!token){
   try{const r=await fetch('/api/auth/csrf/',{credentials:'same-origin',headers:{Accept:'application/json'}});if(r.ok){const d=await r.json();token=d.csrfToken||readCookie('csrftoken')}}catch(e){}
  }
  const res=await fetch(url,{method:'POST',credentials:'same-origin',headers:{Accept:'application/json','Content-Type':'application/json','X-CSRFToken':token||''},body:JSON.stringify(payload)});
  let data=null;try{data=await res.json()}catch(e){}
  return {ok:res.ok,status:res.status,data};
 }catch(e){return {ok:false,status:0,network:true,data:null}}
}
function setFieldInvalid(control,invalid){
 if(!control)return;
 if(control.type==='checkbox'){const wrap=control.closest('.chk');if(wrap)wrap.classList.toggle('is-invalid',!!invalid);return}
 control.classList.toggle('is-invalid',!!invalid);
}
function clearAuthError(form){const el=form&&form.querySelector('.auth__error');if(el){el.hidden=true;el.textContent=''}}
function showAuthError(form,message){const el=form&&form.querySelector('.auth__error');if(el){el.textContent=message;el.hidden=false}}
function showAuthView(view){
 if(!authDialog)return;
 const target=['login','register','forgot'].includes(view)?view:'login';
 $$('[data-auth-view]',authDialog).forEach(el=>{el.hidden=el.dataset.authView!==target});
 $$('[data-auth-tab]',authDialog).forEach(tab=>{tab.setAttribute('aria-selected',tab.dataset.authTab===target?'true':'false')});
$$('.auth__error',authDialog).forEach(el=>{el.hidden=true;el.textContent=''});
 if(target!=='forgot'){
  const input=authDialog.querySelector(`[data-auth-view="${target}"] input:not([type="checkbox"])`);
  if(input)requestAnimationFrame(()=>input.focus({preventScroll:true}));
 }
}
function openAuth(view='login',next=''){
 if(!authDialog)return;
 authNext=safeNext(next||'');
 $$('dialog[open]').forEach(d=>d.close());
 showAuthView(view);
 if(!authDialog.open)authDialog.showModal();
}
function updateAuthHeader(authed,user){
 if(!loginBtn)return;
 if(authed){
  loginBtn.textContent='Кабинет';
  loginBtn.setAttribute('href','dashboard.html');
  loginBtn.setAttribute('aria-label','Перейти в личный кабинет');
  loginBtn.setAttribute('title',user&&user.name?'Личный кабинет — '+user.name:'Личный кабинет');
 }else{
  loginBtn.textContent='Войти';
  loginBtn.setAttribute('href','login.html');
  loginBtn.setAttribute('aria-label','Войти или зарегистрироваться');
  loginBtn.removeAttribute('title');
 }
}
async function initAuth(){
 try{
  const res=await fetch('/api/auth/me/',{credentials:'same-origin',headers:{Accept:'application/json'}});
  if(res.ok){
   const data=await res.json();
   if(data&&data.authenticated&&data.user){authState={authenticated:true,user:data.user};updateAuthHeader(true,data.user)}
  }
 }catch(e){}
 const q=new URLSearchParams(location.search);
 const authParam=q.get('auth');
 if(authParam==='login'||authParam==='register'){
  const next=safeNext(q.get('next')||'');
  if(authState.authenticated){window.location.replace(next||'dashboard.html');return}
  openAuth(authParam,next);
  history.replaceState(null,'',location.pathname+location.hash);
 }
}
function validateAuthForm(kind,form){
 let firstInvalid=null;
 $$('input',form).forEach(control=>{
  if(control.disabled)return;
  const valid=control.checkValidity();
  setFieldInvalid(control,!valid);
  if(!valid&&!firstInvalid)firstInvalid=control;
 });
 if(firstInvalid){firstInvalid.focus();return {ok:false,message:kind==='register'?'Проверьте выделенные поля.':'Проверьте e-mail и пароль.'}}
 if(kind==='register'){
  const pass=form.querySelector('[name="password"]'),repeat=form.querySelector('[name="repeat"]');
  if(pass&&repeat&&pass.value!==repeat.value){setFieldInvalid(repeat,true);repeat.focus();return {ok:false,message:'Пароли не совпадают.'}}
 }
 return {ok:true};
}
async function submitAuth(kind,form){
 if(authBusy)return;
 clearAuthError(form);
 const check=validateAuthForm(kind,form);
 if(!check.ok){showAuthError(form,check.message);return}
 const data=new FormData(form);
 const email=String(data.get('email')||'').trim().toLowerCase();
 const password=String(data.get('password')||'');
 let payload;
 if(kind==='login'){payload={email,password}}
 else{
  payload={
   name:String(data.get('name')||'').trim(),
   email,
   password,
   password_repeat:String(data.get('repeat')||''),
   terms:!!(form.querySelector('[name="terms"]')||{}).checked,
   privacy:!!(form.querySelector('[name="privacy"]')||{}).checked,
  };
 }
 const btn=form.querySelector('button[type="submit"]');
 const label=btn?btn.innerHTML:'';
 if(btn){btn.disabled=true;btn.textContent=kind==='login'?'Входим…':'Регистрируемся…'}
 authBusy=true;
 const result=await postJson(kind==='login'?'/api/auth/login/':'/api/auth/register/',payload);
 authBusy=false;
 if(btn){btn.disabled=false;btn.innerHTML=label}
 if(result.network){showAuthError(form,'Сервер недоступен. Попробуйте ещё раз чуть позже.');return}
 if(result.ok&&result.data&&result.data.ok){
  const target=authNext||'dashboard.html';
  authNext='';
  if(authDialog)authDialog.close();
  window.location.href=target;
  return;
 }
 if(result.status===403){showAuthError(form,'Сессия устарела. Обновите страницу и попробуйте ещё раз.');return}
 const errorData=result.data||{};
 let message=errorData.message||'Не удалось выполнить действие. Попробуйте ещё раз.';
 if(errorData.errors&&typeof errorData.errors==='object'){
  let first='';
  Object.keys(errorData.errors).forEach(field=>{
   const name=field==='password_repeat'?'repeat':field;
   const control=form.querySelector(`[name="${name}"]`);
   if(control)setFieldInvalid(control,true);
   const list=errorData.errors[field];
   const text=Array.isArray(list)?String(list[0]||''):String(list||'');
   if(!first&&text)first=text;
  });
  if(first)message=first;
 }
 showAuthError(form,message);
}
if(authDialog){
 authDialog.addEventListener('click',e=>{
  const tab=e.target.closest('[data-auth-tab]');
  if(tab){e.preventDefault();showAuthView(tab.dataset.authTab);return}
  if(e.target.closest('[data-auth-forgot]')){e.preventDefault();showAuthView('forgot');return}
  if(e.target.closest('[data-auth-back]')){e.preventDefault();showAuthView('login')}
 });
 authDialog.addEventListener('submit',e=>{
  const form=e.target.closest('[data-auth-form]');
  if(!form)return;
  e.preventDefault();
  submitAuth(form.dataset.authForm,form);
 });
 const clearOnEdit=e=>{
  const t=e.target;
  if(!t)return;
  if(t.matches('.inp')){setFieldInvalid(t,false);clearAuthError(t.closest('form'))}
  else if(t.matches('.chk input')){setFieldInvalid(t,false);clearAuthError(t.closest('form'))}
 };
 authDialog.addEventListener('input',clearOnEdit);
 authDialog.addEventListener('change',clearOnEdit);
}

const authReady=initAuth();

if(loginBtn){
 loginBtn.addEventListener('click',async e=>{
  if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0)return;
  e.preventDefault();
  await authReady;
  if(authState.authenticated){window.location.href='dashboard.html';return}
  openAuth('login','');
 });
}
if(gsubmit){
 gsubmit.addEventListener('click',async e=>{
  e.preventDefault();
  await authReady;
  const name=(gn.value||'').trim().slice(0,120);
  const target='add-item.html'+(name?'?name='+encodeURIComponent(name):'');
  if(authState.authenticated){window.location.href=target;return}
  if(authDialog&&authDialog.open)authDialog.close();
  const gen=$('#dl-gen');if(gen&&gen.open)gen.close();
  openAuth('register',target);
 });
}
if(gn){
 gn.addEventListener('keydown',e=>{
  if(e.key==='Enter'){e.preventDefault();if(gsubmit)gsubmit.click()}
 });
}
})();
