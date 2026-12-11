// FSM CLIENT — storefront prototype using the reference artwork.
const products=[
 {id:"pla-orange",name:"Filament PLA",meta:"1,75 mm – 1 kg",price:69,category:"filament",tag:"Bestseller",rating:"4,9 (136)",spriteX:"0%",spriteY:"0%"},
 {id:"abs-pro",name:"Filament ABS",meta:"1,75 mm – 1 kg",price:79,category:"filament",tag:"",rating:"4,7 (64)",spriteX:"50%",spriteY:"0%"},
 {id:"petg-clear",name:"Filament PETG",meta:"1,75 mm – 1 kg",price:89,category:"filament",tag:"",rating:"4,8 (87)",spriteX:"100%",spriteY:"0%"},
 {id:"asa-outdoor",name:"Filament ASA",meta:"1,75 mm – 1 kg",price:99,category:"filament",tag:"Do zastosowań zewnętrznych",rating:"4,8 (42)",spriteX:"0%",spriteY:"100%"},
 {id:"pla-cf",name:"Filament PLA CF",meta:"1,75 mm – 1 kg • włókno węglowe",price:119,category:"filament",tag:"Techniczny",rating:"4,9 (36)",spriteX:"50%",spriteY:"100%"},
 {id:"tpu-flex",name:"Filament TPU",meta:"1,75 mm – 0,5 kg • elastyczny",price:109,category:"filament",tag:"Elastyczny",rating:"4,8 (31)",spriteX:"100%",spriteY:"100%"},
 {id:"vase-parametric",name:"Wazon parametryczny",meta:"PLA – gotowy wydruk",price:39,category:"product",tag:"Nowość",rating:"4,8 (28)"},
 {id:"nozzle-04",name:"Dysza mosiężna 0,4 mm",meta:"Części i akcesoria",price:12.5,category:"accessory",tag:"Akcesoria",rating:"4,7 (21)"}
];
const state={category:"all",filamentType:"",query:"",cart:new Map()};
const $=id=>document.getElementById(id);
const money=n=>new Intl.NumberFormat("pl-PL",{style:"currency",currency:"PLN"}).format(n);
const safe=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function renderProducts(){
 const list=products.filter(p=>(state.category==="all"||p.category===state.category)&&(p.name+" "+p.meta).toLocaleLowerCase("pl").includes(state.query)&&( !state.filamentType || p.name.toLocaleLowerCase("pl").includes(state.filamentType.toLocaleLowerCase("pl")) ));
 $("productGrid").innerHTML=list.map(p=>`
  <article class="product-card">
   <div class="product-visual ${p.spriteX!==undefined?"filament-image":""}" ${p.spriteX!==undefined?`style="--image-x:${p.spriteX};--image-y:${p.spriteY}"`:""}>${p.tag?`<span class="product-tag">${safe(p.tag)}</span>`:""}</div>
   <div class="product-info"><h3>${safe(p.name)}</h3><div class="product-meta">${safe(p.meta)}</div>
    <div class="product-rating"><b>★</b> ${safe(p.rating)}</div>
    <div class="product-buy"><div class="product-price">${money(p.price)}</div><button class="add-button" type="button" data-add="${p.id}" aria-label="Dodaj ${safe(p.name)} do koszyka">Dodaj</button></div>
   </div>
  </article>`).join("");
 $("emptyState").hidden=list.length>0;
}
function renderCart(){
 const lines=[...state.cart.values()],qty=lines.reduce((n,x)=>n+x.quantity,0),total=lines.reduce((n,x)=>n+x.product.price*x.quantity,0);
 $("cartCount").textContent=qty;$("cartSubtotal").textContent=money(total);$("checkoutButton").disabled=!qty;$("cartEmpty").hidden=!!qty;
 $("cartItems").innerHTML=lines.map(({product,quantity})=>`
  <div class="cart-line"><div class="cart-thumb">◉</div><div><h3>${safe(product.name)}</h3><small>${safe(product.meta)}</small>
   <div class="qty-control"><button data-qty="${product.id}" data-delta="-1">−</button><span>${quantity}</span><button data-qty="${product.id}" data-delta="1">+</button><button class="remove-item" data-remove="${product.id}">Usuń</button></div>
  </div><div class="cart-line-price">${money(product.price*quantity)}</div></div>`).join("");
}
function toast(msg){const el=$("toast");el.textContent=msg;el.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove("show"),2200)}
function openCart(){$("cartDrawer").classList.add("open");$("cartDrawer").setAttribute("aria-hidden","false");$("drawerBackdrop").hidden=false;document.body.style.overflow="hidden"}
function closeCart(){$("cartDrawer").classList.remove("open");$("cartDrawer").setAttribute("aria-hidden","true");$("drawerBackdrop").hidden=true;document.body.style.overflow=""}
$("productGrid").addEventListener("click",e=>{const b=e.target.closest("[data-add]");if(!b)return;const p=products.find(x=>x.id===b.dataset.add);const old=state.cart.get(p.id);state.cart.set(p.id,{product:p,quantity:(old?.quantity||0)+1});renderCart();toast("Dodano do koszyka: "+p.name)});
$("cartItems").addEventListener("click",e=>{const r=e.target.closest("[data-remove]"),q=e.target.closest("[data-qty]");if(r)state.cart.delete(r.dataset.remove);if(q){const line=state.cart.get(q.dataset.qty);if(line){line.quantity+=Number(q.dataset.delta);if(line.quantity<=0)state.cart.delete(q.dataset.qty)}}renderCart()});
document.querySelector(".filament-types-grid").addEventListener("click",e=>{
 const card=e.target.closest("[data-filament-type]");if(!card)return;
 state.category="filament";state.filamentType=card.dataset.filamentType;state.query="";
 $("searchInput").value="";
 document.querySelectorAll(".category-card").forEach(x=>x.classList.toggle("selected",x.dataset.category==="filament"));
 document.querySelectorAll(".filament-type-card").forEach(x=>x.classList.toggle("selected",x===card));
 renderProducts();$("sklep").scrollIntoView({behavior:"smooth",block:"start"});
});
document.querySelector(".category-cards").addEventListener("click",e=>{const b=e.target.closest("[data-category]");if(!b)return;state.category=b.dataset.category;state.filamentType="";document.querySelectorAll(".filament-type-card").forEach(x=>x.classList.remove("selected"));document.querySelectorAll(".category-card").forEach(x=>x.classList.toggle("selected",x===b));renderProducts();$("sklep").scrollIntoView({behavior:"smooth",block:"start"})});
$("searchInput").addEventListener("input",e=>{state.query=e.target.value.trim().toLocaleLowerCase("pl");state.filamentType="";document.querySelectorAll(".filament-type-card").forEach(x=>x.classList.remove("selected"));renderProducts()});
$("openCart").addEventListener("click",openCart);$("closeCart").addEventListener("click",closeCart);$("drawerBackdrop").addEventListener("click",closeCart);
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeCart()});
$("checkoutButton").addEventListener("click",()=>toast("Formularz zamówienia będzie dostępny w kolejnym etapie."));
document.querySelectorAll(".product-tabs button").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".product-tabs button").forEach(x=>x.classList.toggle("selected",x===b));state.category="all";document.querySelectorAll(".category-card").forEach(x=>x.classList.remove("selected"));renderProducts()}));
document.querySelector(".mobile-menu").addEventListener("click",()=>document.querySelector(".category-nav").classList.toggle("mobile-open"));
$("year").textContent=new Date().getFullYear();renderProducts();renderCart();

$("productsPrev").addEventListener("click",()=>$("productGrid").scrollBy({left:-$("productGrid").clientWidth*.82,behavior:"smooth"}));
$("productsNext").addEventListener("click",()=>$("productGrid").scrollBy({left:$("productGrid").clientWidth*.82,behavior:"smooth"}));
