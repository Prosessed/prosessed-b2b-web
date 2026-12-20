const TOTAL=1059;
const SCH=[[5,1],[10,1],[20,3]];
const BRANDS=['7SEAS','AACHI','AB WINES','AMUL','Bingo','Britannia','Kurkure','Makino','Amaise','Sweeto','Coco Xim','Pork Crackle'];
const hs=i=>{let x=Math.imul(i+1,2654435761)>>>0;x^=x>>>13;x=Math.imul(x,1274126177)>>>0;return (x^(x>>>16))>>>0};
const ALL=Array.from({length:TOTAL},(_,i)=>{const b=BASE[i%BASE.length];const r=hs(i),pr=b[1];
  const k=(r>>>4)%3,m=(r>>>16)%8,sch=r%10<4?(m===0?[...SCH]:m<3?[SCH[k],SCH[(k+1)%3]].sort((a,b)=>a[0]-b[0]):[SCH[k]]):null;
  const offer=(r>>>12)%5===0?BASE[(i*5+7)%BASE.length][0]:null;
  const d=(r>>>6)%5<2?5+(r>>>9)%41:0;
  return{id:i,name:b[0],price:pr,per:b[2],cat:catOf(b[0]),img:imgOf(b[0],i),sch,offer,off:d,mrp:d?+(pr/(1-d/100)).toFixed(2):0,sold:40+(r>>>3)%2300,added:(r>>>14)%400,brand:BRANDS[hs(i+7919)%BRANDS.length]}});
const EXTRA=['Dairy','Frozen Foods','Bakery','Confectionery','Sauces & Condiments','Rice & Grains','Oils & Ghee','Spices','Canned Foods','Noodles & Pasta','Tea & Coffee','Juices','Cleaning','Disposables','Kitchen Supplies','Health & Beauty','Pet Care','Stationery','Seasonal','Gift Packs'];
ALL.forEach((x,i)=>{if(i%4===0)x.cat=EXTRA[(i/4|0)%EXTRA.length]});
/* top sellers: highest sold-last-month in each category (top ~8%) */
(()=>{const g={};ALL.forEach(x=>(g[x.cat]=g[x.cat]||[]).push(x));Object.values(g).forEach(a=>{a.sort((p,q)=>q.sold-p.sold).slice(0,Math.max(1,Math.ceil(a.length*.08))).forEach(x=>x.top=true)})})();
/* first cards deliberately show every badge combination (sample) */
[[1,1,1],[1,0,1],[1,1,0],[0,1,1],[1,0,0],[0,1,0],[0,0,1],[0,0,0]].forEach((f,i)=>{const x=ALL[i];x.sch=f[0]?(i===0?[...SCH]:i===1?[SCH[0],SCH[2]]:[SCH[i%3]]):null;x.offer=f[1]?BASE[(i*5+7)%BASE.length][0]:null;x.top=!!f[2];if(i<3&&!x.mrp){x.off=12;x.mrp=+(x.price/.88).toFixed(2)}});
const CATS=['All','Snacks','Packaging','Beverages',...EXTRA];
const CIMG={};CATS.forEach((c,i)=>{const f=ALL.find(x=>x.cat===c);CIMG[c]=c==='Snacks'?REAL.kurkure:c==='Beverages'?REAL.wine:c==='Dairy'?REAL.butter:REAL_LIST[(i*3+1)%REAL_LIST.length]});
/* ------------------------------------------------------------------ state */
const S={f:{disc:0,newer:0,tags:[],brands:[],top:false,sch:false,off:false},shut:{},catAll:false,drawer:false,catsOpen:true,per:20,sort:'rec',cols:4,cat:'All',q:'',shown:0,open:false,dark:false,cart:{},loading:false};
const ph='data:image/svg+xml;utf8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 150"><rect width="200" height="150" fill="#f3f4f6"/><path d="M100 48l34 18v36l-34 18-34-18V66z" fill="none" stroke="#c4c9d0" stroke-width="3"/></svg>');
const fmt=n=>'$'+n.toFixed(2);
function list(){
  const f=S.f;
  let a=ALL.filter(x=>(S.cat==='All'||x.cat===S.cat)&&(!S.q||x.name.toLowerCase().includes(S.q))&&(!f.disc||x.off>=f.disc)&&(!f.newer||x.added<=f.newer)&&(!f.tags.length||(x.sch&&x.sch.some(s=>f.tags.includes(s[0]+'+'+s[1]))))&&(!f.brands.length||f.brands.includes(x.brand))&&(!f.top||x.top)&&(!f.sch||x.sch)&&(!f.off||x.offer));
  if(S.sort==='pa')a=[...a].sort((x,y)=>x.price-y.price);
  if(S.sort==='pd')a=[...a].sort((x,y)=>y.price-x.price);
  if(S.sort==='na')a=[...a].sort((x,y)=>x.name.localeCompare(y.name));
  return a;
}
let LIST=[];
const GIFT='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12v9H4v-9M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z"/></svg>';
const FLAME='<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2c1 4-2 5-2 8 0 1.5 1 2.5 2 2.5s2-1 2-2.5c0-1-.5-2-.5-2C16 9 18 11.5 18 15a6 6 0 0 1-12 0c0-3 1.5-5 3-7 1.5-2 2.5-3.500 3-6z"/></svg>';
const TREND='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l6-6 4 4 8-8M15 7h6v6"/></svg>';
const tagB=x=>{if(!x.sch)return'';const s=x.sch,f=`<div class="flag"><span>${s[0][0]}+${s[0][1]}</span></div>`;
  if(s.length===1)return f.replace('class="flag"',`class="flag" title="Buy ${s[0][0]} get ${s[0][1]} free"`);
  return `<div class="schb" tabindex="0" aria-label="${s.length} schemes">${f}<span class="smore">+${s.length-1}</span><div class="spop"><b>Schemes</b>${s.map(q=>`<div><span>${q[0]}+${q[1]}</span>Buy ${q[0]}, get ${q[1]} free</div>`).join('')}</div></div>`};
const topB=x=>x.top?`<div class="top" title="Top seller in ${x.cat}">${FLAME}<span>Top seller</span></div>`:'';
const offB=x=>x.offer?`<div class="tagof" title="Offered item: ${x.offer}"><span class="dot"></span><span class="t">Offered item</span></div>`:'';
const priceOf=x=>`<div class="price"><b>${fmt(x.price)}</b>${x.mrp?`<s>${fmt(x.mrp)}</s>`:''}<div class="row2"><span class="per">per ${x.per}</span>${x.mrp?`<span class="off">${x.off}% OFF</span>`:''}</div></div>`;
function badgesFor(x){const mu=x.sch&&x.sch.length>1;return{img:(mu?'':tagB(x))+(x.offer?`<div class="ostrip" title="Offered item: ${x.offer}">${GIFT}<span>Offered item</span></div>`:''),mid:'',low:'',card:(mu?tagB(x):'')+(x.top?`<div class="cardtop">${FLAME}Top seller</div>`:'')}}
const cardHTML=x=>{const q=S.cart[x.id]||0,B=badgesFor(x);return `<div class="card" data-id="${x.id}">${B.card}<div class="img">${B.img}<img src="${x.img}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${ph}'"></div><div class="info"><div class="name" title="${x.name}">${x.name}</div><div class="meta2"><div class="sold">${TREND}${x.sold.toLocaleString('en-AU')} sold last month</div>${B.mid}</div></div>${priceOf(x)}${B.low}${q?`<div class="step"><button type="button" data-a="dec" aria-label="Decrease">${I.minus}</button><b>${q}</b><button type="button" data-a="inc" aria-label="Increase">${I.plus}</button></div>`:`<button type="button" class="add" data-a="add">Add</button>`}</div>`};
const skel=n=>Array.from({length:n},()=>'<div class="sk"><i style="aspect-ratio:4/3"></i><i style="height:14px;width:85%"></i><i style="height:14px;width:55%"></i><i style="height:38px;margin-top:auto"></i></div>').join('');
function shell(){
  $('#page').innerHTML=`<header class="nav"><div class="logo">🍕🍔🥤</div><label class="search">${I.search}<input id="q" placeholder="Search products..." aria-label="Search products"></label><span class="shop">${I.grid}Shop Now</span><a>Categories</a><a>Orders</a><a>Returns</a><a>Quotes</a><button class="ibtn js-theme" aria-label="Toggle theme">${I.moon}</button><button class="ibtn" aria-label="Cart">${I.cart}<span class="badge js-badge"></span></button><div class="avatar">AT</div></header>
<div class="body" id="body">
  <aside class="side" id="side" aria-label="Filters"></aside><div class="scrim" id="scrim"></div>
  <main>
    <div class="head">
      <div class="ttl"><button type="button" class="tgl" id="tgl" aria-label="Filters"><span class="td"></span><span class="tm"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M7 12h10M10 18h4"/></svg>Filters<i class="bd"></i></span></button><div><h1>All Products</h1><div class="count js-count"></div></div></div>
      <div class="tools">
        <div class="tool"><label for="sort">SORT</label><select id="sort"><option value="rec">Recommended</option><option value="pa">Price: low to high</option><option value="pd">Price: high to low</option><option value="na">Name: A to Z</option></select></div>
        
        <div class="tool cols" id="colsBox"><select id="colsSel" aria-label="Products per row"><option value="2">2</option><option value="3">3</option><option value="4">4</option></select><label for="colsSel">per row</label></div>
      </div>
    </div>
    <div class="grid" id="grid"></div>
    <div class="more" id="more"></div>
  </main>
</div>
${FOOT}`;
}
const FOOT = `
<footer class="foot">
  <div class="fgrid">
    <div><h6>COMPANY</h6><div class="co">Development</div><p style="margin-top:4px">ABN: 36 653 708 019</p></div>
    <div><h6>CONTACT</h6><ul><li>${I.phone}0415889704</li><li>${I.mail}care@prosessed.com</li><li>${I.globe}www.prosessed.ai</li></ul></div>
    <div><h6>ADDRESS</h6><div class="addr">${I.pin}<span>16 Beehive Drive, Williams Landing, Melbourne, Australia</span></div></div>
    <div><h6>PORTAL</h6><p>Place Order · Get Quote · View Orders · Track Dispatch · Download Invoice · Ledger Statement</p></div>
  </div>
  <div class="social"><h6 style="font-size:11.5px;letter-spacing:.08em;font-weight:600;color:var(--muted);margin-bottom:8px">SOCIAL</h6><span class="chipb">${I.fb}Facebook</span></div>
  <div class="copy">This portal is powered by <b>prosessed.ai</b></div>
</footer>`;
const ALLIC='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>';
const CHEV='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
const XI='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const BCOUNT={};ALL.forEach(x=>BCOUNT[x.brand]=(BCOUNT[x.brand]||0)+1);
const actN=()=>(S.f.disc?1:0)+(S.f.newer?1:0)+S.f.tags.length+S.f.brands.length+(S.f.top?1:0)+(S.f.sch?1:0)+(S.f.off?1:0);
const grp=(k,title,body)=>`<section class="fg${S.shut[k]?' shut':''}"><button type="button" class="fgh" data-g="${k}">${title}${CHEV}</button><div class="fgb">${body}</div></section>`;
const opt=(type,f,v,label,on)=>`<label class="opt${on?' on':''}"><input type="${type}" data-f="${f}" data-v="${v}"${on?' checked':''}><span>${label}</span></label>`;
function renderSide(){
  const sd=$('#side'),sb0=sd.querySelector('.sbody'),st=sb0?sb0.scrollTop:0;
  let cs=S.catAll?CATS:CATS.slice(0,7); if(!cs.includes(S.cat))cs=[...cs,S.cat];
  const cb=cs.map(c=>`<button type="button" class="cat${c===S.cat?' on':''}" data-c="${c}"><span class="ci">${c==='All'?ALLIC:`<img src="${CIMG[c]}" alt="">`}</span><span class="nm">${c==='All'?'All Products':c}</span></button>`).join('')+(CATS.length>7?`<button type="button" class="seemore${S.catAll?' up':''}" id="seemore">${S.catAll?'See less':'See more'}${CHEV}</button>`:'');
  sd.innerHTML=`<div class="sh"><b>Filters</b>${actN()?'<button type="button" class="clr" id="clr">Clear all</button>':''}<button type="button" class="sx" id="sx" aria-label="Close filters">${XI}</button></div>`
   +'<div class="sbody">'+grp('cat','Category',cb)
   +grp('brand','Brand','<div class="blist">'+BRANDS.slice().sort((a,b)=>a.localeCompare(b)).map(v=>`<label class="opt${S.f.brands.includes(v)?' on':''}"><input type="checkbox" data-f="brands" data-v="${v}"${S.f.brands.includes(v)?' checked':''}><span class="bn">${v}</span><em class="bc">${BCOUNT[v]}</em></label>`).join('')+'</div>')
   +grp('disc','Discount',[10,20,30,40].map(v=>opt('radio','disc',v,v+'% Off or more',S.f.disc===v)).join(''))
   +grp('newer','New Arrivals',[[30,'Last 30 days'],[90,'Last 90 days']].map(([v,l])=>opt('radio','newer',v,l,S.f.newer===v)).join(''))
   +grp('tags','Tags',['5+1','10+1','20+3'].map(v=>opt('checkbox','tags',v,v,S.f.tags.includes(v))).join(''))
   +grp('top','Top selling',opt('checkbox','top',1,'Top sellers only',S.f.top))
   +grp('so','Schemes & offers',opt('checkbox','sch',1,'Items with a scheme',S.f.sch)+opt('checkbox','off',1,'Items with an offered item',S.f.off))+'</div>';
  sd.querySelector('.sbody').scrollTop=st;
}
function sync(){
  $('#body').classList.toggle('collapsed',!S.catsOpen);$('#body').classList.toggle('drawer',S.drawer);
  $('#tgl .td').innerHTML=S.catsOpen?I.prev:I.next; $('#tgl').title=S.catsOpen?'Hide filters':'Show filters';
  $('#tgl .bd').textContent=actN()||'';

  const g=$('#grid'); g.style.setProperty('--cols',S.cols);
  $('#colsSel').value=S.cols;
  const n=Object.keys(S.cart).length; $('.js-badge').textContent=n||'';
  $('.js-count').textContent=`Showing ${Math.min(S.shown,LIST.length)} of ${LIST.length.toLocaleString('en-AU')} items`;
}
function reset(){ LIST=list(); S.shown=0; $('#grid').innerHTML=''; if(!LIST.length){$('#grid').innerHTML='<div class="empty" style="grid-column:1/-1">No products found.</div>';$('#more').innerHTML='';sync();return;} loadMore(true); }
function loadMore(first){
  if(S.loading||S.shown>=LIST.length)return;
  S.loading=true; const g=$('#grid');
  const run=()=>{ const t=g.querySelectorAll('.sk'); t.forEach(e=>e.remove());
    const next=LIST.slice(S.shown,S.shown+S.per); g.insertAdjacentHTML('beforeend',next.map(cardHTML).join('')); S.shown+=next.length; S.loading=false;
    const left=LIST.length-S.shown;
    $('#more').innerHTML=left<=0?`<span>You've reached the end · ${LIST.length.toLocaleString('en-AU')} items</span>`:'<div class="spin"></div><span>Loading more products...</span>'; sync(); setTimeout(check,50); };
  if(first){run();return;}
  g.insertAdjacentHTML('beforeend',skel(Math.min(S.cols*2,8))); setTimeout(run,450);
}
function check(){ const m=$('#more'); if(!m||S.loading||S.shown>=LIST.length)return; if(m.getBoundingClientRect().top<innerHeight+300) loadMore(); }
function init(){
  shell();
  renderSide();
  const dk=()=>$('#page').classList.toggle('dark',S.dark);
  $('.js-theme').onclick=()=>{S.dark=!S.dark;dk()};
  $('#sort').onchange=e=>{S.sort=e.target.value;reset()};
  $('#q').oninput=e=>{S.q=e.target.value.trim().toLowerCase();reset()};
  $('#colsSel').onchange=e=>{S.cols=+e.target.value;sync()};
  $('#tgl').onclick=()=>{if(matchMedia('(max-width:900px)').matches)S.drawer=!S.drawer;else S.catsOpen=!S.catsOpen;sync()};
  $('#scrim').onclick=()=>{S.drawer=false;sync()};
  addEventListener('resize',()=>{if(innerWidth>900&&S.drawer){S.drawer=false;sync()}});
  const sd=$('#side');
  sd.addEventListener('click',e=>{
    const g=e.target.closest('[data-g]');if(g){S.shut[g.dataset.g]=!S.shut[g.dataset.g];renderSide();return}
    const c=e.target.closest('[data-c]');if(c){if(c.dataset.c!==S.cat){S.cat=c.dataset.c;renderSide();reset()}S.drawer=false;sync();return}
    if(e.target.closest('#seemore')){S.catAll=!S.catAll;renderSide();return}
    if(e.target.closest('#clr')){S.f={disc:0,newer:0,tags:[],brands:[],top:false,sch:false,off:false};renderSide();reset();return}
    if(e.target.closest('#sx')){S.drawer=false;sync();return}
    const i=e.target.closest('input[data-f]');if(!i)return;const f=i.dataset.f,v=i.dataset.v;
    if(f==='disc'||f==='newer'){const n=+v;S.f[f]=S.f[f]===n?0:n}
    else if(f==='tags'){const a=S.f.tags;S.f.tags=a.includes(v)?a.filter(x=>x!==v):[...a,v]}
    else if(f==='brands'){const a=S.f.brands;S.f.brands=a.includes(v)?a.filter(x=>x!==v):[...a,v]}
    else S.f[f]=!S.f[f];
    renderSide();reset();});
  $('#grid').addEventListener('click',e=>{const b=e.target.closest('[data-a]'); if(!b)return; const c=b.closest('.card'), id=+c.dataset.id, a=b.dataset.a, q=S.cart[id]||0;
    S.cart[id]=a==='dec'?q-1:q+1; if(S.cart[id]<=0)delete S.cart[id];
    const x=ALL[id]; const tmp=document.createElement('div'); tmp.innerHTML=cardHTML(x); c.replaceWith(tmp.firstElementChild); sync();});
  addEventListener('scroll',check,{passive:true}); addEventListener('resize',check);
  reset();
}
init();

