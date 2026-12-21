/* FSM CLIENT — customer catalogue loaded from published Supabase products. */
let products=[];
const state={category:"all",filamentType:"",activeFilter:"all",selectedCategoryKey:null,query:"",cart:new Map()};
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
 const visualClass=p.imageUrl?"product-photo-visual":(p.spriteX!==undefined?"filament-image":(p.live?"visual-filament":"visual-"+p.category));
 const visualStyle=p.spriteX!==undefined?' style="--image-x:'+p.spriteX+';--image-y:'+p.spriteY+'"':"";
 const visualContents=p.imageUrl?'<img class="product-photo" src="'+safe(p.imageUrl)+'" alt="'+safe(p.name)+'" loading="lazy" decoding="async">':(p.spriteX===undefined?'<span class="product-image-fallback" role="img" aria-label="Brak zdjęcia produktu"><span>◇</span><small>Zdjęcie wkrótce</small></span>':"");
 const tag=p.tag?'<span class="product-tag">'+safe(p.tag)+"</span>":"";
 const oldPrice=p.oldPrice?'<s class="old-price">'+money(p.oldPrice)+"</s>":"";
 const rating=p.rating?'<div class="product-rating"><b>★</b> '+safe(p.rating)+'</div>':"";
 const disabled=p.available===false?' disabled aria-disabled="true"':"";
 const tabindex=clone?' tabindex="-1"':"";
 return '<article class="product-card" data-product-open="'+safe(p.id)+'"'+(clone?' aria-hidden="true"':'')+'>' +
  '<div class="product-visual '+visualClass+'"'+visualStyle+'>'+tag+visualContents+'</div>'+
  '<div class="product-info"><h3>'+safe(p.name)+'</h3><div class="product-meta">'+safe(p.meta)+'</div>'+
  rating+
  '<div class="product-buy"><div class="product-price">'+oldPrice+money(p.price)+'</div>'+
  '<button class="add-button" type="button" data-add="'+safe(p.id)+'"'+disabled+tabindex+' aria-label="Dodaj '+safe(p.name)+' do koszyka">Dodaj</button></div></div></article>';
}
function productMatchesFilter(p){
 if(state.activeFilter==="available"&&!p.available)return false;
 if(state.activeFilter==="service"&&p.category!=="custom-print")return false;
 return true;
}
function matchesFilamentType(product,requested){
 const wanted=String(requested||"").trim().toLocaleLowerCase("pl");
 const material=String(product.material||"").trim().toLocaleLowerCase("pl");
 if(wanted==="nylon (pa)")return ["nylon (pa)","nylon","pa"].includes(material);
 return material===wanted;
}
function renderProducts(){
 const query=state.query;
 const list=products.filter(p=>
  (state.category==="all"||p.category===state.category)&&
  (p.name+" "+p.meta).toLocaleLowerCase("pl").includes(query)&&
  (!state.filamentType||matchesFilamentType(p,state.filamentType))&&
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
$("productGrid").addEventListener("error",e=>{
 const img=e.target.closest("img.product-photo");
 if(!img)return;
 const fallback=document.createElement("span");
 fallback.className="product-image-fallback";
 fallback.setAttribute("role","img");
 fallback.setAttribute("aria-label","Zdjęcie produktu niedostępne");
 fallback.innerHTML="<span>◇</span><small>Zdjęcie niedostępne</small>";
 img.replaceWith(fallback);
},{capture:true});
$("productGrid").addEventListener("click",e=>{
 const b=e.target.closest("[data-add]");
 if(b){
  const p=products.find(x=>x.id===b.dataset.add);if(!p)return;
  const old=state.cart.get(p.id);
  state.cart.set(p.id,{product:p,quantity:(old?.quantity||0)+1});
  renderCart();toast("Dodano do koszyka: "+p.name);return;
 }
 const card=e.target.closest("[data-product-open]");
 if(card&&!card.closest('[aria-hidden="true"]'))window.location.href="./produkt.html?id="+encodeURIComponent(card.dataset.productOpen);
});
$("cartItems").addEventListener("click",e=>{
 const r=e.target.closest("[data-remove]"),q=e.target.closest("[data-qty]");
 if(r)state.cart.delete(r.dataset.remove);
 if(q){const line=state.cart.get(q.dataset.qty);if(line){line.quantity+=Number(q.dataset.delta);if(line.quantity<=0)state.cart.delete(q.dataset.qty)}}
 renderCart();
});
document.querySelector(".filament-types-grid").addEventListener("click",e=>{
 const card=e.target.closest("[data-filament-type]");if(!card)return;
 const material=card.dataset.filamentType;
 window.location.href="./filamenty.html?typ="+encodeURIComponent(material);
});
document.querySelector(".category-cards").addEventListener("click",e=>{
 const card=e.target.closest(".category-card");if(!card)return;
 const page=card.dataset.page;
 if(page){window.location.href="./"+page;return;}
 state.category=card.dataset.category||"all";
 state.filamentType="";state.activeFilter=card.dataset.filter||"all";
 state.selectedCategoryKey=card.dataset.categoryKey||null;
 state.query="";$("searchInput").value="";
 renderProducts();$("sklep").scrollIntoView({behavior:"smooth",block:"start"});
});
$("searchInput").addEventListener("input",e=>{
 state.query=e.target.value.trim().toLocaleLowerCase("pl");
 renderSearchSuggestions(state.query);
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
function renderSearchSuggestions(query){const box=$("searchSuggestions");if(!box)return;const q=String(query||"").trim().toLocaleLowerCase("pl");if(q.length<1){box.hidden=true;box.innerHTML="";return;}const matches=products.filter(p=>(p.name+" "+p.sku+" "+p.material+" "+p.meta).toLocaleLowerCase("pl").includes(q)).slice(0,6);box.innerHTML=matches.map(p=>'<button type="button" class="search-suggestion" data-suggestion="'+safe(p.id)+'">'+(p.imageUrl?'<img src="'+safe(p.imageUrl)+'" alt="" loading="lazy">':'<span class="suggestion-placeholder">◉</span>')+'<span><b>'+safe(p.name)+'</b><small>'+safe(p.sku||p.material||p.meta)+'</small></span><strong>'+money(p.price)+'</strong></button>').join("")||'<div class="search-no-results">Brak pasujących produktów</div>';box.hidden=false;}
$("searchSuggestions")?.addEventListener("click",e=>{const b=e.target.closest("[data-suggestion]");if(!b)return;const p=products.find(x=>x.id===b.dataset.suggestion);if(!p)return;$("searchInput").value=p.name;state.query=p.name.toLocaleLowerCase("pl");$("searchSuggestions").hidden=true;renderProducts();$("sklep").scrollIntoView({behavior:"smooth"});});
document.addEventListener("click",e=>{if(!e.target.closest(".searchbox")){const b=$("searchSuggestions");if(b)b.hidden=true;}});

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
const FILAMENT_CARD_IMAGES={"PLA":"pla.png","PLA SILK":"pla-silk.png","HS-PLA":"hs-pla.png","PLA+":"pla-plus.png","ABS":"abs.png","ASA":"asa.png","PETG":"petg.png","TPU":"tpu.png","NYLON (PA)":"nylon-pa.png","PC":"pc.png","PLA CF":"pla-cf.png","PETG CF":"petg-cf.png","PA CF":"pa-cf.png","ASA CF":"asa-cf.png"};
const normalizeFilamentType=value=>String(value||"").trim().replace(/\s+/g," ").toLocaleUpperCase("pl");
function applyFilamentCardImages(customImages=new Map()){
 document.querySelectorAll(".filament-types-grid .filament-type-card[data-filament-type]").forEach(card=>{
  const name=String(card.dataset.filamentType||"").trim(),key=normalizeFilamentType(name),custom=customImages.get(key),fallback=FILAMENT_CARD_IMAGES[key],source=custom||(fallback?"../assets/filament-types/reference-card-png/"+fallback:"");
  if(source){card.style.setProperty("background-image",'url("'+source.replace(/"/g,"%22")+'")',"important");card.style.setProperty("background-size","cover","important");card.style.setProperty("background-position","center","important");}
  const copy=card.querySelector(".type-copy"),features=copy?.querySelector("em")?.innerText.replace(/\s+/g," ").trim();
  if(copy)copy.style.setProperty("display","none","important");
  const spool=card.querySelector(".type-spool");if(spool)spool.style.setProperty("display","none","important");
  card.setAttribute("aria-label","Filament "+name+(features?" — "+features:""));
 });
}
async function loadStorefrontProductImages(){
 if(!products.length){applyFilamentCardImages();return;}
 try{
  const response=await fetch(TRUSTED_PARTNERS_SUPABASE_URL+"/functions/v1/storefront-product-images",{
   headers:{apikey:TRUSTED_PARTNERS_PUBLISHABLE_KEY},
   cache:"no-store"
  });
  if(!response.ok)throw new Error("HTTP "+response.status);
  const payload=await response.json();
  const rows=Array.isArray(payload)?payload:(Array.isArray(payload?.products)?payload.products:[]);
  const categoryRows=Array.isArray(payload?.categories)?payload.categories:[];
  const resolveImageUrl=value=>{
   if(value&&typeof value==="object")value=value.signedUrl||value.signed_url||value.publicUrl||value.public_url||value.url||"";
   const raw=String(value||"").trim();
   if(!raw)return "";
   try{
    const url=new URL(raw,TRUSTED_PARTNERS_SUPABASE_URL);
    if(!["https:","http:"].includes(url.protocol))return "";
    return url.href;
   }catch{return ""}
  };
  const urls=new Map(rows.map(row=>[String(row.product_id),resolveImageUrl(row.tile_image_url||row.image_url||row.signed_url||row.public_url||row.url)]).filter(entry=>entry[1]));
  const categoryImages=new Map(categoryRows.map(row=>[normalizeFilamentType(row.category_name||row.name),resolveImageUrl(row.image_url||row.signed_url||row.public_url||row.url)]).filter(entry=>entry[0]&&entry[1]));
  for(const product of products)product.imageUrl=urls.get(String(product.id))||"";
  applyFilamentCardImages(categoryImages);
  renderProducts();
 }catch(error){
  applyFilamentCardImages();
  console.warn("Nie udało się pobrać zdjęć z kartoteki FSM.",error);
 }
}
async function loadStorefrontProducts(){
 const notice=$("catalogStatus");
 try{
  const fields="product_id,name,manufacturer,material,color,cn_code,item_type,sale_price,unit_weight,featured_rank,available,catalog_category_id,catalog_subcategory_id,storefront_bestseller,storefront_new,storefront_promotion";
  const url=TRUSTED_PARTNERS_SUPABASE_URL+"/rest/v1/storefront_products?select="+fields+"&order=featured_rank.asc,name.asc";
  const response=await fetch(url,{headers:{apikey:TRUSTED_PARTNERS_PUBLISHABLE_KEY,"Accept-Profile":"public"},cache:"no-store"});
  if(!response.ok){
   const detail=await response.text();
   throw new Error("HTTP "+response.status+" "+detail.slice(0,220));
  }
  const rows=await response.json();
  const materialGrid=document.querySelector(".filament-types-grid");
  if(materialGrid){const existing=new Set([...materialGrid.querySelectorAll("[data-filament-type]")].map(el=>el.dataset.filamentType.trim().toLocaleLowerCase("pl")));const materials=[...new Set(rows.filter(row=>row.item_type==="filament").map(row=>String(row.material||"").trim()).filter(Boolean))];for(const material of materials){if(existing.has(material.toLocaleLowerCase("pl")))continue;const button=document.createElement("button");button.type="button";button.className="filament-type-card tone-pla";button.dataset.filamentType=material;button.innerHTML='<span class="type-spool"></span><span class="type-copy"><small>FILAMENT</small><strong>'+safe(material)+'</strong><em>Dostępny w sklepie<br>Sprawdź ofertę</em></span>';materialGrid.append(button);}const cards=[...materialGrid.querySelectorAll("[data-filament-type]")];const priority=name=>{const n=String(name||"").trim().toLocaleUpperCase("pl");if(n==="PLA")return "00-PLA";if(n.startsWith("PLA"))return "01-"+n;if(n.startsWith("HS-PLA"))return "02-"+n;return "10-"+n};cards.sort((a,b)=>priority(a.dataset.filamentType).localeCompare(priority(b.dataset.filamentType),"pl"));for(const card of cards)materialGrid.append(card);}
  products.splice(0,products.length,...rows.map(row=>{
   const weight=Number(row.unit_weight);
   const kg=weight>0?Number(weight/1000).toLocaleString("pl-PL",{maximumFractionDigits:2})+" kg":"";
   const manufacturer=String(row.manufacturer||"").trim();
   const material=String(row.material||"").trim();
   const available=Boolean(row.available);
   const meta=[material,manufacturer,kg,available?"Dostępny":"Niedostępny"].filter(Boolean).join(" • ");
   return {
    id:String(row.product_id), sku:String(row.cn_code||""),
    name:String(row.name||"Produkt"),
    meta,
    material,
    price:Number(row.sale_price)||0,
    category:row.item_type==="service"?"custom-print":row.item_type==="product"?"product":"filament", catalogCategoryId:String(row.catalog_category_id||""), catalogSubcategoryId:String(row.catalog_subcategory_id||""),
    tag:available?"":"BRAK W MAGAZYNIE",
    rating:"",
    symbol:row.item_type==="service"?"⚙":"◉",
    live:row.item_type==="filament",
    available,
    bestseller:Boolean(row.storefront_bestseller),
    newArrival:Boolean(row.storefront_new),
    promotion:Boolean(row.storefront_promotion)
   };
  }));
  state.activeFilter="all";
  notice.textContent=products.length
   ?"Katalog FSM zsynchronizowany z Supabase. "+products.length+" opublikowane produkty."
   :"Brak opublikowanych produktów w katalogu FSM.";
  renderProducts();
  await loadStorefrontProductImages();
  const pending=localStorage.getItem("flywooki-cart-pending");
  if(pending){try{const item=JSON.parse(pending),base=products.find(p=>p.id===String(item.id));if(base){const product=item.variantId?{...base,id:base.id+"::"+item.variantId,name:base.name+" — "+String(item.variantName||"wariant"),price:Number(item.price??base.price)}:base;const old=state.cart.get(product.id);state.cart.set(product.id,{product,quantity:(old?.quantity||0)+Math.max(1,Number(item.quantity)||1)});renderCart();openCart();toast("Dodano do koszyka: "+product.name);}}catch(error){console.warn("Nie udało się dodać produktu z karty szczegółowej do koszyka.",error)}finally{localStorage.removeItem("flywooki-cart-pending")}}
 }catch(error){
  products.length=0;
  notice.textContent="Nie udało się pobrać katalogu z Supabase. Spróbuj odświeżyć stronę.";
  $("emptyState").textContent="Katalog produktów jest chwilowo niedostępny.";
  renderProducts();
  console.error("FSM CLIENT: nie udało się pobrać katalogu Supabase.",error);
 }
}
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

renderCart();startAutoplay();
applyFilamentCardImages();
loadStorefrontProducts();
loadTrustedPartnerTiles();
