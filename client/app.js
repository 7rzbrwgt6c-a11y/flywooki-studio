
/* FSM CLIENT — demo catalogue with category-aware tags and continuous carousel. */
const products=[
 {id:"pla-orange",name:"Filament PLA Pomarańczowy",meta:"PLA • 1,75 mm • 1 kg",price:69,category:"filament",tag:"BESTSELLER",rating:"4,9 (136)",spriteX:"0%",spriteY:"0%",bestseller:true},
 {id:"abs-pro",name:"Filament ABS Pro",meta:"ABS • 1,75 mm • 1 kg",price:79,category:"filament",tag:"TECH SERIES",rating:"4,7 (64)",spriteX:"50%",spriteY:"0%",bestseller:true},
 {id:"petg-clear",name:"Filament PETG",meta:"PETG • 1,75 mm • 1 kg",price:84.9,oldPrice:99,category:"filament",tag:"PROMOCJA -15%",rating:"4,8 (87)",spriteX:"100%",spriteY:"0%",promotion:true},
 {id:"asa-outdoor",name:"Filament ASA",meta:"ASA • 1,75 mm • 1 kg",price:99,category:"filament",tag:"NOWOŚĆ",rating:"4,8 (42)",spriteX:"0%",spriteY:"100%",newArrival:true},
 {id:"pla-cf",name:"Filament PLA CF",meta:"PLA CF • 1,75 mm • 1 kg",price:119,category:"filament",tag:"TECHNICZNY",rating:"4,9 (36)",spriteX:"50%",spriteY:"100%",bestseller:true},
 {id:"tpu-flex",name:"Filament TPU",meta:"TPU • 1,75 mm • 0,5 kg",price:109,category:"filament",tag:"ELASTYCZNY",rating:"4,8 (31)",spriteX:"100%",spriteY:"100%",newArrival:true},
 {id:"custom-vase",name:"Wazon parametryczny",meta:"PLA • gotowy wydruk 3D",price:39,category:"custom-print",tag:"NOWOŚĆ",rating:"4,8 (28)",symbol:"▧",newArrival:true},
 {id:"custom-mount",name:"Uchwyt montażowy na zamówienie",meta:"Wydruk 3D • projekt indywidualny",price:25,category:"custom-print",tag:"NA ZAMÓWIENIE",rating:"—",symbol:"⚙"},
 {id:"keychain-gear",name:"Brelok Zębatka",meta:"PLA • brelok z metalowym kółkiem",price:14.9,category:"keychains",tag:"BESTSELLER",rating:"4,9 (62)",symbol:"⚙",bestseller:true},
 {id:"keychain-custom",name:"Brelok personalizowany",meta:"Wydruk 3D • własny napis",price:19.9,category:"keychains",tag:"PERSONALIZACJA",rating:"4,8 (24)",symbol:"◇",newArrival:true},
 {id:"figure-fox",name:"Figurka Lis Low Poly",meta:"PLA • gotowa figurka 3D",price:39,category:"figures",tag:"NOWOŚĆ",rating:"5,0 (24)",symbol:"🦊",newArrival:true},
 {id:"figure-dragon",name:"Figurka Smok",meta:"PLA • model kolekcjonerski",price:79,category:"figures",tag:"BESTSELLER",rating:"4,8 (42)",symbol:"🐉",bestseller:true},
 {id:"mystery-box",name:"Mystery Box 3D",meta:"Zestaw niespodzianka FLYWOOKI",price:99,category:"mystery",tag:"MYSTERY BOX",rating:"4,8 (47)",symbol:"?",newArrival:true},
 {id:"mystery-mini",name:"Mini Mystery Box",meta:"Losowy zestaw drobnych wydruków",price:49,oldPrice:59,category:"mystery",tag:"PROMOCJA",rating:"4,7 (18)",symbol:"?",promotion:true}
];
const state={category:"all",filamentType:"",activeFilter:"bestseller",selectedCategoryKey:null,query:"",cart:new Map()};
const $=id=>document.getElementById(id);
const money=n=>new Intl.NumberFormat("pl-PL",{style:"currency",currency:"PLN"}).format(n);
const safe=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function updateSelections(){
 document.querySelectorAll(".product-tabs button").forEach(b=>{
  const selected=b.dataset.filter===state.activeFilter;
  b.classList.toggle("selected",selected);b.setAttribute("aria-pressed",selected?"true":"false");
 });
 document.querySelectorAll(".category-card").forEach(b=>b.classList.toggle("selected",b.dataset.categoryKey===state.selectedCategoryKey));
}
function productCard(p,clone){
 const visualClass=p.spriteX!==undefined?"filament-image":"visual-"+p.category;
 const visualStyle=p.spriteX!==undefined?' style="--image-x:'+p.spriteX+';--image-y:'+p.spriteY+'"':"";
 const visualContents=p.spriteX===undefined?'<span class="product-abstract">'+safe(p.symbol||"◇")+"</span>":"";
 const tag=p.tag?'<span class="product-tag">'+safe(p.tag)+"</span>":"";
 const oldPrice=p.oldPrice?'<s class="old-price">'+money(p.oldPrice)+"</s>":"";
 const tabindex=clone?' tabindex="-1"':"";
 return '<article class="product-card"'+(clone?' aria-hidden="true"':'')+'>'+
  '<div class="product-visual '+visualClass+'"'+visualStyle+'>'+tag+visualContents+'</div>'+
  '<div class="product-info"><h3>'+safe(p.name)+'</h3><div class="product-meta">'+safe(p.meta)+'</div>'+
  '<div class="product-rating"><b>★</b> '+safe(p.rating)+'</div>'+
  '<div class="product-buy"><div class="product-price">'+oldPrice+money(p.price)+'</div>'+
  '<button class="add-button" type="button" data-add="'+p.id+'"'+tabindex+' aria-label="Dodaj '+safe(p.name)+' do koszyka">Dodaj</button></div></div></article>';
}
function productMatchesFilter(p){
 if(state.activeFilter==="bestseller"&&!p.bestseller)return false;
 if(state.activeFilter==="new"&&!p.newArrival)return false;
 if(state.activeFilter==="promotion"&&!p.promotion)return false;
 return true;
}
function renderProducts(){
 const query=state.query;
 const list=products.filter(p=>
  (state.category==="all"||p.category===state.category)&&
  (p.name+" "+p.meta).toLocaleLowerCase("pl").includes(query)&&
  (!state.filamentType||(p.name+" "+p.meta).toLocaleLowerCase("pl").includes(state.filamentType.toLocaleLowerCase("pl")))&&
  productMatchesFilter(p)
 );
 const grid=$("productGrid");
 const primary=list.map(p=>productCard(p,false)).join("");
 grid.innerHTML=primary;
 grid.scrollLeft=0;
 if(list.length){
  const first=grid.querySelector(".product-card");
  const width=first?first.getBoundingClientRect().width:260;
  const styles=window.getComputedStyle(grid);
  const gap=parseFloat(styles.columnGap)||16;
  const cycleWidth=list.length*(width+gap);
  const copies=Math.max(2,Math.ceil((grid.clientWidth+cycleWidth)/cycleWidth)+1);
  let allCards="";
  for(let i=0;i<copies;i++)allCards+=list.map(p=>productCard(p,i>0)).join("");
  grid.innerHTML=allCards;
  grid.dataset.loopWidth=String(cycleWidth);
 }else{
  grid.dataset.loopWidth="0";
 }
 $("emptyState").hidden=list.length>0;
 $("emptyState").textContent=list.length?"":"Brak produktów w wybranej kategorii i filtrze.";
 updateSelections();
}
function renderCart(){
 const lines=[...state.cart.values()];
 const qty=lines.reduce((n,x)=>n+x.quantity,0);
 const total=lines.reduce((n,x)=>n+x.product.price*x.quantity,0);
 $("cartCount").textContent=qty;
 $("cartSubtotal").textContent=money(total);
 $("checkoutButton").disabled=!qty;
 $("cartEmpty").hidden=!!qty;
 $("cartItems").innerHTML=lines.map(({product,quantity})=>
  '<div class="cart-line"><div class="cart-thumb">◉</div><div><h3>'+safe(product.name)+'</h3><small>'+safe(product.meta)+'</small>'+
  '<div class="qty-control"><button data-qty="'+product.id+'" data-delta="-1">−</button><span>'+quantity+'</span><button data-qty="'+product.id+'" data-delta="1">+</button><button class="remove-item" data-remove="'+product.id+'">Usuń</button></div>'+
  '</div><div class="cart-line-price">'+money(product.price*quantity)+'</div></div>'
 ).join("");
}
function toast(msg){
 const el=$("toast");el.textContent=msg;el.classList.add("show");
 clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove("show"),2200);
}
function openCart(){
 $("cartDrawer").classList.add("open");$("cartDrawer").setAttribute("aria-hidden","false");
 $("drawerBackdrop").hidden=false;document.body.style.overflow="hidden";
}
function closeCart(){
 $("cartDrawer").classList.remove("open");$("cartDrawer").setAttribute("aria-hidden","true");
 $("drawerBackdrop").hidden=true;document.body.style.overflow="";
}
$("productGrid").addEventListener("click",e=>{
 const b=e.target.closest("[data-add]");if(!b)return;
 const p=products.find(x=>x.id===b.dataset.add);if(!p)return;
 const old=state.cart.get(p.id);
 state.cart.set(p.id,{product:p,quantity:(old?.quantity||0)+1});
 renderCart();toast("Dodano do koszyka: "+p.name);
});
$("cartItems").addEventListener("click",e=>{
 const r=e.target.closest("[data-remove]"),q=e.target.closest("[data-qty]");
 if(r)state.cart.delete(r.dataset.remove);
 if(q){const line=state.cart.get(q.dataset.qty);if(line){line.quantity+=Number(q.dataset.delta);if(line.quantity<=0)state.cart.delete(q.dataset.qty)}}
 renderCart();
});
document.querySelector(".filament-types-grid").addEventListener("click",e=>{
 const card=e.target.closest("[data-filament-type]");if(!card)return;
 state.category="filament";state.filamentType=card.dataset.filamentType;
 state.activeFilter="all";state.query="";state.selectedCategoryKey="filaments";
 $("searchInput").value="";
 renderProducts();$("sklep").scrollIntoView({behavior:"smooth",block:"start"});
});
document.querySelector(".category-cards").addEventListener("click",e=>{
 const card=e.target.closest(".category-card");if(!card)return;
 state.category=card.dataset.category||"all";
 state.filamentType="";state.activeFilter=card.dataset.filter||"all";
 state.selectedCategoryKey=card.dataset.categoryKey||null;
 state.query="";$("searchInput").value="";
 renderProducts();$("sklep").scrollIntoView({behavior:"smooth",block:"start"});
});
$("searchInput").addEventListener("input",e=>{
 state.query=e.target.value.trim().toLocaleLowerCase("pl");
 state.category="all";state.filamentType="";state.activeFilter="all";state.selectedCategoryKey=null;
 renderProducts();
});
document.querySelectorAll(".product-tabs button").forEach(b=>b.addEventListener("click",()=>{
 state.activeFilter=b.dataset.filter;
 renderProducts();
}));
$("openCart").addEventListener("click",openCart);
$("closeCart").addEventListener("click",closeCart);
$("drawerBackdrop").addEventListener("click",closeCart);
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeCart()});
$("checkoutButton").addEventListener("click",()=>toast("Formularz zamówienia będzie dostępny w kolejnym etapie."));
$("year").textContent=new Date().getFullYear();

let autoFrame=0,lastFrameTime=0,pauseUntil=0,hoverPaused=false,focusPaused=false,touchPaused=false;
const productGrid=$("productGrid");
const reducedMotion=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function pauseAutoplay(ms=2200){pauseUntil=Date.now()+ms}
function autoplayFrameLoop(timestamp){
 const delta=lastFrameTime?Math.min(timestamp-lastFrameTime,48):16;
 const loopWidth=Number(productGrid.dataset.loopWidth||0);
 const paused=document.hidden||hoverPaused||focusPaused||touchPaused||Date.now()<pauseUntil||reducedMotion;
 if(!paused&&loopWidth>0&&productGrid.scrollWidth>productGrid.clientWidth+8){
  productGrid.scrollLeft+=delta*0.024;
  if(productGrid.scrollLeft>=loopWidth)productGrid.scrollLeft-=loopWidth;
 }
 lastFrameTime=timestamp;
 autoFrame=requestAnimationFrame(autoplayFrameLoop);
}
function startAutoplay(){if(!autoFrame)autoFrame=requestAnimationFrame(autoplayFrameLoop)}
productGrid.addEventListener("mouseenter",()=>hoverPaused=true);
productGrid.addEventListener("mouseleave",()=>{hoverPaused=false;pauseAutoplay(900)});
productGrid.addEventListener("focusin",()=>focusPaused=true);
productGrid.addEventListener("focusout",()=>{focusPaused=false;pauseAutoplay(1500)});
productGrid.addEventListener("touchstart",()=>touchPaused=true,{passive:true});
productGrid.addEventListener("touchend",()=>{touchPaused=false;pauseAutoplay(2500)},{passive:true});
productGrid.addEventListener("pointerdown",()=>{touchPaused=true});
productGrid.addEventListener("pointerup",()=>{touchPaused=false;pauseAutoplay(2400)});
$("productsPrev").addEventListener("click",()=>{productGrid.scrollBy({left:-productGrid.clientWidth*.82,behavior:"smooth"});pauseAutoplay(2800)});
$("productsNext").addEventListener("click",()=>{productGrid.scrollBy({left:productGrid.clientWidth*.82,behavior:"smooth"});pauseAutoplay(2800)});
document.addEventListener("visibilitychange",()=>{if(!document.hidden)pauseAutoplay(500)});

/* Trusted partner tiles: original logo artwork, URLs managed from FSM ADMIN. */
const TRUSTED_PARTNERS_DEFAULTS=[
 {id:"pink-dog",name:"PINK DOG",sort_order:1,logo_sprite_position:"0% 0%",logo_scale:100},
 {id:"gold-you",name:"GOLD YOU",sort_order:2,logo_sprite_position:"25% 0%",logo_scale:100},
 {id:"trzcinica-team",name:"TRZCINICA TEAM",sort_order:3,logo_sprite_position:"50% 0%",logo_scale:100},
 {id:"yuma-team",name:"YUMA TEAM",sort_order:4,logo_sprite_position:"75% 0%",logo_scale:100},
 {id:"adm-chorzow",name:"ADM CHORZÓW",sort_order:5,logo_sprite_position:"100% 0%",logo_scale:100},
 {id:"aleksandra-photography",name:"ALEKSANDRA PHOTOGRAPHY",sort_order:6,logo_sprite_position:"0% 50%",logo_scale:100},
 {id:"migdalszyk-racing-team",name:"MIGDALCZYK RACING TEAM",sort_order:7,logo_sprite_position:"25% 50%",logo_scale:100},
 {id:"dmuchance-leszno",name:"DMUCHAŃCE LESZNO",sort_order:8,logo_sprite_position:"50% 50%",logo_scale:100},
 {id:"extreme-sports-association",name:"STOWARZYSZENIE SPORTÓW EXTREMALNYCH",sort_order:9,logo_sprite_position:"75% 50%",logo_scale:100},
 {id:"auto-serwis-gucio",name:"AUTO SERWIS GUCIO",sort_order:10,logo_sprite_position:"100% 50%",logo_scale:100},
 {id:"kenny-customs",name:"KENNY CUSTOMS",sort_order:11,logo_sprite_position:"0% 100%",logo_scale:100},
 {id:"sky-kriss-service",name:"SKY KRISS SERVICE",sort_order:12,logo_sprite_position:"25% 100%",logo_scale:100},
 {id:"mencel-racing",name:"MENCEL RACING",sort_order:13,logo_sprite_position:"50% 100%",logo_scale:100},
 {id:"mx-zaborowo",name:"MX ZABOROWO",sort_order:14,logo_sprite_position:"75% 100%",logo_scale:100},
 {id:"nell-studio",name:"NELL STUDIO",sort_order:15,logo_sprite_position:"100% 100%",logo_scale:100}
];
const TRUSTED_PARTNERS_SUPABASE_URL="https://cgjmsdoeiohzefucxrev.supabase.co";
const TRUSTED_PARTNERS_PUBLISHABLE_KEY="sb_publishable_e5QX0w2YKc26lj9cXgGcNg_O4RFArNb";
function trustedPartnerHref(value){
 if(!value)return "";
 try{const u=new URL(String(value));return ["http:","https:"].includes(u.protocol)?u.href:""}catch(e){return ""}
}
function trustedPartnerLogoUrl(path){
 if(!path)return "";
 return TRUSTED_PARTNERS_SUPABASE_URL+"/storage/v1/object/public/fsm-partner-logos/"+String(path).split("/").map(encodeURIComponent).join("/");
}
function renderTrustedPartnerTiles(remoteRows){
 const track=$("trustedBrandsTrack");if(!track)return;
 const fromCloud=Array.isArray(remoteRows)&&remoteRows.length>0;
 const source=fromCloud?remoteRows:TRUSTED_PARTNERS_DEFAULTS;
 const rows=source.filter(p=>p&&p.enabled!==false).map(p=>{
  const base=TRUSTED_PARTNERS_DEFAULTS.find(item=>item.id===p.id)||{};
  return {...base,...p,name:p.name||base.name||"PARTNER",website_url:trustedPartnerHref(p.website_url),sort_order:Number(p.sort_order)||base.sort_order||9999,logo_scale:Math.min(250,Math.max(65,Number(p.logo_scale)||Number(base.logo_scale)||100))};
 }).sort((a,b)=>(a.sort_order||9999)-(b.sort_order||9999));
 const makeTile=(p,index)=>{
  const label=safe(p.name),scale=(Number(p.logo_scale)||100)/100;
  const position=p.logo_sprite_position||"";
  const fallback=position?'<span class="trusted-brand-default-logo" aria-hidden="true" style="--sprite-position:'+safe(position)+'"></span>':'';
  // Keep failed/slow remote logos hidden; a default sprite or text fallback is shown instead.
  const remote=p.logo_path?'<img class="trusted-brand-custom-logo trusted-partner-source" src="'+safe(trustedPartnerLogoUrl(p.logo_path))+'" alt="" aria-hidden="true" loading="eager" decoding="async" style="visibility:hidden">':'';
  const legacy=p.logo_asset?'<img class="trusted-brand-custom-logo trusted-partner-source" src="'+safe(p.logo_asset)+'" alt="" aria-hidden="true" loading="eager" decoding="async" style="visibility:hidden">':'';
  const empty=!fallback?'<span class="trusted-brand-no-logo" style="opacity:'+(remote||legacy?'0':'1')+'">'+label+'</span>':'';
  const inner='<span class="trusted-brand-logo-wrap" style="--logo-scale:'+scale+'">'+fallback+remote+legacy+empty+'</span>';
  const attrs='class="trusted-brand-tile" style="--tile-index:'+index+'" aria-label="'+label+'"';
  if(p.website_url)return '<a '+attrs+' href="'+safe(p.website_url)+'" target="_blank" rel="noopener noreferrer" aria-label="Otwórz stronę: '+label+'">'+inner+'</a>';
  return '<span '+attrs+' role="img">'+inner+'</span>';
 };
 const rowClasses=["trusted-hex-row trusted-hex-row-1","trusted-hex-row trusted-hex-row-2","trusted-hex-row trusted-hex-row-3"];
 const groups=[];
 for(let start=0;start<rows.length;start+=5){
  const rowIndex=Math.floor(start/5);
  groups.push('<div class="'+rowClasses[Math.min(rowIndex,2)]+'">'+rows.slice(start,start+5).map((p,i)=>makeTile(p,start+i)).join("")+'</div>');
 }
 track.innerHTML=rows.length?'<div class="trusted-hex-grid">'+groups.join("")+'</div>':'<div class="trusted-brands-empty">WKRÓTCE DOŁĄCZĄ NOWI PARTNERZY</div>';
 track.querySelectorAll("img.trusted-partner-source").forEach(img=>{
  const wrap=img.parentElement;
  const reveal=()=>{
   img.style.visibility="visible";
   const fallback=wrap?.querySelector(".trusted-brand-default-logo");
   const fallbackText=wrap?.querySelector(".trusted-brand-no-logo");
   if(fallback)fallback.style.opacity="0";
   if(fallbackText)fallbackText.style.opacity="0";
  };
  const failed=()=>{
   img.remove();
   if(!wrap?.querySelector("img.trusted-partner-source")){
    const fallbackText=wrap?.querySelector(".trusted-brand-no-logo");
    if(fallbackText)fallbackText.style.opacity="1";
   }
  };
  img.addEventListener("load",reveal,{once:true});
  img.addEventListener("error",failed,{once:true});
  if(img.complete){if(img.naturalWidth>0)reveal();else failed();}
 });
}
async function loadTrustedPartnerTiles(){
 // Show the original repository logos immediately while the cloud list is fetched.
 renderTrustedPartnerTiles(TRUSTED_PARTNERS_DEFAULTS);
 try{
  const requestRows=async(includeScale)=>{
   const fields="id,name,website_url,logo_path,enabled,sort_order"+(includeScale?",logo_scale":"");
   const url=TRUSTED_PARTNERS_SUPABASE_URL+"/rest/v1/trusted_partners?select="+fields+"&enabled=eq.true&order=sort_order.asc";
   const response=await fetch(url,{
    headers:{apikey:TRUSTED_PARTNERS_PUBLISHABLE_KEY,"Accept-Profile":"fsm"},
    cache:"no-store"
   });
   if(!response.ok){
    const detail=await response.text();
    if(includeScale&&/logo_scale/i.test(detail)&&/(42703|does not exist|schema cache|PGRST204)/i.test(detail)){
     console.warn("trusted_partners.logo_scale is not migrated yet; retrying without this optional field.");
     return requestRows(false);
    }
    throw new Error("HTTP "+response.status+" "+detail.slice(0,240));
   }
   return response.json();
  };
  const rows=await requestRows(true);
  if(Array.isArray(rows))renderTrustedPartnerTiles(rows.length?rows:TRUSTED_PARTNERS_DEFAULTS);
 }catch(error){
  console.warn("Nie udało się pobrać partnerów z Supabase. Wyświetlam oryginalne logotypy zapisane w repozytorium.",error);
  renderTrustedPartnerTiles(TRUSTED_PARTNERS_DEFAULTS);
 }
}

renderProducts();renderCart();startAutoplay();
loadTrustedPartnerTiles();
