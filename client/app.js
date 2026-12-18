// FSM CLIENT — Stage 1 storefront prototype.
// Product records below are demo fixtures only. No Supabase writes or live stock operations.
let demoProducts = [];
const SUPABASE_URL = "https://cgjmsdoeiohzefucxrev.supabase.co";
const SUPABASE_KEY = "sb_publishable_e5QX0w2YKc26lj9cXgGcNg_O4RFArNb";

const state = {category:"all",query:"",sort:"featured",cart:new Map()};
const $ = (id) => document.getElementById(id);
const money = (value) => new Intl.NumberFormat("pl-PL",{style:"currency",currency:"PLN"}).format(value);
const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g,(c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

async function loadStorefront(){
  const notice=document.querySelector(".demo-notice");
  const showNotice=(title,message)=>{if(notice)notice.innerHTML='<span>i</span><div><b>'+escapeHTML(title)+'</b><small>'+escapeHTML(message)+'</small></div>';};
  showNotice("KATALOG FSM","Pobieram aktualną ofertę i dostępność z Supabase…");
  const managerLink=document.createElement("a");
  managerLink.href="./manage.html";managerLink.id="adminManageLink";managerLink.className="cart-button";
  managerLink.textContent="ZARZĄDZAJ OFERTĄ";
  managerLink.hidden=!localStorage.getItem("fsm_sb_access_token");
  document.querySelector(".header-actions")?.append(managerLink);
  try{
    const response=await fetch(SUPABASE_URL+"/rest/v1/storefront_products?select=product_id,name,manufacturer,material,color,cn_code,item_type,sale_price,unit_weight,available,featured_rank&order=featured_rank.asc,name.asc",{
      headers:{apikey:SUPABASE_KEY,"Accept-Profile":"public"}
    });
    if(!response.ok)throw new Error("HTTP "+response.status);
    const rows=await response.json();
    demoProducts=rows.map((row,index)=>{
      const type=String(row.item_type||"product").toLowerCase();
      const category=type==="filament"?"filament":type==="service"?"service":type==="custom"?"custom":type==="accessory"?"accessory":"product";
      const categoryLabel={filament:"Filament",product:"Produkt 3D",service:"Usługa",custom:"Na zamówienie",accessory:"Akcesoria"}[category];
      const details=[row.material,row.color,row.unit_weight?Number(row.unit_weight).toLocaleString("pl-PL")+" g":null].filter(Boolean).join(" • ");
      return {id:row.product_id,name:row.name,category,categoryLabel,meta:details||row.cn_code||"Produkt FSM",price:Number(row.sale_price||0),tag:row.available?"DOSTĘPNY":"CHWILOWO NIEDOSTĘPNY",visual:category==="filament"?"spool":category==="service"?"service":"part",featured:Number(row.featured_rank||index+1),available:!!row.available,orderNote:null};
    });
    renderCart();loadStorefront();
    showNotice("AKTUALNA OFERTA FSM","Ceny i dostępność pochodzą z bazy FSM Admin.");
    managerLink.hidden=!localStorage.getItem("fsm_sb_access_token");
  }catch(error){
    demoProducts=[];renderProducts();renderCart();
    showNotice("KATALOG NIEDOSTĘPNY","Nie udało się pobrać opublikowanych produktów. Spróbuj odświeżyć stronę.");
    console.error("Supabase storefront load failed:",error);
  }
}

function visualMarkup(product){
  if(product.visual==="service") return '<div class="product-abstract service-visual">3D<br><small>PRINT</small></div>';
  if(product.visual==="design") return '<div class="product-abstract">⌘<small>CAD</small></div>';
  if(product.visual==="custom") return '<div class="product-abstract">✧<small>CUSTOM</small></div>';
  if(product.visual==="spool") return '<div class="spool"><div class="spool-core"></div><div class="spool-label">FLYWOOKI<br><small>ENGINEERED FILAMENT</small></div></div>';
  const symbols={part:"⌘",cube:"⬡",nozzle:"◢",tools:"⚒",service:"3D",design:"⌘",custom:"✧"};
  return '<div class="product-abstract">'+(symbols[product.visual]||"◇")+'</div>';
}

function filteredProducts(){
  let list=demoProducts.filter(p=>(state.category==="all"||p.category===state.category)&&
    (p.name+" "+p.meta+" "+p.categoryLabel).toLocaleLowerCase("pl").includes(state.query));
  if(state.sort==="price-asc") list.sort((a,b)=>a.price-b.price);
  else if(state.sort==="price-desc") list.sort((a,b)=>b.price-a.price);
  else if(state.sort==="name") list.sort((a,b)=>a.name.localeCompare(b.name,"pl"));
  else list.sort((a,b)=>a.featured-b.featured);
  return list;
}

function renderProducts(){
  const products=filteredProducts();
  $("resultCount").textContent=products.length+" "+(products.length===1?"produkt":products.length>1&&products.length<5?"produkty":"produktów");
  $("productGrid").innerHTML=products.map(p=>`
    <article class="product-card">
      <div class="product-visual">${p.tag?'<span class="product-tag">'+escapeHTML(p.tag)+'</span>':""}${visualMarkup(p)}</div>
      <div class="product-info">
        <div class="product-category">${escapeHTML(p.categoryLabel)}</div>
        <h3>${escapeHTML(p.name)}</h3>
        <div class="product-meta">${escapeHTML(p.meta)}</div>
        <div class="product-buy"><div class="product-price">${money(p.price)}<small>${p.available?"Dostępny w FSM":"Brak na stanie"}</small></div>
          <button class="add-button" type="button" data-add="${escapeHTML(p.id)}" ${p.available?"":"disabled"}>${p.available?"DODAJ +":"BRAK"}</button></div>
      </div>
    </article>`).join("");
  $("emptyState").hidden=products.length!==0;
}

function renderCart(){
  const lines=[...state.cart.values()];
  const quantity=lines.reduce((sum,line)=>sum+line.quantity,0);
  const total=lines.reduce((sum,line)=>sum+line.product.price*line.quantity,0);
  $("cartCount").textContent=quantity;
  $("cartSubtotal").textContent=money(total);
  $("checkoutButton").disabled=quantity===0;
  $("cartEmpty").hidden=quantity!==0;
  $("cartItems").innerHTML=lines.map(({product,quantity})=>`
    <div class="cart-line">
      <div class="cart-thumb">${product.visual==="spool"?"◉":product.visual==="tools"?"⚒":"◇"}</div>
      <div><h3>${escapeHTML(product.name)}</h3><small>${escapeHTML(product.meta)}</small>
        <div class="qty-control"><button type="button" data-qty="${product.id}" data-delta="-1" aria-label="Zmniejsz ilość">−</button><span>${quantity}</span><button type="button" data-qty="${product.id}" data-delta="1" aria-label="Zwiększ ilość">+</button><button type="button" class="remove-item" data-remove="${product.id}">Usuń</button></div>
      </div><div class="cart-line-price">${money(product.price*quantity)}</div>
    </div>`).join("");
}

function showToast(message){
  const toast=$("toast");toast.textContent=message;toast.classList.add("show");
  window.clearTimeout(showToast.timer);showToast.timer=window.setTimeout(()=>toast.classList.remove("show"),2200);
}
function openCart(){ $("cartDrawer").classList.add("open");$("cartDrawer").setAttribute("aria-hidden","false");$("drawerBackdrop").hidden=false;document.body.style.overflow="hidden"; }
function closeCart(){ $("cartDrawer").classList.remove("open");$("cartDrawer").setAttribute("aria-hidden","true");$("drawerBackdrop").hidden=true;document.body.style.overflow=""; }

$("productGrid").addEventListener("click",(event)=>{
  const button=event.target.closest("[data-add]");if(!button)return;
  const product=demoProducts.find(p=>p.id===button.dataset.add);if(!product)return;
  const existing=state.cart.get(product.id);
  state.cart.set(product.id,{product,quantity:(existing?.quantity||0)+1});
  renderCart();showToast(product.orderNote || ("Dodano do koszyka: "+product.name));
});
$("cartItems").addEventListener("click",(event)=>{
  const remove=event.target.closest("[data-remove]");
  const qty=event.target.closest("[data-qty]");
  if(remove) state.cart.delete(remove.dataset.remove);
  if(qty){
    const line=state.cart.get(qty.dataset.qty);if(!line)return;
    line.quantity+=Number(qty.dataset.delta);
    if(line.quantity<=0)state.cart.delete(qty.dataset.qty);
  }
  renderCart();
});
$("categoryGrid").addEventListener("click",(event)=>{
  const button=event.target.closest("[data-category]");if(!button)return;
  state.category=button.dataset.category;
  document.querySelectorAll(".category-tile").forEach(tile=>tile.classList.toggle("selected",tile===button));
  renderProducts();document.getElementById("sklep").scrollIntoView({behavior:"smooth",block:"start"});
});
$("searchInput").addEventListener("input",(event)=>{state.query=event.target.value.trim().toLocaleLowerCase("pl");renderProducts();});
$("sortSelect").addEventListener("change",(event)=>{state.sort=event.target.value;renderProducts();});
$("openCart").addEventListener("click",openCart);
$("closeCart").addEventListener("click",closeCart);
$("drawerBackdrop").addEventListener("click",closeCart);
document.addEventListener("keydown",(event)=>{if(event.key==="Escape")closeCart();});
$("checkoutButton").addEventListener("click",()=>showToast("Demo: zamówienia i wycena usług nie są jeszcze wysyłane. Skontaktuj się w sprawie indywidualnej realizacji."));
$("year").textContent=new Date().getFullYear();
renderProducts();renderCart();
